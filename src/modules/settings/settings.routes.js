const express = require('express');
const controller = require('./settings.controller');
const validation = require('./settings.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.getAll);
router.put('/organization', requireRoles('admin'), validate(validation.updateOrganization), controller.updateOrganization);
router.put('/policies', requireRoles('admin'), validate(validation.updatePolicies), controller.updatePolicies);
router.put('/security', requireRoles('admin'), validate(validation.updateSecurity), controller.updateSecurity);

module.exports = router;
