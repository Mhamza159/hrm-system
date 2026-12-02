/**
 * @file finalSettlement.routes.js
 * @description /api/v1/final-settlements. Preparing needs payroll.manage:all, approving and paying
 * payroll.approve:all (also enforced in the service); employees read only their own approved or
 * paid settlement and its statement.
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as svc from './finalSettlement.service.js';

const router = Router();
router.use(authenticate);

const staff = checkPermission(['payroll.manage', 'payroll.approve'], 'all');
const ok = (res, data, status = 200) => res.status(status).json({ success: true, statusCode: status, data });

router.get('/eligible', checkPermission('payroll.manage', 'all'), asyncHandler(async (req, res) => ok(res, await svc.listEligible())));
router.get('/mine', checkPermission('payroll.view', 'own'), asyncHandler(async (req, res) => ok(res, await svc.getMySettlements(req.user))));
router.get('/', staff, asyncHandler(async (req, res) => ok(res, await svc.listSettlements(req.query))));
router.post('/', checkPermission('payroll.manage', 'all'), asyncHandler(async (req, res) => ok(res, await svc.createSettlement(req.body || {}, req.user), 201)));

router.get('/:id', checkPermission('payroll.view', 'own'), asyncHandler(async (req, res) => ok(res, await svc.getSettlement(req.params.id, req.user))));
router.get(
  '/:id/statement',
  checkPermission('payroll.view', 'own'),
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await svc.settlementStatementPdf(req.params.id, req.user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  })
);

router.post('/:id/recalculate', checkPermission('payroll.manage', 'all'), asyncHandler(async (req, res) => ok(res, await svc.recalculateSettlement(req.params.id, req.body || {}, req.user))));
router.post('/:id/adjustments', checkPermission('payroll.manage', 'all'), asyncHandler(async (req, res) => ok(res, await svc.addAdjustment(req.params.id, req.body || {}, req.user))));
router.delete('/:id/adjustments/:lineId', checkPermission('payroll.manage', 'all'), asyncHandler(async (req, res) => ok(res, await svc.removeAdjustment(req.params.id, req.params.lineId, req.user))));
router.post('/:id/pay', checkPermission('payroll.approve', 'all'), asyncHandler(async (req, res) => ok(res, await svc.paySettlement(req.params.id, req.body || {}, req.user))));
router.post('/:id/:action(submit|approve|return|reject|hold|resume|cancel)', staff, asyncHandler(async (req, res) => ok(res, await svc.transitionSettlement(req.params.id, req.params.action, req.body || {}, req.user))));

export default router;
