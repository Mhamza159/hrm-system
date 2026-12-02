import mongoose from 'mongoose';
/**
 * @file asset.service.js
 * @description Core Domain Service for Module M23 Asset Management.
 * 
 * SPECIFICATION & BUSINESS LOGIC:
 * - Module: M23 Asset Management (BUILD-GUIDE Section 20 · Rows 23.1 to 23.6)
 * - Layer: Domain Service Layer (All DB queries, mutations & validations live here)
 * - Reuses: ApiError, recordAuditLog, notify, Employee, User, Department models.
 */

import { Asset } from '../../models/asset.model.js';
import { AssetRequest } from '../../models/assetRequest.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Role } from '../../models/role.model.js';
import { Department } from '../../models/department.model.js';
import { Designation } from '../../models/designation.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { assertSuperAdminIfApplicantIsHR } from '../../utils/hrApprovalGuard.js';
import { getPeopleByUserIds } from '../dashboard/dashboard.people.js';
import { getEffectiveScopeForAction } from '../../middlewares/checkPermission.js';

/* ------------------------------------------------------------- helpers */

const roleNames = (user) => (user?.roles || []).map((r) => (typeof r === 'string' ? r : r?.name));
const isCompanyWide = (user) => roleNames(user).some((n) => n === 'Super Admin' || n === 'HR Manager');
const empIdOf = async (user) => user?.employeeId?._id || user?.employeeId || (await Employee.findOne({ userId: user?._id }).select('_id').lean())?._id || null;
// People who have left cannot be handed company equipment
const EXITED = ['Resigned', 'Terminated'];

/** Straight-line useful life per type, in years (licences run to their expiry when known). */
export const USEFUL_LIFE_YEARS = { laptop: 3, desktop: 4, monitor: 5, smartphone: 2, tablet: 3, printer: 5, network_device: 5, software_license: 1, other: 3 };

/** What the asset is worth on the books today: cost written down evenly over its useful life. */
export function bookValuePaisa(asset, at = new Date()) {
  const cost = asset.purchaseCostPaisa || 0;
  if (!cost || ['retired', 'lost'].includes(asset.status)) return 0;
  const start = asset.purchaseDate ? new Date(asset.purchaseDate) : new Date(asset.createdAt || at);
  const end =
    asset.type === 'software_license' && asset.licenseExpiresAt
      ? new Date(asset.licenseExpiresAt)
      : new Date(start.getTime() + (USEFUL_LIFE_YEARS[asset.type] || 3) * 365.25 * 86400000);
  const total = end - start;
  if (total <= 0) return 0;
  const left = Math.min(1, Math.max(0, (end - at) / total));
  return Math.round(cost * left);
}

/** Users carry no name: show who acted on each history entry by their employee name. */
async function withPeopleNames(asset) {
  if (!asset) return asset;
  const ids = [...(asset.history || []).map((h) => h.performedBy?._id || h.performedBy), ...(asset.issues || []).map((i) => i.resolvedBy)].filter(Boolean);
  const people = await getPeopleByUserIds(ids);
  const nameOf = (id) => (id ? people.get(String(id?._id || id))?.employeeName || null : null);
  return {
    ...asset,
    bookValuePaisa: bookValuePaisa(asset),
    history: (asset.history || []).map((h) => ({ ...h, performedByName: nameOf(h.performedBy) })),
    issues: (asset.issues || []).map((i) => ({ ...i, resolvedByName: nameOf(i.resolvedBy) }))
  };
}

/**
 * What a user may see in the register:
 * - Super Admin / HR: everything; Department Manager: their department's assets plus free stock;
 * - anyone else: what is assigned to them.
 */
async function registerScope(user) {
  if (!user || isCompanyWide(user)) return {};
  if (roleNames(user).includes('Department Manager')) {
    let deptId = user.departmentId;
    if (!deptId) deptId = (await Employee.findOne({ userId: user._id }).select('departmentId').lean())?.departmentId;
    if (!deptId) return { assignedTo: { $in: [] } };
    const deptEmps = await Employee.find({ departmentId: deptId, isDeleted: false }).select('_id').lean();
    return { $or: [{ assignedTo: { $in: deptEmps.map((e) => e._id) } }, { status: 'available' }] };
  }
  return { assignedTo: (await empIdOf(user)) || null };
}

/**
 * 23.1: Register a new physical hardware or software asset into inventory
 */
