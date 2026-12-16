const express = require('express');
const controller = require('./helpdesk.controller');
const validation = require('./helpdesk.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.listAnnouncements);
router.post('/', requireRoles('admin', 'hr', 'manager'), validate(validation.createAnnouncement), controller.createAnnouncement);

module.exports = router;
