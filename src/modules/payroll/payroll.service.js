const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatPayrollRecord, formatDate } = require('../../utils/formatters');
const { addNotificationJob } = require('../../jobs/queues');
const { emitToUser } = require('../../sockets/notification.socket');

const formatCycle = (cycle) => ({
  id: cycle.id,
  month: cycle.month,
  cost: Number(cycle.cost || 0),
  status: cycle.status,
  employees: cycle.employeesCount,
  disbursedAt: cycle.disbursedAt || null,
});

const getLatestCycle = async () => {
  return prisma.payrollCycle.findFirst({
    where: { deletedAt: null },
    orderBy: [{ year: 'desc' }, { monthNum: 'desc' }],
  });
};

const getSummary = async () => {
  const cycle = await getLatestCycle();
  if (!cycle) {
    return { gross: 0, deductions: 0, net: 0, processed: 0 };
  }

  const records = await prisma.payrollRecord.findMany({
    where: { cycleId: cycle.id, deletedAt: null },
  });

  const gross = records.reduce((sum, r) => sum + Number(r.gross), 0);
  const deductions = records.reduce((sum, r) => sum + Number(r.deductions), 0);
  const net = records.reduce((sum, r) => sum + Number(r.net), 0);
  const processed = records.filter((r) => r.status === 'Verified' || r.status === 'Paid').length;

  return {
    gross: Math.round(gross * 100) / 100,
    deductions: Math.round(deductions * 100) / 100,
    net: Math.round(net * 100) / 100,
    processed,
  };
};

const listCycles = async () => {
  const cycles = await prisma.payrollCycle.findMany({
    where: { deletedAt: null },
    orderBy: [{ year: 'desc' }, { monthNum: 'desc' }],
  });
  return cycles.map(formatCycle);
};

const listRecords = async (query) => {
  const where = { deletedAt: null };
  if (query.cycleId) where.cycleId = query.cycleId;
  if (query.status) where.status = query.status;
  if (query.month) {
    where.month = { contains: query.month, mode: 'insensitive' };
  }

  const records = await prisma.payrollRecord.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: [{ year: 'desc' }, { monthNum: 'desc' }, { createdAt: 'asc' }],
  });

  return records.map(formatPayrollRecord);
};

const verifyRecord = async (id, actor) => {
  const record = await prisma.payrollRecord.findFirst({ where: { id, deletedAt: null } });
  if (!record) throw new AppError('Payroll record not found', StatusCodes.NOT_FOUND);
  if (record.status === 'Paid') {
    throw new AppError('Paid payroll record cannot be modified', StatusCodes.CONFLICT);
  }

  const updated = await prisma.payrollRecord.update({
    where: { id },
    data: { status: 'Verified', verifiedAt: new Date() },
    include: { employee: { include: { department: true } } },
  });

  await audit({
    actorId: actor.id,
    action: 'payroll.verify',
    entity: 'PayrollRecord',
    entityId: updated.id,
  });

  return formatPayrollRecord(updated);
};

const generateCycleForCurrentMonth = async () => {
  const now = new Date();
  const monthNum = now.getMonth() + 1;
  const year = now.getFullYear();
  const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const activeEmployees = await prisma.employee.findMany({
    where: { deletedAt: null, status: { in: ['Active', 'On Leave'] } },
  });
  if (activeEmployees.length === 0) {
    throw new AppError('No active employees found to run payroll', StatusCodes.BAD_REQUEST);
  }

  return prisma.$transaction(async (tx) => {
    const cycle = await tx.payrollCycle.upsert({
      where: { monthNum_year: { monthNum, year } },
      update: {},
      create: {
        month: monthLabel,
        monthNum,
        year,
        cost: 0,
        status: 'Processing',
        employeesCount: activeEmployees.length,
      },
    });

    for (const emp of activeEmployees) {
      const monthlyGross = Math.round((Number(emp.salary || 0) / 12) * 100) / 100;
      const basic = Math.round(monthlyGross * 0.5 * 100) / 100;
      const hra = Math.round(monthlyGross * 0.25 * 100) / 100;
      const allowances = Math.round((monthlyGross - basic - hra) * 100) / 100;
      const pf = Math.round(basic * 0.12 * 100) / 100;
      const tax = Math.round(monthlyGross * 0.1 * 100) / 100;
      const deductions = Math.round((pf + tax) * 100) / 100;
      const net = Math.round((monthlyGross - deductions) * 100) / 100;

      await tx.payrollRecord.upsert({
        where: { employeeId_monthNum_year: { employeeId: emp.id, monthNum, year } },
        update: {},
        create: {
          cycleId: cycle.id,
          employeeId: emp.id,
          month: monthLabel,
          monthNum,
          year,
          gross: monthlyGross,
          basic,
          hra,
          allowances,
          tax,
          pf,
          deductions,
          net,
          status: 'Pending Review',
        },
      });
    }

    return cycle;
  });
};

