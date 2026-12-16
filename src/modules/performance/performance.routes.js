const express = require('express');
const controller = require('./performance.controller');
const validation = require('./performance.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate, requireRoles('admin', 'hr', 'manager'));
router.get('/goals', controller.listGoals);
router.post('/goals', validate(validation.createGoal), controller.createGoal);
router.patch('/goals/:id', validate(validation.updateGoal), controller.updateGoal);
router.get('/feedback', controller.listFeedback);
router.post('/feedback', validate(validation.createFeedback), controller.createFeedback);

module.exports = router;
