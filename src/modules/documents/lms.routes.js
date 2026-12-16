const express = require('express');
const controller = require('./documents.controller');
const validation = require('./documents.validation');
const authenticate = require('../../middleware/authMiddleware');
const validate = require('../../middleware/validateMiddleware');
const { requireRoles } = require('../../middleware/roleMiddleware');

const router = express.Router();

router.use(authenticate);
router.get('/courses', controller.listCourses);
router.post('/courses', requireRoles('admin', 'hr'), validate(validation.createCourse), controller.createCourse);
router.post('/courses/:id/progress', validate(validation.updateCourseProgress), controller.updateCourseProgress);

module.exports = router;
