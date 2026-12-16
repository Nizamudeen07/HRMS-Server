const dayjs = require('dayjs');
const prisma = require('../../config/db');
const asyncHandler = require('../../utils/asyncHandler');

const summary = asyncHandler(async (_req, res) => {
  const start = dayjs().startOf('day').toDate();
  const [
    employees,
    activeEmployees,
    pendingLeaves,
    todayAttendance,
    openTasks,
    payrollProcessing,
    openTickets,
    openJobs,
  ] = await Promise.all([
    prisma.employee.count({ where: { deletedAt: null } }),
    prisma.employee.count({ where: { deletedAt: null, status: 'Active' } }),
    prisma.leaveRequest.count({ where: { deletedAt: null, status: 'Pending' } }),
    prisma.attendance.count({ where: { deletedAt: null, date: start } }),
    prisma.task.count({ where: { deletedAt: null, status: { in: ['To Do', 'In Progress', 'Review'] } } }),
    prisma.payrollCycle.count({ where: { deletedAt: null, status: 'Processing' } }),
    prisma.helpdeskTicket.count({ where: { deletedAt: null, status: { in: ['Open', 'In Progress'] } } }),
    prisma.jobPosting.count({ where: { deletedAt: null, status: 'Open' } }),
  ]);

  res.json({
    employees,
    activeEmployees,
    pendingLeaves,
    todayAttendance,
    openTasks,
    payrollProcessing,
    openTickets,
    openJobs,
  });
});

module.exports = { summary };
