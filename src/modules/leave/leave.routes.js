const express = require('express');
const controller = require('./leave.controller');
const validation = require('./leave.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/balance', controller.getBalance);
router.get('/requests', validate(validation.listRequests), controller.listRequests);
router.post('/requests', validate(validation.createRequest), controller.createRequest);
router.patch('/requests/:id/status', requireRoles('admin', 'hr', 'manager'), validate(validation.updateStatus), controller.updateStatus);
router.get('/holidays', controller.listHolidays);
router.post('/holidays', requireRoles('admin', 'hr'), validate(validation.createHoliday), controller.createHoliday);

module.exports = router;
