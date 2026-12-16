const express = require('express');
const controller = require('./timesheets.controller');
const validation = require('./timesheets.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', requireRoles('admin', 'hr', 'manager'), controller.listShifts);
router.post('/', requireRoles('admin', 'hr'), validate(validation.createShift), controller.createShift);

module.exports = router;