export const createAsset = async ({ assetData, user, ipAddress, userAgent }) => {
  // Tags and serials are unique across the archive too (the database index says so)
  const existingTag = await Asset.findOne({ assetTag: assetData.assetTag.toUpperCase().trim() }).select('isDeleted name').lean();
  if (existingTag) {
    throw new ApiError(
      409,
      existingTag.isDeleted
        ? `Asset tag '${assetData.assetTag}' belongs to the archived asset '${existingTag.name}'. Restore it, or delete it permanently first.`
        : `Asset tag '${assetData.assetTag}' is already registered in inventory.`
    );
  }

  const existingSerial = await Asset.findOne({ serialNumber: assetData.serialNumber.trim() }).select('isDeleted name').lean();
  if (existingSerial) {
    throw new ApiError(
      409,
      existingSerial.isDeleted
        ? `Serial number / license key '${assetData.serialNumber}' belongs to the archived asset '${existingSerial.name}'.`
        : `Asset with serial number / license key '${assetData.serialNumber}' already exists.`
    );
  }

  const initialHistory = {
    action: 'created',
    performedBy: user._id,
    date: new Date(),
    notes: 'Initial asset register entry',
    condition: 'new'
  };

  const asset = await Asset.create({
    ...assetData,
    assetTag: assetData.assetTag.toUpperCase().trim(),
    serialNumber: assetData.serialNumber.trim(),
    history: [initialHistory]
  });

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.create',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

export const populateAsset = async (id) => {
  return Asset.findById(id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();
};

export const escapeRegex = (str) => {
  if (typeof str !== 'string') return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/**
 * 23.1: Retrieve paginated asset catalog with multi-axis filtering
 */
export const getAssets = async ({ query = {}, user }) => {
  const page = parseInt(query.page, 10) || 1;
  const limit = parseInt(query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const isArchivedQuery = query.archived === 'true' || query.archived === true || query.isDeleted === 'true' || query.isDeleted === true;
  // Every condition is ANDed, so search, the expiry filter and the caller's scope never overwrite each other
  const and = [];
  const scope = await registerScope(user);
  if (Object.keys(scope).length) and.push(scope);

  if (query.status && query.status !== 'all') and.push({ status: query.status });
  if (query.type && query.type !== 'all') and.push({ type: query.type });
  if (query.assignedTo) and.push({ assignedTo: query.assignedTo });
  if (query.hasOpenIssue === 'true') and.push({ hasOpenIssue: true });

  if (query.search) {
    const term = escapeRegex(query.search.trim());
    const people = await Employee.find({ $or: [{ name: { $regex: term, $options: 'i' } }, { employeeCode: { $regex: term, $options: 'i' } }] }).select('_id').lean();
    and.push({
      $or: [
        { assetTag: { $regex: term, $options: 'i' } },
        { name: { $regex: term, $options: 'i' } },
        { serialNumber: { $regex: term, $options: 'i' } },
        { modelNumber: { $regex: term, $options: 'i' } },
        { assignedTo: { $in: people.map((p) => p._id) } }
      ]
    });
  }

  if (query.expiringSoon === 'true' || query.expiringSoon === '1') {
    const today = new Date();
    const thirtyDaysAhead = new Date();
    thirtyDaysAhead.setDate(today.getDate() + 30);
    and.push({
      $or: [
        { warrantyExpiresAt: { $gte: today, $lte: thirtyDaysAhead } },
        { licenseExpiresAt: { $gte: today, $lte: thirtyDaysAhead } }
      ]
    });
  }

  const filter = { isDeleted: isArchivedQuery, ...(and.length ? { $and: and } : {}) };
  // Counts follow the same scope, so nobody sees company-wide totals they cannot see rows for
  const scoped = (extra) => ({ ...extra, ...(Object.keys(scope).length ? { $and: [scope] } : {}) });

  const [assets, total, totalAll, availableCount, assignedCount, repairCount, archivedCount] = await Promise.all([
    Asset.find(filter)
      .populate({
        path: 'assignedTo',
        select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
        populate: [
          { path: 'departmentId', select: 'name code' },
          { path: 'designationId', select: 'title code grade' },
          { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
        ]
      })
      .populate('history.performedBy', 'name email avatar')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Asset.countDocuments(filter),
    Asset.countDocuments(scoped({ isDeleted: false })),
    Asset.countDocuments(scoped({ isDeleted: false, status: 'available' })),
    Asset.countDocuments(scoped({ isDeleted: false, status: 'assigned' })),
    Asset.countDocuments({ isDeleted: false, $and: [...(Object.keys(scope).length ? [scope] : []), { $or: [{ status: 'under_repair' }, { hasOpenIssue: true }] }] }),
    Asset.countDocuments(scoped({ isDeleted: true }))
  ]);

  return {
    assets: assets.map((a) => ({ ...a, bookValuePaisa: bookValuePaisa(a) })),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    },
    stats: {
      total: totalAll,
      available: availableCount,
      assigned: assignedCount,
      inRepair: repairCount,
      archived: archivedCount
    }
  };
};

/**
 * 23.1: Retrieve single asset record with detailed history, repairs & issues
 */
export const getAssetById = async (id, user) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false })
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .populate({
      path: 'history.employeeId',
      select: 'name firstName lastName employeeCode departmentId designationId avatar userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('issues.reportedBy', 'name employeeCode email avatar')
    .lean();

  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  // IDOR Horizontal Scope Verification
  if (user) {
    const isSuperAdmin = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'Super Admin');
    const isHR = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'HR Manager');
    if (!isSuperAdmin && !isHR) {
      const isDeptManager = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'Department Manager');
      if (isDeptManager) {
        let deptId = user.departmentId;
        if (!deptId) {
          const emp = await Employee.findOne({ userId: user._id }).select('departmentId').lean();
          deptId = emp?.departmentId;
        }
        const isAssignedToDept = asset.assignedTo?.departmentId?.toString() === deptId?.toString();
        const isAvailable = asset.status === 'available';
        if (!isAssignedToDept && !isAvailable) {
          throw new ApiError(403, 'Forbidden: You do not have permission to view assets outside your department.');
        }
      } else {
        const empId = user.employeeId || (await Employee.findOne({ userId: user._id }).select('_id').lean())?._id;
        if (!asset.assignedTo || asset.assignedTo._id.toString() !== empId?.toString()) {
          throw new ApiError(403, 'Forbidden: You do not have permission to view this asset.');
        }
      }
    }
  }

  // Licence keys are for HR / IT only
  if (user && !isCompanyWide(user) && asset.specifications?.licenseKey) {
    asset.specifications = { ...asset.specifications, licenseKey: 'on file' };
  }
  return withPeopleNames(asset);
};

/**
 * 23.1: Update asset attributes and specifications
 */
