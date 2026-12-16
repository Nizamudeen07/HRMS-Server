const express = require('express');
const authenticate = require('../../middleware/authMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');
const controller = require('./reports.controller');

const router = express.Router();

router.use(authenticate, requireRoles('admin', 'hr', 'manager'));
router.get('/analytics', controller.analytics);
router.get('/attendance', controller.attendance);
router.get('/payroll', controller.payroll);
router.get('/employees', controller.employees);

module.exports = router;
