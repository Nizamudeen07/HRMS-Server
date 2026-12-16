const express = require('express');
const controller = require('./users.controller');
const validation = require('./users.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');
const { uuidParam } = require('../../validators/common.validation');

const router = express.Router();

router.use(authenticate);
router.get('/', requireRoles('admin', 'hr'), validate(validation.list), controller.list);
router.get('/:id', requireRoles('admin', 'hr'), validate(uuidParam), controller.get);
router.post('/', requireRoles('admin'), validate(validation.create), controller.create);
router.patch('/:id', requireRoles('admin'), validate(validation.update), controller.update);
router.delete('/:id', requireRoles('admin'), validate(uuidParam), controller.remove);

module.exports = router;
