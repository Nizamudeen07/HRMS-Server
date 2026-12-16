const express = require('express');
const authenticate = require('../../middleware/authMiddleware');
const controller = require('./dashboard.controller');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.summary);
router.get('/summary', controller.summary);

module.exports = router;