const runPayroll = async (payload = {}, actor) => {
  let cycle = payload.cycleId
    ? await prisma.payrollCycle.findFirst({ where: { id: payload.cycleId, deletedAt: null } })
    : payload.month
    ? await prisma.payrollCycle.findFirst({
        where: { month: { contains: payload.month, mode: 'insensitive' }, deletedAt: null },
      })
    : await getLatestCycle();

  if (!cycle && !payload.cycleId && !payload.month) {
    cycle = await generateCycleForCurrentMonth();
  }

  if (!cycle) throw new AppError('No payroll cycle found to disburse', StatusCodes.NOT_FOUND);

  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const records = await tx.payrollRecord.findMany({
      where: { cycleId: cycle.id, deletedAt: null },
      include: { employee: true },
    });

    await tx.payrollRecord.updateMany({
      where: { cycleId: cycle.id, deletedAt: null },
      data: { status: 'Paid', paidAt: now, verifiedAt: now },
    });

    const totalCost = records.reduce((sum, r) => sum + Number(r.net), 0);
    const updatedCycle = await tx.payrollCycle.update({
      where: { id: cycle.id },
      data: {
        status: 'Disbursed',
        disbursedAt: now,
        cost: Math.round(totalCost * 100) / 100,
        employeesCount: records.length,
      },
    });

    return { updatedCycle, records };
  });

  for (const rec of result.records) {
    if (rec.employee?.userId) {
      await addNotificationJob('payroll-disbursed', {
        userId: rec.employee.userId,
        title: 'Salary Credited',
        message: `Your payslip for ${rec.month} (Net: $${Number(rec.net).toLocaleString()}) has been disbursed.`,
        type: 'payroll',
        metadata: { payrollRecordId: rec.id, month: rec.month },
      });
      emitToUser(rec.employee.userId, 'payroll:paid', { recordId: rec.id, month: rec.month });
    }
  }

  await audit({
    actorId: actor.id,
    action: 'payroll.run',
    entity: 'PayrollCycle',
    entityId: result.updatedCycle.id,
    metadata: { employeesCount: result.records.length },
  });

  return {
    message: `Payroll cycle ${result.updatedCycle.month} disbursed`,
    cycle: formatCycle(result.updatedCycle),
    processedCount: result.records.length,
  };
};

const listPayslips = async (query, user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    if (!user.employee?.id) return [];
    where.employeeId = user.employee.id;
  } else if (query.employeeId) {
    where.employeeId = query.employeeId;
  }
  if (query.month) {
    where.month = { contains: query.month, mode: 'insensitive' };
  }

  const rows = await prisma.payrollRecord.findMany({
    where,
    include: { employee: { include: { department: true } } },
    orderBy: [{ year: 'desc' }, { monthNum: 'desc' }],
  });

  return rows.map(formatPayrollRecord);
};

const getStatutory = async () => {
  const filings = await prisma.statutoryFiling.findMany({
    where: { deletedAt: null },
    orderBy: { dueDate: 'asc' },
  });

  return filings.map((f) => ({
    id: f.id,
    type: f.type,
    period: f.period,
    dueDate: formatDate(f.dueDate),
    amount: Number(f.amount || 0),
    employeesCovered: f.employeesCovered,
    challanNumber: f.challanNumber,
    status: f.status,
    filedAt: formatDate(f.filedAt),
  }));
};

const formatStatutoryCsv = (filings) => {
  const header = 'Type,Period,Due Date,Amount,Employees Covered,Challan Number,Status,Filed At';
  const rows = filings.map((f) =>
    [f.type, f.period, f.dueDate || '', f.amount, f.employeesCovered, f.challanNumber || '', f.status, f.filedAt || '']
      .map((val) => `"${String(val).replace(/"/g, '""')}"`)
      .join(',')
  );
  return [header, ...rows].join('\n');
};

module.exports = {
  getSummary,
  listCycles,
  listRecords,
  verifyRecord,
  runPayroll,
  listPayslips,
  getStatutory,
  formatStatutoryCsv,
};
