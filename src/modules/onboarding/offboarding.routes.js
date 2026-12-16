const express = require('express');
const controller = require('./onboarding.controller');
const validation = require('./onboarding.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, requireRoles('admin', 'hr'));
router.get('/', controller.listOffboarding);
router.post('/', validate(validation.createOffboarding), controller.createOffboarding);
router.patch('/:id/clearance/:itemId', validate(validation.toggleChecklist), controller.toggleClearance);

module.exports = router;
