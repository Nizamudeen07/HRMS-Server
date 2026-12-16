const express = require('express');
const controller = require('./documents.controller');
const validation = require('./documents.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const upload = require('../../middleware/uploadMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.listDocuments);
router.post('/', requireRoles('admin', 'hr'), upload.single('file'), validate(validation.createDocument), controller.createDocument);
router.post('/:id/acknowledge', validate(validation.idParam), controller.acknowledgeDocument);

module.exports = router;
