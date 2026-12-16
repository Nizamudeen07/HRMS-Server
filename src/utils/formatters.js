const dayjs = require('dayjs');
const { StatusCodes } = require('http-status-codes');
const AppError = require('./AppError');

const parseDateOrThrow = (value, fieldName = 'date') => {
  if (!value) throw new AppError(`${fieldName} is required`, StatusCodes.BAD_REQUEST);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`Invalid ${fieldName}: ${value}`, StatusCodes.BAD_REQUEST);
  }
  return parsed;
};

const parseOptionalDate = (value, fieldName = 'date') => {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return parseDateOrThrow(value, fieldName);
};

const formatDate = (value) => (value ? dayjs(value).format('YYYY-MM-DD') : null);
const formatTime = (value) => (value ? dayjs(value).format('HH:mm') : null);

const formatEmployee = (emp) => ({
  id: emp.id,
  userId: emp.userId || emp.user?.id || null,
  rbacRole: emp.user?.role?.name || null,
  employeeCode: emp.employeeCode,
  name: emp.name || `${emp.firstName} ${emp.lastName}`.trim(),
  email: emp.email,
  phone: emp.phone || '',
  role: emp.role || emp.designation || 'Employee',
  department: emp.department?.name || emp.departmentName || 'General',
  location: emp.location || 'Remote',
  employmentType: emp.employmentType || 'Full-Time',
  manager: emp.manager?.name || emp.managerName || null,
  managerId: emp.managerId || null,
  status: emp.status || 'Active',
  joining: formatDate(emp.joiningDate),
  salary: Number(emp.salary || 0),
  avatar: emp.avatar || emp.user?.avatar || null,
});

const formatAttendance = (rec) => ({
  id: rec.id,
  employeeId: rec.employeeId,
  employee: rec.employee?.name || 'Unknown',
  employeeCode: rec.employee?.employeeCode || null,
  department: rec.employee?.department?.name || rec.employee?.departmentName || 'General',
  date: formatDate(rec.date),
  checkIn: rec.checkIn ? formatTime(rec.checkIn) : null,
  checkOut: rec.checkOut ? formatTime(rec.checkOut) : null,
  checkInAt: rec.checkIn || null,
  checkOutAt: rec.checkOut || null,
  hours: Number(rec.hours || 0),
  status: rec.status,
  note: rec.note || '',
});

const formatTimesheet = (ts) => ({
  id: ts.id,
  employeeId: ts.employeeId,
  employeeCode: ts.employee?.employeeCode || null,
  employee: ts.employee?.name || 'Unknown',
  department: ts.employee?.department?.name || ts.employee?.departmentName || 'General',
  project: ts.project,
  task: ts.task,
  date: formatDate(ts.date),
  hours: Number(ts.hours || 0),
  billable: Boolean(ts.billable),
  status: ts.status,
});

const formatShift = (shift) => ({
  id: shift.id,
  name: shift.name,
  timing: shift.timing,
  department: shift.department,
  assignedCount: shift.assignedCount,
  graceMins: shift.graceMins,
});

const formatLeaveRequest = (req) => ({
  id: req.id,
  employeeId: req.employeeId,
  employeeCode: req.employee?.employeeCode || null,
  employee: req.employee?.name || 'Unknown',
  department: req.employee?.department?.name || req.employee?.departmentName || 'General',
  type: req.type,
  fromDate: formatDate(req.fromDate),
  toDate: formatDate(req.toDate),
  days: Number(req.days || 0),
  reason: req.reason || '',
  status: req.status,
  decisionNote: req.decisionNote || null,
  decidedAt: req.decidedAt || null,
});

const formatPayrollRecord = (rec) => ({
  id: rec.id,
  cycleId: rec.cycleId,
  employeeId: rec.employeeId,
  employee: rec.employee?.name || 'Unknown',
  employeeCode: rec.employee?.employeeCode || null,
  department: rec.employee?.department?.name || rec.employee?.departmentName || 'General',
  month: rec.month,
  gross: Number(rec.gross || 0),
  basic: Number(rec.basic || 0),
  hra: Number(rec.hra || 0),
  allowances: Number(rec.allowances || 0),
  tax: Number(rec.tax || 0),
  pf: Number(rec.pf || 0),
  deductions: Number(rec.deductions || 0),
  net: Number(rec.net || 0),
  status: rec.status,
  paidAt: rec.paidAt || null,
});

module.exports = {
  parseDateOrThrow,
  parseOptionalDate,
  formatDate,
  formatTime,
  formatEmployee,
  formatAttendance,
  formatTimesheet,
  formatShift,
  formatLeaveRequest,
  formatPayrollRecord,
};
