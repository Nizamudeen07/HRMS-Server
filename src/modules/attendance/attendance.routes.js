const express = require('express');
const controller = require('./attendance.controller');
const validation = require('./attendance.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', validate(validation.list), controller.list);
router.post('/check-in', validate(validation.punch), controller.checkIn);
router.post('/check-out', validate(validation.punch), controller.checkOut);
router.post('/regularize', requireRoles('admin', 'hr', 'manager'), validate(validation.regularize), controller.regularize);
router.patch('/:id/status', requireRoles('admin', 'hr', 'manager'), validate(validation.updateStatus), controller.updateStatus);

module.exports = router;
