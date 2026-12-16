const express = require('express');
const controller = require('./expenses.controller');
const validation = require('./expenses.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.listAssets);
router.post('/', requireRoles('admin', 'hr'), validate(validation.createAsset), controller.createAsset);
router.patch('/:id/assign', requireRoles('admin', 'hr'), validate(validation.assignAsset), controller.assignAsset);

module.exports = router;
