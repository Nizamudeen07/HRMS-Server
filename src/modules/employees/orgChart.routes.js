const express = require('express');
const controller = require('./employees.controller');
const authenticate = require('../../middleware/authMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/', requireRoles('admin', 'hr', 'manager'), controller.orgChart);

module.exports = router;
