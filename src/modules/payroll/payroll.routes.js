const express = require('express');
const controller = require('./payroll.controller');
const validation = require('./payroll.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/summary', requireRoles('admin', 'hr'), controller.getSummary);
router.get('/cycles', requireRoles('admin', 'hr'), controller.listCycles);
router.get('/records', requireRoles('admin', 'hr'), validate(validation.listRecords), controller.listRecords);
router.patch('/records/:id/verify', requireRoles('admin', 'hr'), validate(validation.verifyRecord), controller.verifyRecord);
router.post('/run', requireRoles('admin', 'hr'), validate(validation.runPayroll), controller.runPayroll);
router.get('/payslips', validate(validation.listPayslips), controller.listPayslips);
router.get('/statutory', requireRoles('admin', 'hr'), controller.getStatutory);

module.exports = router;
