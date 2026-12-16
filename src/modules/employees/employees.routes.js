const express = require('express');
const controller = require('./employees.controller');
const validation = require('./employees.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const upload = require('../../middleware/uploadMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);

router.get('/', requireRoles('admin', 'hr', 'manager'), validate(validation.list), controller.list);
router.get('/:id', requireRoles('admin', 'hr', 'manager'), validate(validation.idParam), controller.get);
router.post('/', requireRoles('admin', 'hr'), validate(validation.create), controller.create);
router.put('/:id', requireRoles('admin', 'hr'), validate(validation.update), controller.update);
router.patch('/:id', requireRoles('admin', 'hr'), validate(validation.update), controller.update);
router.post('/:id/set-password', requireRoles('admin', 'hr'), validate(validation.setPassword), controller.setPassword);
router.delete('/:id', requireRoles('admin', 'hr'), validate(validation.idParam), controller.remove);
router.post('/:id/documents', requireRoles('admin', 'hr'), validate(validation.idParam), upload.single('document'), controller.uploadDocument);

module.exports = router;
