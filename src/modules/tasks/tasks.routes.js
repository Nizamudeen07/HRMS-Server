const express = require('express');
const controller = require('./tasks.controller');
const validation = require('./tasks.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', validate(validation.listTasks), controller.list);
router.post('/', validate(validation.createTask), controller.create);
router.patch('/:id/status', validate(validation.updateTaskStatus), controller.updateStatus);
router.delete('/:id', validate(validation.idParam), controller.remove);

module.exports = router;
