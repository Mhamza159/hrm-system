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

/**
 * 23.1: Register a new physical hardware or software asset into inventory
 */
export const createAsset = async ({ assetData, user, ipAddress, userAgent }) => {
  const existingTag = await Asset.findOne({
    assetTag: assetData.assetTag.toUpperCase().trim(),
    isDeleted: false
  });
  if (existingTag) {
    throw new ApiError(409, `Asset tag '${assetData.assetTag}' is already registered in inventory.`);
  }

  const existingSerial = await Asset.findOne({
    serialNumber: assetData.serialNumber.trim(),
    isDeleted: false
  });
  if (existingSerial) {
    throw new ApiError(409, `Asset with serial number / license key '${assetData.serialNumber}' already exists.`);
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
  const filter = { isDeleted: isArchivedQuery };

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.type && query.type !== 'all') {
    filter.type = query.type;
  }

  if (query.search) {
    const term = escapeRegex(query.search.trim());
    filter.$or = [
      { assetTag: { $regex: term, $options: 'i' } },
      { name: { $regex: term, $options: 'i' } },
      { serialNumber: { $regex: term, $options: 'i' } },
      { modelNumber: { $regex: term, $options: 'i' } }
    ];
  }

  if (query.assignedTo) {
    filter.assignedTo = query.assignedTo;
  }

  if (query.expiringSoon === 'true' || query.expiringSoon === '1') {
    const today = new Date();
    const thirtyDaysAhead = new Date();
    thirtyDaysAhead.setDate(today.getDate() + 30);

    filter.$or = [
      { warrantyExpiresAt: { $gte: today, $lte: thirtyDaysAhead } },
      { licenseExpiresAt: { $gte: today, $lte: thirtyDaysAhead } }
    ];
  }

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
        if (deptId) {
          const deptEmps = await Employee.find({ departmentId: deptId, isDeleted: false }).select('_id').lean();
          const deptEmpIds = deptEmps.map((e) => e._id);
          filter.$or = [
            { assignedTo: { $in: deptEmpIds } },
            { status: 'available' }
          ];
        }
      } else {
        const empId = user.employeeId || (await Employee.findOne({ userId: user._id }).select('_id').lean())?._id;
        filter.assignedTo = empId || null;
      }
    }
  }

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
    Asset.countDocuments({ isDeleted: false }),
    Asset.countDocuments({ isDeleted: false, status: 'available' }),
    Asset.countDocuments({ isDeleted: false, status: 'assigned' }),
    Asset.countDocuments({
      isDeleted: false,
      $or: [{ status: 'under_repair' }, { hasOpenIssue: true }]
    }),
    Asset.countDocuments({ isDeleted: true })
  ]);

  return {
    assets,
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

  return asset;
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

  Object.assign(asset, updateData);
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
    asset.status = 'retired';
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

    return {
      ...asset,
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

  // Prevent duplicate issue reporting for the same assignment cycle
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

  const isSuperAdmin = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'Super Admin');
  const isHR = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'HR Manager');

  // If not Super Admin or HR, check department manager scoping
  if (!isSuperAdmin && !isHR) {
    const managerEmp = await Employee.findOne({ userId: user._id, isDeleted: false });
    if (!managerEmp) {
      throw new ApiError(403, 'Manager profile not found');
    }

    if (
      !targetEmployee.departmentId ||
      !managerEmp.departmentId ||
      targetEmployee.departmentId.toString() !== managerEmp.departmentId.toString()
    ) {
      throw new ApiError(403, 'You can only request assets for members in your own department');
    }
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
  const isSuperAdmin = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'Super Admin');
  const isHR = user.roles?.some((r) => (typeof r === 'string' ? r : r?.name) === 'HR Manager');

  let filter = {};
  if (!isSuperAdmin && !isHR) {
    const managerEmp = await Employee.findOne({ userId: user._id });
    if (!managerEmp || !managerEmp.departmentId) {
      return [];
    }
    filter.departmentId = managerEmp.departmentId;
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

  // 1. Atomically assign asset to employee guarded by status === 'available'
  const asset = await Asset.findOneAndUpdate(
    {
      _id: allocatedAssetId,
      isDeleted: false,
      status: 'available'
    },
    {
      $set: {
        assignedTo: request.employeeId,
        status: 'assigned'
      },
      $push: {
        history: {
          action: 'assigned',
          employeeId: request.employeeId,
          performedBy: user._id,
          date: new Date(),
          notes: `Allocated via requisition #${request._id}`
        }
      }
    },
    { new: true }
  );

  if (!asset) {
    throw new ApiError(400, 'Selected asset is not available for allocation in inventory.');
  }

  // 2. Mark request approved & allocated
  request.status = 'approved';
  request.allocatedAssetId = asset._id;
  request.approvedBy = user._id;
  request.approvedAt = new Date();
  await request.save();

  await recordAuditLog({
    actorId: user._id,
    action: 'asset_request.approve',
    module: 'assets',
    resource: 'AssetRequest',
    resourceId: request._id,
    before: prevReq,
    after: request.toObject(),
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

  if (request.requestedBy) {
    await notify(request.requestedBy, {
      title: 'Team Asset Request Approved',
      body: `Asset ${asset.name} (${asset.assetTag}) allocated for your team member.`,
      type: 'asset',
      link: '/assets/requests'
    }).catch((err) => console.error('[Notify Error]', err.message));
  }

  return request;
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
