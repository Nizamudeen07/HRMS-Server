const dayjs = require('dayjs');
const prisma = require('../../config/db');
const asyncHandler = require('../../utils/asyncHandler');

const analytics = asyncHandler(async (_req, res) => {
  const [employees, attendanceRows] = await Promise.all([
    prisma.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, departmentName: true, status: true, joiningDate: true, exitDate: true },
    }),
    prisma.attendance.findMany({
      where: {
        deletedAt: null,
        date: { gte: dayjs().subtract(5, 'month').startOf('month').toDate() },
      },
      select: { date: true, status: true },
    }),
  ]);

  const months = Array.from({ length: 6 }, (_, idx) => dayjs().subtract(5 - idx, 'month'));
  const chartData = months.map((m) => {
    const monthEnd = m.endOf('month');
    const monthStart = m.startOf('month');
    const headcount = employees.filter(
      (e) => dayjs(e.joiningDate).isBefore(monthEnd) && (!e.exitDate || dayjs(e.exitDate).isAfter(monthStart))
    ).length;

    const exited = employees.filter(
      (e) => e.exitDate && dayjs(e.exitDate).isAfter(monthStart) && dayjs(e.exitDate).isBefore(monthEnd)
    ).length;

    const monthAtt = attendanceRows.filter(
      (a) => dayjs(a.date).month() === m.month() && dayjs(a.date).year() === m.year()
    );
    const presentCount = monthAtt.filter((a) => ['Present', 'Working', 'Regularized'].includes(a.status)).length;
    const attendancePct = monthAtt.length > 0 ? Math.round((presentCount / monthAtt.length) * 100) : 0;
    const attritionPct = headcount > 0 ? Number(((exited / headcount) * 100).toFixed(1)) : 0;

    return {
      month: m.format('MMM'),
      headcount,
      attendance: attendancePct,
      attrition: attritionPct,
    };
  });

  const deptMap = new Map();
  for (const emp of employees) {
    const dept = emp.departmentName || 'General';
    deptMap.set(dept, (deptMap.get(dept) || 0) + 1);
  }
  const departmentBreakdown = Array.from(deptMap.entries()).map(([department, count]) => ({
    department,
    count,
    percentage: employees.length ? Math.round((count / employees.length) * 100) : 0,
  }));

  res.json({ chartData, departmentBreakdown });
});

const attendance = asyncHandler(async (req, res) => {
  const { employeeId, from, to } = req.query;
  const rows = await prisma.attendance.findMany({
    where: {
      deletedAt: null,
      ...(employeeId ? { employeeId } : {}),
      ...(from || to
        ? { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
        : {}),
    },
    include: { employee: { include: { department: true } } },
    orderBy: { date: 'desc' },
  });
  res.json(rows);
});

const payroll = asyncHandler(async (req, res) => {
  const { month } = req.query;
  const rows = await prisma.payrollRecord.findMany({
    where: {
      deletedAt: null,
      ...(month ? { month: { contains: month, mode: 'insensitive' } } : {}),
    },
    include: { employee: { include: { department: true } } },
    orderBy: [{ year: 'desc' }, { monthNum: 'desc' }],
  });
  res.json(rows);
});

const employees = asyncHandler(async (_req, res) => {
  const byDepartment = await prisma.employee.groupBy({
    by: ['departmentName'],
    where: { deletedAt: null },
    _count: { _all: true },
  });
  const byStatus = await prisma.employee.groupBy({
    by: ['status'],
    where: { deletedAt: null },
    _count: { _all: true },
  });
  res.json({ byDepartment, byStatus });
});

module.exports = { analytics, attendance, payroll, employees };
