const express = require('express');

const router = express.Router();

router.use('/auth', require('../modules/auth/auth.routes'));
router.use('/users', require('../modules/users/users.routes'));
router.use('/employees', require('../modules/employees/employees.routes'));
router.use('/org-chart', require('../modules/employees/orgChart.routes'));
router.use('/attendance', require('../modules/attendance/attendance.routes'));
router.use('/timesheets', require('../modules/timesheets/timesheets.routes'));
router.use('/shifts', require('../modules/timesheets/shifts.routes'));
router.use('/leave', require('../modules/leave/leave.routes'));
router.use('/payroll', require('../modules/payroll/payroll.routes'));
router.use('/expenses', require('../modules/expenses/expenses.routes'));
router.use('/assets', require('../modules/expenses/assets.routes'));
router.use('/onboarding', require('../modules/onboarding/onboarding.routes'));
router.use('/offboarding', require('../modules/onboarding/offboarding.routes'));
router.use('/recruitment', require('../modules/recruitment/recruitment.routes'));
router.use('/performance', require('../modules/performance/performance.routes'));
router.use('/tasks', require('../modules/tasks/tasks.routes'));
router.use('/documents', require('../modules/documents/documents.routes'));
router.use('/lms', require('../modules/documents/lms.routes'));
router.use('/helpdesk', require('../modules/helpdesk/helpdesk.routes'));
router.use('/announcements', require('../modules/helpdesk/announcements.routes'));
router.use('/notifications', require('../modules/notifications/notifications.routes'));
router.use('/reports', require('../modules/reports/reports.routes'));
router.use('/settings', require('../modules/settings/settings.routes'));
router.use('/dashboard', require('../modules/dashboard/dashboard.routes'));
router.use('/files', require('./files.routes'));

module.exports = router;
