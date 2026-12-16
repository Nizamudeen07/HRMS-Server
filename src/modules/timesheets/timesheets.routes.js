const express = require('express');
const controller = require('./timesheets.controller');
const validation = require('./timesheets.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', validate(validation.listTimesheets), controller.listTimesheets);
router.post('/', validate(validation.createTimesheet), controller.createTimesheet);
router.patch('/:id/status', requireRoles('admin', 'hr', 'manager'), validate(validation.updateTimesheetStatus), controller.updateTimesheetStatus);

module.exports = router;