export const updateAsset = async ({ id, updateData, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  const previousState = asset.toObject();

  // Status follows what happens to the asset (assign, return, repair, retire); editing cannot set it,
  // or an asset could read "assigned" with no custodian or "available" while someone holds it
  const { status, ...fields } = updateData;
  if (status && status !== asset.status) {
    throw new ApiError(422, 'Change the status through assign, return, repair or retire, not by editing the asset.');
  }

  Object.assign(asset, fields);
  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.update',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: previousState,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

/**
 * 23.1: Soft-delete an asset
 */
export const deleteAsset = async ({ id, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  if (asset.status === 'assigned' || asset.assignedTo) {
    throw new ApiError(400, 'Cannot delete an asset that is currently assigned to a custodian. Please return it to inventory first.');
  }

  if (asset.status === 'under_repair') {
    throw new ApiError(400, 'Cannot delete an asset currently under repair.');
  }

  asset.isDeleted = true;
  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.delete',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  return { message: 'Asset deleted successfully' };
};

/**
 * Restore an archived asset back to active inventory
 */
export const restoreAsset = async ({ id, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: true });
  if (!asset) {
    throw new ApiError(404, 'Archived asset not found');
  }

  asset.isDeleted = false;
  asset.status = 'available';
  asset.assignedTo = null;
  asset.history.push({
    action: 'restored',
    performedBy: user._id,
    date: new Date(),
    notes: 'Restored from archive back to available inventory',
    condition: 'good'
  });
  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.restore',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populated = await populateAsset(asset._id);
  return { message: 'Asset restored to active inventory successfully', asset: populated };
};

/**
 * Permanently delete an asset from the database
 */
export const permanentDeleteAsset = async ({ id, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  // Critical Invariant: If assigned to any user, cannot delete!
  if (asset.status === 'assigned' || asset.assignedTo) {
    throw new ApiError(400, 'Cannot permanently delete an asset that is currently assigned to a custodian. Please return it to inventory first.');
  }

  if (!asset.isDeleted) {
    throw new ApiError(400, 'Only archived assets can be permanently deleted. Please archive it first.');
  }

  await Asset.findByIdAndDelete(id);

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.permanent_delete',
    module: 'assets',
    resource: 'Asset',
    resourceId: id,
    before: asset.toObject(),
    after: null,
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  return { message: 'Asset permanently deleted' };
};

/**
 * 23.2: Assign available asset to an employee custodian
 */
export const assignAsset = async ({ id, employeeId, assignedDate, notes = '', condition = 'good', user, ipAddress, userAgent }) => {
  const employee = await Employee.findOne({ _id: employeeId, isDeleted: false });
  if (!employee) {
    throw new ApiError(404, 'Designated employee custodian not found');
  }
  if (EXITED.includes(employee.status)) {
    throw new ApiError(400, `${employee.name || 'This employee'} has ${employee.status.toLowerCase()} and cannot be given company equipment.`);
  }

  const existingAsset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!existingAsset) {
    throw new ApiError(404, 'Asset not found');
  }

  if (existingAsset.status === 'assigned') {
    throw new ApiError(400, 'Asset is already assigned to a custodian. Please process return first.');
  }

  if (existingAsset.status === 'under_repair') {
    throw new ApiError(400, 'Asset is currently under repair and cannot be assigned.');
  }

  if (existingAsset.status === 'retired' || existingAsset.status === 'lost') {
    throw new ApiError(400, `Asset cannot be assigned because its status is '${existingAsset.status}'.`);
  }

  const prev = existingAsset.toObject();
  const newAssignmentId = new mongoose.Types.ObjectId();

  // Atomic conditional update to guard against concurrency races
  const asset = await Asset.findOneAndUpdate(
    {
      _id: id,
      isDeleted: false,
      status: 'available'
    },
    {
      $set: {
        assignedTo: employee._id,
        currentAssignmentId: newAssignmentId,
        status: 'assigned'
      },
      $push: {
        history: {
          _id: newAssignmentId,
          action: 'assigned',
          employeeId: employee._id,
          performedBy: user._id,
          date: assignedDate ? new Date(assignedDate) : new Date(),
          condition,
          notes: notes.trim()
        }
      }
    },
    { new: true }
  );

  if (!asset) {
    throw new ApiError(400, 'Asset is already assigned to a custodian. Please process return first.');
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.assign',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: prev,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Notify employee custodian
  if (employee.userId) {
    await notify(employee.userId, {
      title: 'Company Asset Assigned',
      body: `You have been assigned ${asset.name} (Tag: ${asset.assetTag}).`,
      type: 'asset',
      link: '/assets/my'
    }).catch((err) => console.error('[Notify Error]', err.message));
  }

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

/**
 * 23.2: Process return of asset from custodian back to inventory
 */
export const returnAsset = async ({ id, returnDate, condition = 'good', notes = '', user, ipAddress, userAgent }) => {
  const existingAsset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!existingAsset) {
    throw new ApiError(404, 'Asset not found');
  }

  if (existingAsset.status !== 'assigned') {
    throw new ApiError(400, `Asset is not currently assigned (current status: '${existingAsset.status}').`);
  }

  const previousCustodianId = existingAsset.assignedTo;
  const prev = existingAsset.toObject();

  // Atomic conditional update to guard against parallel return races
  const asset = await Asset.findOneAndUpdate(
    {
      _id: id,
      isDeleted: false,
      status: 'assigned'
    },
    {
      $set: {
        assignedTo: null,
        currentAssignmentId: null,
        status: 'available',
        hasOpenIssue: false
      },
      $push: {
        history: {
          action: 'returned',
          employeeId: previousCustodianId,
          performedBy: user._id,
          date: returnDate ? new Date(returnDate) : new Date(),
          condition,
          notes: notes.trim()
        }
      }
    },
    { new: true }
  );

  if (!asset) {
    throw new ApiError(400, 'Asset is not currently assigned or was already returned.');
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.return',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: prev,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

/**
 * 23.4: Dispatch asset for maintenance / repair
 */
export const sendAssetForRepair = async ({ id, repairData, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  if (asset.status === 'under_repair') {
    throw new ApiError(400, 'Asset is already marked as under repair.');
  }
  if (asset.status === 'retired' || asset.status === 'lost') {
    throw new ApiError(400, `Cannot send asset for repair when status is '${asset.status}'.`);
  }

  if (asset.status === 'under_repair') {
    throw new ApiError(400, 'Asset is already marked as under repair.');
  }
  if (asset.status === 'retired' || asset.status === 'lost') {
    throw new ApiError(400, `Cannot send asset for repair when status is '${asset.status}'.`);
  }

  const prev = asset.toObject();

  const repairRecord = {
    issueDescription: repairData.issueDescription.trim(),
    vendorName: repairData.vendorName.trim(),
    repairCostPaisa: repairData.repairCostPaisa || 0,
    sentDate: repairData.sentDate ? new Date(repairData.sentDate) : new Date(),
    expectedReturnDate: repairData.expectedReturnDate ? new Date(repairData.expectedReturnDate) : null,
    status: 'in_progress'
  };

  asset.status = 'under_repair';
  asset.repairs.push(repairRecord);
  asset.history.push({
    action: 'repair_sent',
    performedBy: user._id,
    date: new Date(),
    notes: `Sent to ${repairData.vendorName}: ${repairData.issueDescription}`
  });

  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.repair_sent',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: prev,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

/**
 * 23.4: Complete repair and restore asset to inventory
 */
export const completeAssetRepair = async ({ id, repairId, updateData, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  let repair = repairId && repairId !== 'latest' && mongoose.Types.ObjectId.isValid(repairId)
    ? asset.repairs.id(repairId)
    : null;

  if (!repair) {
    repair = asset.repairs.slice().reverse().find((r) => r.status === 'in_progress');
  }

  if (!repair) {
    if (asset.repairs && asset.repairs.length > 0) {
      repair = asset.repairs[asset.repairs.length - 1];
    } else {
      asset.repairs.push({
        issueDescription: 'Maintenance and service repair completed',
        vendorName: 'Service Vendor',
        status: 'in_progress',
        sentDate: new Date()
      });
      repair = asset.repairs[asset.repairs.length - 1];
    }
  }

  if (repair.status !== 'in_progress') {
    if (asset.status === 'under_repair') {
      repair.status = 'in_progress';
    } else {
      throw new ApiError(400, `Repair has already been finalized with status '${repair.status}'.`);
    }
  }

  const prev = asset.toObject();

  repair.status = updateData.status;
  repair.actualReturnDate = updateData.actualReturnDate ? new Date(updateData.actualReturnDate) : new Date();
  if (updateData.finalCostPaisa !== undefined) {
    repair.repairCostPaisa = updateData.finalCostPaisa;
  }
  if (updateData.resolutionNotes) {
    repair.resolutionNotes = updateData.resolutionNotes.trim();
  }

  // If repair was completed or unrepairable, transition asset status
  if (updateData.status === 'completed') {
    asset.status = asset.assignedTo ? 'assigned' : 'available';
    asset.hasOpenIssue = false;
  } else if (updateData.status === 'unrepairable') {
    // A retired asset cannot stay with anyone: record who had it and release it
    asset.disposal = { reason: updateData.resolutionNotes?.trim() || 'Beyond repair', at: new Date(), by: user._id, lastCustodian: asset.assignedTo || null };
    asset.status = 'retired';
    asset.assignedTo = null;
    asset.currentAssignmentId = null;
    asset.hasOpenIssue = false;
  }

  asset.history.push({
    action: 'repair_completed',
    performedBy: user._id,
    date: new Date(),
    notes: `Repair ${updateData.status}: ${updateData.resolutionNotes || 'Returned from vendor'}`
  });

  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.repair_completed',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: prev,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  const populatedAsset = await Asset.findById(asset._id)
    .populate({
      path: 'assignedTo',
      select: 'name firstName lastName employeeCode departmentId designationId email phone avatar status userId',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    })
    .populate('history.performedBy', 'name email avatar')
    .lean();

  return populatedAsset || asset;
};

/**
 * 23.6: Employee Self-Service: Get all assets assigned to current employee
 */
export const getMyAssets = async ({ user }) => {
  let employeeId = user.employeeId;
  if (!employeeId) {
    const emp = await Employee.findOne({ userId: user._id });
    if (!emp) {
      return [];
    }
    employeeId = emp._id;
  }

  const assets = await Asset.find({
    assignedTo: employeeId,
    isDeleted: false
  })
    .sort({ createdAt: -1 })
    .lean();

  const populatedAssets = assets.map((asset) => {
    const activeAssignmentId = asset.currentAssignmentId ||
      asset.history?.filter((h) => h.action === 'assigned' && String(h.employeeId) === String(employeeId)).pop()?._id;

    const hasReportedIssueInCycle = Boolean(
      asset.issues && asset.issues.some((issue) => {
        if (issue.assignmentId && activeAssignmentId) {
          return String(issue.assignmentId) === String(activeAssignmentId);
        }
        return String(issue.reportedBy) === String(employeeId);
      })
    );

    // When and in what state this person received it, and their own reports on it
    const handover = (asset.history || []).find((h) => String(h._id) === String(activeAssignmentId)) ||
      asset.history?.filter((h) => h.action === 'assigned' && String(h.employeeId) === String(employeeId)).pop();
    return {
      ...asset,
      // Licence keys stay with IT; the holder sees that a key exists, not the key
      specifications: { ...asset.specifications, licenseKey: asset.specifications?.licenseKey ? 'on file' : '' },
      bookValuePaisa: bookValuePaisa(asset),
      assignedAt: handover?.date || null,
      assignedCondition: handover?.condition || null,
      myIssues: (asset.issues || []).filter((i) => String(i.reportedBy) === String(employeeId)),
      hasReportedIssueInCycle
    };
  });

  return populatedAssets;
};

/**
 * 23.6: Employee reports damage or malfunction on assigned asset
 */
export const reportAssetIssue = async ({ id, issueData, user, ipAddress, userAgent }) => {
  let employeeId = user.employeeId;
  if (!employeeId) {
    const emp = await Employee.findOne({ userId: user._id });
    if (!emp) {
      throw new ApiError(403, 'Employee profile not associated with this account');
    }
    employeeId = emp._id;
  }

  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) {
    throw new ApiError(404, 'Asset not found');
  }

  if (!asset.assignedTo || asset.assignedTo.toString() !== employeeId.toString()) {
    throw new ApiError(403, 'You can only report issues on assets currently assigned to you');
  }

  // Resolve active assignment cycle
  let activeAssignmentId = asset.currentAssignmentId;
  if (!activeAssignmentId && asset.history && asset.history.length > 0) {
    const lastAssign = asset.history
      .filter((h) => h.action === 'assigned' && h.employeeId && h.employeeId.toString() === employeeId.toString())
      .pop();
    if (lastAssign) {
      activeAssignmentId = lastAssign._id;
    }
  }

  // One report per assignment cycle, even after it is resolved (Spec 35 decision)
  const hasAlreadyReportedForCycle = asset.issues && asset.issues.some((issue) => {
    if (issue.assignmentId && activeAssignmentId) {
      return issue.assignmentId.toString() === activeAssignmentId.toString();
    }
    // Fallback: if issue recorded by same employee during active assignment
    return issue.reportedBy && issue.reportedBy.toString() === employeeId.toString();
  });

  if (hasAlreadyReportedForCycle) {
    throw new ApiError(400, 'An issue has already been reported for your current asset assignment cycle. You cannot report multiple issues for the same assignment.');
  }

  const prev = asset.toObject();

  const issueRecord = {
    reportedBy: employeeId,
    assignmentId: activeAssignmentId || null,
    issueType: issueData.issueType,
    description: issueData.description.trim(),
    severity: issueData.severity || 'medium',
    status: 'open',
    reportedAt: new Date()
  };

  asset.issues.push(issueRecord);
  asset.hasOpenIssue = true;
  await asset.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset.issue_report',
    module: 'assets',
    resource: 'Asset',
    resourceId: asset._id,
    before: prev,
    after: asset.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Notify HR Managers
  const hrRole = await Role.findOne({ name: 'HR Manager' });
  if (hrRole) {
    const hrUsers = await User.find({ roles: hrRole._id, isActive: true });
    const hrUserIds = hrUsers.map((u) => u._id);
    if (hrUserIds.length > 0) {
      await notify(hrUserIds, {
        title: 'Asset Issue Reported',
        body: `Issue reported on ${asset.name} (${asset.assetTag}): ${issueData.description}`,
        type: 'asset',
        link: `/assets/${asset._id}`
      }).catch((err) => console.error('[Notify Error]', err.message));
    }
  }

  return asset;
};

/**
 * 23.5: Manager submits asset requisition for subordinate
 */
export const createAssetRequest = async ({ requestData, user, ipAddress, userAgent }) => {
  const targetEmployee = await Employee.findOne({ _id: requestData.employeeId, isDeleted: false });
  if (!targetEmployee) {
    throw new ApiError(404, 'Target employee not found');
  }

  if (!targetEmployee.departmentId) {
    throw new ApiError(400, `Target employee '${targetEmployee.name || targetEmployee.employeeCode}' is not assigned to any department.`);
  }

  if (EXITED.includes(targetEmployee.status)) {
    throw new ApiError(400, `${targetEmployee.name || 'This employee'} has ${targetEmployee.status.toLowerCase()}; equipment cannot be requested for them.`);
  }

  // Who may ask for whom follows the asset.request grant: own = yourself, department = your
  // department, all = anyone (HR / Super Admin)
  if (!isCompanyWide(user)) {
    const scope = getEffectiveScopeForAction(user, 'asset.request');
    const requesterEmp = await Employee.findOne({ userId: user._id, isDeleted: false });
    if (!requesterEmp) {
      throw new ApiError(403, 'Manager profile not found');
    }
    const isSelf = String(requesterEmp._id) === String(targetEmployee._id);
    if (scope === 'own' && !isSelf) {
      throw new ApiError(403, 'You can only request equipment for yourself');
    }
    if (
      scope !== 'all' &&
      !isSelf &&
      (!targetEmployee.departmentId || !requesterEmp.departmentId || targetEmployee.departmentId.toString() !== requesterEmp.departmentId.toString())
    ) {
      throw new ApiError(403, 'You can only request assets for members in your own department');
    }
  }

  // One open request per person per equipment type
  const open = await AssetRequest.findOne({ employeeId: targetEmployee._id, assetType: requestData.assetType, status: 'pending' }).select('_id').lean();
  if (open) {
    throw new ApiError(409, `There is already a pending ${requestData.assetType.replace('_', ' ')} request for ${targetEmployee.name || 'this employee'}.`);
  }

  const assetRequest = await AssetRequest.create({
    requestedBy: user._id,
    departmentId: targetEmployee.departmentId,
    employeeId: targetEmployee._id,
    assetType: requestData.assetType,
    priority: requestData.priority || 'medium',
    specificationsRequired: requestData.specificationsRequired || '',
    justification: requestData.justification.trim()
  });

  await recordAuditLog({
    actorId: user._id,
    action: 'asset_request.create',
    module: 'assets',
    resource: 'AssetRequest',
    resourceId: assetRequest._id,
    after: assetRequest.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Notify HR Managers
  const hrRole = await Role.findOne({ name: 'HR Manager' });
  if (hrRole) {
    const hrUsers = await User.find({ roles: hrRole._id, isActive: true });
    const hrUserIds = hrUsers.map((u) => u._id);
    if (hrUserIds.length > 0) {
      await notify(hrUserIds, {
        title: 'New Asset Requisition',
        body: `Asset requisition submitted for ${targetEmployee.name || targetEmployee.employeeCode}.`,
        type: 'asset',
        link: '/assets/requests'
      }).catch((err) => console.error('[Notify Error]', err.message));
    }
  }

  return assetRequest;
};

/**
 * 23.5: List asset requisitions (Department Manager scoped to department, HR/Super Admin global)
 */
export const getAssetRequests = async ({ user }) => {
  let filter = {};
  if (!isCompanyWide(user)) {
    const me = await Employee.findOne({ userId: user._id });
    if (!me) {
      return [];
    }
    // Requests about me or by me always; the department's when the grant covers it
    const mine = [{ employeeId: me._id }, { requestedBy: user._id }];
    filter =
      getEffectiveScopeForAction(user, 'asset.request') === 'own' || !me.departmentId
        ? { $or: mine }
        : { $or: [...mine, { departmentId: me.departmentId }] };
  }

  const requests = await AssetRequest.find(filter)
    .populate('requestedBy', 'email')
    .populate('departmentId', 'name code')
    .populate('employeeId', 'name employeeCode email')
    .populate('allocatedAssetId', 'name assetTag serialNumber type status')
    .sort({ createdAt: -1 })
    .lean();

  // User has no name field; resolve the requester's name through their Employee profile
  const people = await getPeopleByUserIds(requests.map((r) => r.requestedBy?._id));
  return requests.map((r) => ({
    ...r,
    requestedByName: r.requestedBy?._id ? people.get(String(r.requestedBy._id))?.employeeName || null : null
  }));
};

/**
 * 23.5: HR Approves Asset Requisition and Allocates Equipment
 */
export const approveAssetRequest = async ({ id, allocatedAssetId, user, ipAddress, userAgent }) => {
  const request = await AssetRequest.findById(id);
  if (!request) {
    throw new ApiError(404, 'Asset requisition not found');
  }

  await assertSuperAdminIfApplicantIsHR(request.employeeId, user, 'asset requisition');

  if (request.status !== 'pending') {
    throw new ApiError(400, `Requisition has already been processed (current status: '${request.status}').`);
  }

  const prevReq = request.toObject();
  const target = await Employee.findById(request.employeeId).select('status name').lean();
  if (!target || EXITED.includes(target.status)) {
    throw new ApiError(400, `${target?.name || 'This employee'} has left the company; reject the request instead.`);
  }
  const candidate = await Asset.findOne({ _id: allocatedAssetId, isDeleted: false }).select('type name').lean();
  if (candidate && candidate.type !== request.assetType) {
    throw new ApiError(422, `This request is for a ${request.assetType.replace('_', ' ')}; '${candidate.name}' is a ${candidate.type.replace('_', ' ')}.`);
  }

  // 1. Claim the request first, so two approvers cannot each hand over a different asset
  const claimed = await AssetRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'approved', approvedBy: user._id, approvedAt: new Date() } },
    { new: true }
  );
  if (!claimed) {
    throw new ApiError(400, 'Requisition has already been processed.');
  }

  // 2. Atomically assign the asset, guarded by status === 'available'
  const assignmentId = new mongoose.Types.ObjectId();
  const asset = await Asset.findOneAndUpdate(
    {
      _id: allocatedAssetId,
      isDeleted: false,
      status: 'available'
    },
    {
      $set: {
        assignedTo: request.employeeId,
        currentAssignmentId: assignmentId,
        status: 'assigned'
      },
      $push: {
        history: {
          _id: assignmentId,
          action: 'assigned',
          employeeId: request.employeeId,
          performedBy: user._id,
          date: new Date(),
          condition: 'good',
          notes: `Allocated via requisition #${request._id}`
        }
      }
    },
    { new: true }
  );

  if (!asset) {
    // Give the request back so it can be allocated something else
    await AssetRequest.updateOne({ _id: id, status: 'approved', allocatedAssetId: null }, { $set: { status: 'pending', approvedBy: null, approvedAt: null } });
    throw new ApiError(400, 'Selected asset is not available for allocation in inventory.');
  }

  // 3. Record what was allocated
  claimed.allocatedAssetId = asset._id;
  await claimed.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset_request.approve',
    module: 'assets',
    resource: 'AssetRequest',
    resourceId: request._id,
    before: prevReq,
    after: claimed.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Notify Employee and Requesting Manager
  const targetEmployee = await Employee.findById(request.employeeId);
  if (targetEmployee?.userId) {
    await notify(targetEmployee.userId, {
      title: 'Asset Requisition Approved',
      body: `Your equipment requisition for ${asset.name} has been approved and allocated.`,
      type: 'asset',
      link: '/assets/my'
    }).catch((err) => console.error('[Notify Error]', err.message));
  }

  // The requester hears about it too, unless they asked for themselves (already notified above)
  if (request.requestedBy && String(request.requestedBy) !== String(targetEmployee?.userId)) {
    await notify(request.requestedBy, {
      title: 'Team Asset Request Approved',
      body: `Asset ${asset.name} (${asset.assetTag}) allocated for your team member.`,
      type: 'asset',
      link: '/assets/requests'
    }).catch((err) => console.error('[Notify Error]', err.message));
  }

  return claimed;
};

/** The person who asked withdraws a request nobody has decided yet. */
export const cancelAssetRequest = async ({ id, reason, user, ipAddress, userAgent }) => {
  const request = await AssetRequest.findById(id);
  if (!request) throw new ApiError(404, 'Asset requisition not found');
  if (String(request.requestedBy) !== String(user._id)) {
    throw new ApiError(403, 'Only the person who raised this request can withdraw it.');
  }
  const updated = await AssetRequest.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelReason: (reason || '').trim() } },
    { new: true }
  );
  if (!updated) throw new ApiError(409, `This request has already been ${request.status === 'approved' ? 'allocated' : request.status}.`);
  await recordAuditLog({ actorId: user._id, action: 'asset_request.cancel', module: 'assets', resource: 'AssetRequest', resourceId: id, before: request.toObject(), after: updated.toObject(), ipAddress, userAgent }).catch(() => {});
  return updated;
};

/**
 * 23.5: HR Rejects Asset Requisition with mandatory reason
 */
export const rejectAssetRequest = async ({ id, rejectionReason, user, ipAddress, userAgent }) => {
  const prevReq = await AssetRequest.findById(id);
  if (!prevReq) {
    throw new ApiError(404, 'Asset requisition not found');
  }

  await assertSuperAdminIfApplicantIsHR(prevReq.employeeId, user, 'asset requisition');

  if (prevReq.status !== 'pending') {
    throw new ApiError(400, `Requisition has already been processed (current status: '${prevReq.status}').`);
  }

  // Atomic conditional update to guard against concurrent decision races
  const request = await AssetRequest.findOneAndUpdate(
    {
      _id: id,
      status: 'pending'
    },
    {
      $set: {
        status: 'rejected',
        approvedBy: user._id,
        approvedAt: new Date(),
        rejectionReason: rejectionReason.trim()
      }
    },
    { new: true }
  );

  if (!request) {
    throw new ApiError(400, 'Requisition has already been processed.');
  }

  await recordAuditLog({
    actorId: user._id,
    action: 'asset_request.reject',
    module: 'assets',
    resource: 'AssetRequest',
    resourceId: request._id,
    before: prevReq.toObject(),
    after: request.toObject(),
    ipAddress,
    userAgent
  }).catch((err) => console.error('[Audit Error]', err.message));

  // Notify Requesting Manager
  if (request.requestedBy) {
    await notify(request.requestedBy, {
      title: 'Asset Request Declined',
      body: `Your asset requisition was declined: ${rejectionReason}`,
      type: 'asset',
      link: '/assets/requests'
    }).catch((err) => console.error('[Notify Error]', err.message));
  }

  return request;
};

/**
 * 23.3: Expiry Job Scanner for warranties and licenses expiring within 30 days
 */
export const checkExpiringAssets = async () => {
  const today = new Date();
  const thirtyDaysAhead = new Date();
  thirtyDaysAhead.setDate(today.getDate() + 30);

  const expiringAssets = await Asset.find({
    isDeleted: false,
    status: { $nin: ['retired', 'lost'] },
    $or: [
      { warrantyExpiresAt: { $gte: today, $lte: thirtyDaysAhead } },
      { licenseExpiresAt: { $gte: today, $lte: thirtyDaysAhead } }
    ]
  }).lean();

  if (expiringAssets.length === 0) {
    return { count: 0, assets: [] };
  }

  // De-duplicate notifications: check if an alert was sent in the last 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recentAlert = await mongoose.connection.collection('notifications').findOne({
    link: '/assets?expiringSoon=true',
    createdAt: { $gte: sevenDaysAgo }
  });

  if (!recentAlert) {
    const hrRole = await Role.findOne({ name: 'HR Manager' });
    const adminRole = await Role.findOne({ name: 'Super Admin' });
    const rolesList = [hrRole?._id, adminRole?._id].filter(Boolean);

    const adminUsers = await User.find({ roles: { $in: rolesList }, isActive: true });
    const recipientIds = adminUsers.map((u) => u._id);

    if (recipientIds.length > 0) {
      await notify(recipientIds, {
        title: 'Asset Expiry Notice (30-Day Window)',
        body: `${expiringAssets.length} asset warranty/license(s) are approaching expiration within the next 30 days.`,
        type: 'asset',
        link: '/assets?expiringSoon=true'
      }).catch((err) => console.error('[Notify Error]', err.message));
    }
  }

  return { count: expiringAssets.length, assets: expiringAssets };
};
/**
 * Cross-module hook for M07 (Employee Lifecycle) & M18 (Offboarding Exit Checklist):
 * Check if an employee holds active company assets before deactivation or exit clearance.
 * @param {string|mongoose.Types.ObjectId} employeeId
 * @returns {Promise<Array>} List of actively assigned assets
 */
export const getEmployeeActiveAssets = async (employeeId) => {
  return Asset.find({
    assignedTo: employeeId,
    isDeleted: false,
    status: 'assigned'
  }).select('assetTag name type serialNumber').lean();
};

/**
 * Asserts employee has no active assigned assets; throws ApiError(400) if any exist.
 * @param {string|mongoose.Types.ObjectId} employeeId
 */
export const assertEmployeeAssetClearance = async (employeeId) => {
  const activeAssets = await getEmployeeActiveAssets(employeeId);
  if (activeAssets.length > 0) {
    const tags = activeAssets.map((a) => a.assetTag).join(', ');
    throw new ApiError(400, `Cannot clear or delete employee: Active company assets (${tags}) must be returned first.`);
  }
  return true;
};

/* ------------------------------------------------------------ issues */

/** HR acknowledges or resolves an issue an employee reported. The reporter is told. */
export const resolveAssetIssue = async ({ id, issueId, status, resolutionNotes = '', user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) throw new ApiError(404, 'Asset not found');
  const issue = asset.issues.id(issueId);
  if (!issue) throw new ApiError(404, 'Issue not found on this asset');
  if (issue.status === 'resolved') throw new ApiError(409, 'This issue is already resolved.');
  if (status === 'resolved' && resolutionNotes.trim().length < 3) {
    throw new ApiError(422, 'Say how the issue was resolved.');
  }

  const prev = asset.toObject();
  issue.status = status;
  if (resolutionNotes.trim()) issue.resolutionNotes = resolutionNotes.trim();
  if (status === 'resolved') {
    issue.resolvedBy = user._id;
    issue.resolvedAt = new Date();
    asset.history.push({ action: 'issue_resolved', performedBy: user._id, employeeId: issue.reportedBy, date: new Date(), notes: resolutionNotes.trim() });
  }
  asset.hasOpenIssue = asset.issues.some((i) => i.status !== 'resolved');
  await asset.save();

  await recordAuditLog({ actorId: user._id, action: `asset.issue_${status}`, module: 'assets', resource: 'Asset', resourceId: asset._id, before: prev, after: asset.toObject(), ipAddress, userAgent }).catch(() => {});

  const reporter = await Employee.findById(issue.reportedBy).select('userId').lean();
  if (reporter?.userId) {
    await notify(reporter.userId, {
      title: status === 'resolved' ? 'Your equipment issue is resolved' : 'Your equipment issue is being looked at',
      body: `${asset.name} (${asset.assetTag})${resolutionNotes.trim() ? `: ${resolutionNotes.trim()}` : ''}`,
      type: 'asset',
      link: '/assets/my'
    }).catch(() => {});
  }
  return populateAsset(asset._id).then(withPeopleNames);
};

/* --------------------------------------------------- retire, lost, back */

/**
 * Take an asset out of service: retired (end of life) or lost. A lost asset may still be with
 * someone, so the custodian is recorded and the asset is released from them.
 */
export const disposeAsset = async ({ id, status, reason, user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) throw new ApiError(404, 'Asset not found');
  if (['retired', 'lost'].includes(asset.status)) throw new ApiError(409, `This asset is already ${asset.status}.`);
  if (status === 'retired' && asset.status === 'assigned') {
    throw new ApiError(400, 'Return the asset from its custodian before retiring it.');
  }
  if (asset.status === 'under_repair' && asset.repairs.some((r) => r.status === 'in_progress')) {
    throw new ApiError(400, 'Close the open repair first (mark it completed or unrepairable).');
  }

  const prev = asset.toObject();
  const holder = asset.assignedTo;
  asset.disposal = { reason: reason.trim(), at: new Date(), by: user._id, lastCustodian: holder || null };
  asset.history.push({ action: status, employeeId: holder || null, performedBy: user._id, date: new Date(), notes: reason.trim(), condition: 'unusable' });
  asset.status = status;
  asset.assignedTo = null;
  asset.currentAssignmentId = null;
  await asset.save();

  await recordAuditLog({ actorId: user._id, action: `asset.${status}`, module: 'assets', resource: 'Asset', resourceId: asset._id, before: prev, after: asset.toObject(), ipAddress, userAgent }).catch(() => {});
  return populateAsset(asset._id).then(withPeopleNames);
};

/** A retired or lost asset is back in service (found, or refurbished). */
export const reinstateAsset = async ({ id, notes = '', user, ipAddress, userAgent }) => {
  const asset = await Asset.findOne({ _id: id, isDeleted: false });
  if (!asset) throw new ApiError(404, 'Asset not found');
  if (!['retired', 'lost'].includes(asset.status)) throw new ApiError(409, 'Only retired or lost assets can be brought back into service.');
  const prev = asset.toObject();
  asset.status = 'available';
  asset.history.push({ action: 'reinstated', performedBy: user._id, date: new Date(), notes: notes.trim() || `Back in service after being ${prev.status}`, condition: 'good' });
  await asset.save();
  await recordAuditLog({ actorId: user._id, action: 'asset.reinstate', module: 'assets', resource: 'Asset', resourceId: asset._id, before: prev, after: asset.toObject(), ipAddress, userAgent }).catch(() => {});
  return populateAsset(asset._id).then(withPeopleNames);
};

/* ---------------------------------------------------------- analytics */

/**
 * The register at a glance for people who manage it: counts and value by status and type,
 * book value, warranties and licences running out, age, repair spend by month, open issues,
 * utilisation, and who holds the most.
 */
export const getAssetSummary = async ({ user }) => {
  const scope = await registerScope(user);
  const assets = await Asset.find({ isDeleted: false, ...(Object.keys(scope).length ? { $and: [scope] } : {}) })
    .select('assetTag name type status purchaseCostPaisa purchaseDate createdAt warrantyExpiresAt licenseExpiresAt assignedTo hasOpenIssue repairs issues')
    .populate({ path: 'assignedTo', select: 'name employeeCode departmentId avatar', populate: { path: 'departmentId', select: 'name' } })
    .lean();

  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86400000);
  const byStatus = { available: 0, assigned: 0, under_repair: 0, retired: 0, lost: 0 };
  const byType = {};
  const byDepartment = new Map();
  const ages = [
    { key: 'lt1', label: 'Under a year', count: 0 },
    { key: '1to3', label: '1 to 3 years', count: 0 },
    { key: 'gt3', label: 'Over 3 years', count: 0 }
  ];
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, repairs: 0, cost: 0 };
  });
  const monthIdx = new Map(months.map((m, i) => [m.month, i]));
  const expiring = [];
  const expired = { warranty: 0, license: 0 };
  let cost = 0;
  let book = 0;
  let openIssues = 0;
  let repairSpend = 0;

  for (const a of assets) {
    byStatus[a.status] = (byStatus[a.status] || 0) + 1;
    const t = byType[a.type] || { type: a.type, count: 0, assigned: 0, cost: 0, bookValue: 0 };
    const bv = bookValuePaisa(a, now);
    t.count += 1;
    if (a.status === 'assigned') t.assigned += 1;
    t.cost += a.purchaseCostPaisa || 0;
    t.bookValue += bv;
    byType[a.type] = t;
    if (!['retired', 'lost'].includes(a.status)) {
      cost += a.purchaseCostPaisa || 0;
      book += bv;
    }
    openIssues += (a.issues || []).filter((i) => i.status !== 'resolved').length;

    const age = (now - new Date(a.purchaseDate || a.createdAt)) / (365.25 * 86400000);
    if (!['retired', 'lost'].includes(a.status)) ages[age < 1 ? 0 : age <= 3 ? 1 : 2].count += 1;

    for (const r of a.repairs || []) {
      repairSpend += r.repairCostPaisa || 0;
      const d = new Date(r.sentDate || r.createdAt);
      const i = monthIdx.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      if (i !== undefined) {
        months[i].repairs += 1;
        months[i].cost += r.repairCostPaisa || 0;
      }
    }

    if (!['retired', 'lost'].includes(a.status)) {
      for (const [kind, date] of [
        ['warranty', a.warrantyExpiresAt],
        ['license', a.licenseExpiresAt]
      ]) {
        if (!date) continue;
        const d = new Date(date);
        if (d < now) expired[kind] += 1;
        else if (d <= in30) expiring.push({ _id: a._id, assetTag: a.assetTag, name: a.name, type: a.type, kind, date: d, days: Math.ceil((d - now) / 86400000) });
      }
    }

    if (a.status === 'assigned' && a.assignedTo) {
      const dept = a.assignedTo.departmentId?.name || 'No department';
      const g = byDepartment.get(dept) || { department: dept, count: 0, bookValue: 0 };
      g.count += 1;
      g.bookValue += bv;
      byDepartment.set(dept, g);
    }
  }

  const inService = assets.filter((a) => !['retired', 'lost'].includes(a.status)).length;
  return {
    totals: {
      assets: assets.length,
      inService,
      purchaseCostPaisa: cost,
      bookValuePaisa: book,
      depreciatedPaisa: Math.max(0, cost - book),
      repairSpendPaisa: repairSpend,
      openIssues,
      utilisationPct: inService ? Math.round((byStatus.assigned / inService) * 100) : 0
    },
    byStatus,
    byType: Object.values(byType).sort((a, b) => b.count - a.count),
    byDepartment: [...byDepartment.values()].sort((a, b) => b.count - a.count),
    ages,
    repairsByMonth: months,
    expiring: expiring.sort((a, b) => a.days - b.days),
    expired
  };
};
