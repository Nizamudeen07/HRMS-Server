const express = require('express');
const controller = require('./onboarding.controller');
const validation = require('./onboarding.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, requireRoles('admin', 'hr'));
router.get('/', controller.listOnboarding);
router.post('/', validate(validation.createOnboarding), controller.createOnboarding);
router.patch('/:id/checklist/:itemId', validate(validation.toggleChecklist), controller.toggleChecklist);

module.exports = router;
