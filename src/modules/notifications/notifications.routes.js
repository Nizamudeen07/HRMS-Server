const express = require('express');
const controller = require('./notifications.controller');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { uuidParam } = require('../../validators/common.validation');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.list);
router.patch('/read-all', controller.markAllRead);
router.patch('/:id/read', validate(uuidParam), controller.markRead);
router.delete('/:id', validate(uuidParam), controller.remove);

module.exports = router;
