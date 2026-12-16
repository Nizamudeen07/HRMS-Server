const express = require('express');
const controller = require('./expenses.controller');
const validation = require('./expenses.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', validate(validation.listExpenses), controller.listExpenses);
router.post('/', validate(validation.createExpense), controller.createExpense);
router.patch('/:id/status', requireRoles('admin', 'hr'), validate(validation.updateExpenseStatus), controller.updateExpenseStatus);

module.exports = router;
