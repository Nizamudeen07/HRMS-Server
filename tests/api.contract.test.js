process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const bcrypt = require('bcrypt');
const prisma = require('../src/config/db');
const app = require('../src/app');
const { signAccessToken, hashToken, hmacOtpLookup } = require('../src/utils/tokens');

const UUIDS = {
  adminUser: '11111111-1111-4111-8111-111111111111',
  hrUser: '22222222-2222-4222-8222-222222222222',
  managerUser: '33333333-3333-4333-8333-333333333333',
  employeeUser: '44444444-4444-4444-8444-444444444444',
  adminEmp: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  hrEmp: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  managerEmp: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  employeeEmp: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  session: '55555555-5555-4555-8555-555555555555',
  leaveReq: '66666666-6666-4666-8666-666666666666',
  onboarding: '77777777-7777-4777-8777-777777777777',
  offboarding: '88888888-8888-4888-8888-888888888888',
  asset: '99999999-9999-4999-8999-999999999999',
  cycle: '12121212-1212-4121-8121-121212121212',
  payrollRec: '13131313-1313-4131-8131-131313131313',
};

const makeUser = (id, roleName, empId, name, dept) => ({
  id,
  name,
  email: `${roleName}@peoplesphere.local`,
  passwordHash: bcrypt.hashSync('Password@123', 4),
  status: 'ACTIVE',
  deletedAt: null,
  department: dept,
  avatar: null,
  role: { name: roleName, permissions: [] },
  employee: {
    id: empId,
    employeeCode: `EMP-${empId.slice(0, 4).toUpperCase()}`,
    name,
    firstName: name.split(' ')[0],
    lastName: name.split(' ')[1] || '',
    email: `${roleName}@peoplesphere.local`,
    departmentName: dept,
    department: { name: dept },
    status: 'Active',
    joiningDate: new Date('2024-01-10'),
    salary: 120000,
    managerId: roleName === 'employee' ? UUIDS.managerEmp : null,
    managerName: roleName === 'employee' ? 'Marcus Vance' : null,
  },
});

const usersById = {
  [UUIDS.adminUser]: makeUser(UUIDS.adminUser, 'admin', UUIDS.adminEmp, 'Aarav Mehta', 'Operations'),
  [UUIDS.hrUser]: makeUser(UUIDS.hrUser, 'hr', UUIDS.hrEmp, 'Priya Nair', 'Human Resources'),
  [UUIDS.managerUser]: makeUser(UUIDS.managerUser, 'manager', UUIDS.managerEmp, 'Marcus Vance', 'Engineering'),
  [UUIDS.employeeUser]: makeUser(UUIDS.employeeUser, 'employee', UUIDS.employeeEmp, 'Elena Rostova', 'Engineering'),
};

let server;
let baseUrl;
let activeRefreshHash = null;
let activeRefreshRevoked = false;
let storedOtp = null;
let storedResetTokenHash = null;
let storedResetUsed = false;

let leaveBalanceState = {
  id: 'bal-1',
  employeeId: UUIDS.employeeEmp,
  year: new Date().getFullYear(),
  annualEntitled: 18,
  annualUsed: 2,
  sickEntitled: 12,
  sickUsed: 1,
  casualEntitled: 8,
  casualUsed: 1,
};

let leaveRequestState = {
  id: UUIDS.leaveReq,
  employeeId: UUIDS.employeeEmp,
  type: 'Annual',
  fromDate: new Date('2026-12-20'),
  toDate: new Date('2026-12-21'),
  days: 2,
  reason: 'Family trip',
  status: 'Pending',
  deletedAt: null,
  employee: usersById[UUIDS.employeeUser].employee,
};

let onboardingState = {
  id: UUIDS.onboarding,
  employeeId: UUIDS.employeeEmp,
  name: 'Elena Rostova',
  role: 'Senior Software Engineer',
  department: 'Engineering',
  joiningDate: new Date('2026-12-01'),
  buddy: 'Marcus Vance',
  stage: 'Pre-boarding',
  deletedAt: null,
  checklist: [
    { id: 'item-1', label: 'Documents', done: false },
    { id: 'item-2', label: 'Laptop', done: false },
  ],
};

let offboardingState = {
  id: UUIDS.offboarding,
  employeeId: UUIDS.employeeEmp,
  name: 'Elena Rostova',
  role: 'Senior Software Engineer',
  department: 'Engineering',
  lastWorkingDay: new Date('2026-12-31'),
  reason: 'Relocation',
  status: 'Initiated',
  deletedAt: null,
  clearance: [
    { id: 'clr-1', label: 'Laptop Return', done: false },
    { id: 'clr-2', label: 'Access Revoke', done: false },
  ],
};

let assetState = {
  id: UUIDS.asset,
  name: 'MacBook Pro 16"',
  category: 'Laptop',
  serial: 'MBP-001',
  assignedToId: null,
  assignedTo: null,
  condition: 'Excellent',
  status: 'Available',
  deletedAt: null,
};

let attendanceToday = null;

function installPrismaStubs() {
  prisma.user.findUnique = async ({ where }) => {
    const u = Object.values(usersById).find((item) => item.email === where.email || item.id === where.id);
    return u || null;
  };
  prisma.user.findFirst = async ({ where }) => {
    const u = Object.values(usersById).find(
      (item) => (where.id ? item.id === where.id : true) && (where.email ? item.email === where.email : true)
    );
    return u || null;
  };
  prisma.user.update = async ({ where }) => usersById[where.id];

  prisma.refreshSession.create = async () => ({ id: UUIDS.session });
  prisma.refreshSession.update = async ({ data }) => {
    if (data.refreshTokenHash) activeRefreshHash = data.refreshTokenHash;
    return { id: UUIDS.session };
  };
  prisma.refreshSession.findUnique = async ({ where }) => {
    if (where.id !== UUIDS.session || !activeRefreshHash) return null;
    return {
      id: UUIDS.session,
      userId: UUIDS.employeeUser,
      refreshTokenHash: activeRefreshHash,
      revokedAt: activeRefreshRevoked ? new Date() : null,
      expiresAt: new Date(Date.now() + 86400000),
    };
  };
  prisma.refreshSession.updateMany = async ({ data }) => {
    if (data.revokedAt) activeRefreshRevoked = true;
    return { count: 1 };
  };

  prisma.otpVerification.create = async ({ data }) => {
    storedOtp = { id: 'otp-1', ...data, verifiedAt: null, attempts: 0 };
    return storedOtp;
  };
  prisma.otpVerification.findFirst = async ({ where }) => {
    if (!storedOtp || storedOtp.verifiedAt) return null;
    if (where.otpLookupHash && where.otpLookupHash !== storedOtp.otpLookupHash) return null;
    return storedOtp;
  };
  prisma.otpVerification.update = async ({ data }) => {
    if (data.verifiedAt) storedOtp.verifiedAt = data.verifiedAt;
    return storedOtp;
  };

  prisma.passwordResetToken.create = async ({ data }) => {
    storedResetTokenHash = data.tokenHash;
    storedResetUsed = false;
    return { id: 'prt-1', ...data };
  };
  prisma.passwordResetToken.findFirst = async ({ where }) => {
    if (!storedResetTokenHash || storedResetUsed || where.tokenHash !== storedResetTokenHash) return null;
    return { id: 'prt-1', userId: where.userId, tokenHash: storedResetTokenHash, usedAt: null };
  };
  prisma.passwordResetToken.update = async ({ data }) => {
    if (data.usedAt) storedResetUsed = true;
    return { id: 'prt-1' };
  };

  prisma.auditLog.create = async () => ({ id: 'audit-1' });
  prisma.role.findFirst = async () => ({ id: 'role-emp', name: 'employee' });
  prisma.user.create = async ({ data }) => ({ id: '99991111-1111-4111-8111-111111111111', ...data });

  prisma.employee.findMany = async () => Object.values(usersById).map((u) => u.employee);
  prisma.employee.findFirst = async ({ where }) => {
    const all = Object.values(usersById).map((u) => u.employee);
    if (where?.id) return all.find((e) => e.id === where.id) || null;
    if (where?.email) return all.find((e) => e.email === where.email) || null;
    if (where?.OR) {
      return all.find((e) =>
        where.OR.some(
          (cond) =>
            (cond.employeeCode?.equals && e.employeeCode.toLowerCase() === cond.employeeCode.equals.toLowerCase()) ||
            (cond.name?.equals && e.name.toLowerCase() === cond.name.equals.toLowerCase()) ||
            (cond.email?.equals && e.email.toLowerCase() === cond.email.equals.toLowerCase())
        )
      ) || null;
    }
    return null;
  };
  prisma.employee.count = async () => 4;
  prisma.employee.findUnique = async () => null;
  prisma.department.findFirst = async () => ({ id: 'dept-1', name: 'Engineering' });
  prisma.employee.create = async ({ data }) => ({
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    ...data,
    department: { name: data.departmentName },
    manager: null,
    user: null,
  });

  prisma.attendance.findUnique = async () => attendanceToday;
  prisma.attendance.upsert = async ({ create, update }) => {
    attendanceToday = attendanceToday
      ? { ...attendanceToday, ...update }
      : { id: 'att-1', ...create, employee: usersById[UUIDS.employeeUser].employee };
    return attendanceToday;
  };
  prisma.attendance.update = async ({ data }) => {
    attendanceToday = { ...attendanceToday, ...data };
    return attendanceToday;
  };
  prisma.attendance.findMany = async () => (attendanceToday ? [attendanceToday] : []);

  prisma.leaveBalance.upsert = async () => leaveBalanceState;
  prisma.leaveBalance.update = async ({ data }) => {
    if (data.annualUsed?.increment) leaveBalanceState.annualUsed += data.annualUsed.increment;
    return leaveBalanceState;
  };
  prisma.leaveRequest.findFirst = async ({ where }) => (where?.id === UUIDS.leaveReq ? leaveRequestState : null);
  prisma.leaveRequest.update = async ({ data }) => {
    leaveRequestState = { ...leaveRequestState, ...data };
    return leaveRequestState;
  };

  prisma.payrollCycle.findFirst = async () => ({
    id: UUIDS.cycle,
    month: 'December 2026',
    monthNum: 12,
    year: 2026,
    cost: 10000,
    status: 'Processing',
    employeesCount: 1,
  });
  prisma.payrollCycle.findMany = async () => [
    {
      id: UUIDS.cycle,
      month: 'December 2026',
      monthNum: 12,
      year: 2026,
      cost: 10000,
      status: 'Processing',
      employeesCount: 1,
    },
  ];
  prisma.payrollRecord.findMany = async () => [
    {
      id: UUIDS.payrollRec,
      cycleId: UUIDS.cycle,
      employeeId: UUIDS.employeeEmp,
      employee: usersById[UUIDS.employeeUser].employee,
      month: 'December 2026',
      monthNum: 12,
      year: 2026,
      gross: 11500,
      basic: 5750,
      hra: 2875,
      allowances: 2875,
      tax: 1150,
      pf: 690,
      deductions: 1840,
      net: 9660,
      status: 'Pending Review',
    },
  ];
  prisma.statutoryFiling.findMany = async () => [
    {
      id: 'stat-1',
      type: 'EPF',
      period: 'December 2026',
      dueDate: new Date('2027-01-15'),
      amount: 4250,
      employeesCovered: 4,
      challanNumber: 'EPF-202612-001',
      status: 'Filed',
      filedAt: new Date('2026-12-15'),
    },
  ];

  prisma.onboardingRecord.findFirst = async ({ where }) => (where.id === UUIDS.onboarding ? onboardingState : null);
  prisma.onboardingRecord.update = async ({ data }) => {
    onboardingState = { ...onboardingState, ...data };
    return onboardingState;
  };

  prisma.offboardingRecord.findFirst = async ({ where }) => (where.id === UUIDS.offboarding ? offboardingState : null);
  prisma.offboardingRecord.update = async ({ data }) => {
    offboardingState = { ...offboardingState, ...data };
    return offboardingState;
  };

  prisma.asset.findFirst = async ({ where }) => (where.id === UUIDS.asset ? assetState : null);
  prisma.asset.update = async ({ data }) => {
    assetState = {
      ...assetState,
      ...data,
      assignedTo: data.assignedToId ? usersById[UUIDS.employeeUser].employee : null,
    };
    return assetState;
  };

  prisma.setting.findMany = async () => [];
  prisma.setting.findUnique = async () => null;
  prisma.setting.upsert = async ({ create }) => ({ id: 'set-1', ...create });

  prisma.timesheet.create = async ({ data }) => ({
    id: 'ts-1',
    ...data,
    employee: usersById[UUIDS.employeeUser].employee,
  });
  prisma.timesheet.findMany = async () => [];
  prisma.shift.findMany = async () => [{ id: 'sh-1', name: 'General', timing: '09:00-18:00', department: 'All', assignedCount: 10, graceMins: 15 }];
  prisma.holiday.findMany = async () => [{ id: 'hol-1', name: 'New Year', date: new Date('2026-01-01'), type: 'National', location: 'All', description: '' }];
  prisma.expense.findMany = async () => [];
  prisma.jobPosting.findMany = async () => [{ id: 'job-1', title: 'Engineer', department: 'Engineering', location: 'Remote', type: 'Full-Time', openings: 1, status: 'Open', description: '', _count: { candidates: 2 } }];
  prisma.candidate.findMany = async () => [];
  prisma.performanceGoal.findMany = async () => [];
  prisma.feedback.findMany = async () => [];
  prisma.task.findMany = async () => [];
  prisma.policyDocument.findMany = async () => [];
  prisma.lmsCourse.findMany = async () => [];
  prisma.helpdeskTicket.findMany = async () => [];
  prisma.announcement.findMany = async () => [];
  prisma.notification.findMany = async () => [];
  prisma.employee.count = async () => 4;
  prisma.leaveRequest.count = async () => 1;
  prisma.attendance.count = async () => 3;
  prisma.task.count = async () => 2;
  prisma.payrollCycle.count = async () => 1;
  prisma.helpdeskTicket.count = async () => 0;
  prisma.jobPosting.count = async () => 1;

  prisma.$transaction = async (arg) => {
    if (typeof arg === 'function') return arg(prisma);
    return Promise.all(arg);
  };
}

async function req(path, { method = 'GET', body, token, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';
    const incoming = new http.IncomingMessage(socket);
    incoming.method = method;
    incoming.url = path;
    incoming.headers = {
      host: '127.0.0.1',
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}),
    };

    const payload = body !== undefined ? Buffer.from(JSON.stringify(body)) : null;
    if (payload) {
      incoming.headers['content-length'] = String(payload.length);
    }

    const res = new http.ServerResponse(incoming);
    const chunks = [];
    res.assignSocket(socket);
    res.write = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    const origEnd = res.end.bind(res);
    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // non-JSON (e.g., CSV)
      }
      const headerMap = new Map(
        Object.entries(res.getHeaders()).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v)])
      );
      resolve({ status: res.statusCode, headers: headerMap, body: parsed });
      return origEnd(chunk, encoding, cb);
    };

    res.on('error', reject);
    app(incoming, res);
    if (payload) incoming.push(payload);
    incoming.push(null);
  });
}

test.before(async () => {
  installPrismaStubs();
});

test.after(async () => {});

test('Health and standard error contract', async () => {
  const health = await req('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');

  const notFound = await req('/v1/unknown-route');
  assert.equal(notFound.status, 404);
  assert.ok(notFound.body.message);
  assert.equal(notFound.body.status, 404);
  assert.ok(Array.isArray(notFound.body.details));

  const unauth = await req('/v1/auth/me');
  assert.equal(unauth.status, 401);
  assert.equal(unauth.body.status, 401);
});

test('Auth login, refresh, me, OTP without email, reset-password, logout', async () => {
  const loginRes = await req('/v1/auth/login', {
    method: 'POST',
    body: { email: 'employee@peoplesphere.local', password: 'Password@123' },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.body.accessToken);
  assert.ok(loginRes.body.refreshToken);
  assert.deepEqual(Object.keys(loginRes.body.user).sort(), [
    'avatar',
    'department',
    'email',
    'employeeId',
    'id',
    'name',
    'role',
  ]);
  assert.equal(loginRes.body.user.role, 'employee');

  const refreshRes = await req('/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: loginRes.body.refreshToken },
  });
  assert.equal(refreshRes.status, 200);
  assert.ok(refreshRes.body.accessToken);

  const meRes = await req('/v1/auth/me', { token: refreshRes.body.accessToken });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.email, 'employee@peoplesphere.local');

  // Alias /api/v1 also works
  const aliasMe = await req('/api/v1/auth/me', { token: refreshRes.body.accessToken });
  assert.equal(aliasMe.status, 200);

  // Forgot password -> OTP -> Reset password
  const forgotRes = await req('/v1/auth/forgot-password', {
    method: 'POST',
    body: { email: 'employee@peoplesphere.local' },
  });
  assert.equal(forgotRes.status, 200);
  assert.ok(forgotRes.body.message);

  // Simulate known OTP for verification test
  storedOtp = {
    id: 'otp-test',
    userId: UUIDS.employeeUser,
    otpHash: bcrypt.hashSync('654321', 4),
    otpLookupHash: hmacOtpLookup('654321'),
    purpose: 'password-reset',
    attempts: 0,
    verifiedAt: null,
  };

  const verifyRes = await req('/v1/auth/verify-otp', {
    method: 'POST',
    body: { otp: '654321' },
  });
  assert.equal(verifyRes.status, 200);
  assert.ok(verifyRes.body.resetToken);

  const mismatchReset = await req('/v1/auth/reset-password', {
    method: 'POST',
    body: { password: 'NewPassword1!', confirmPassword: 'DifferentPassword1!', resetToken: verifyRes.body.resetToken },
  });
  assert.equal(mismatchReset.status, 400);

  const resetRes = await req('/v1/auth/reset-password', {
    method: 'POST',
    body: { password: 'NewPassword1!', confirmPassword: 'NewPassword1!', resetToken: verifyRes.body.resetToken },
  });
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.body.message);

  // Logout & verify refresh returns 401 afterwards
  const logoutRes = await req('/v1/auth/logout', {
    method: 'POST',
    token: refreshRes.body.accessToken,
    body: { refreshToken: loginRes.body.refreshToken },
  });
  assert.equal(logoutRes.status, 200);

  const revokedRefresh = await req('/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken: loginRes.body.refreshToken },
  });
  assert.equal(revokedRefresh.status, 401);
});

test('RBAC enforcement across admin, hr, manager, employee', async () => {
  const adminToken = signAccessToken(usersById[UUIDS.adminUser]);
  const hrToken = signAccessToken(usersById[UUIDS.hrUser]);
  const managerToken = signAccessToken(usersById[UUIDS.managerUser]);
  const employeeToken = signAccessToken(usersById[UUIDS.employeeUser]);

  assert.equal((await req('/v1/employees', { token: employeeToken })).status, 403);
  assert.equal((await req('/v1/employees', { token: managerToken })).status, 200);
  assert.equal((await req('/v1/org-chart', { token: managerToken })).status, 200);

  assert.equal(
    (
      await req('/v1/employees', {
        method: 'POST',
        token: managerToken,
        body: { name: 'New Hire', email: 'hire@peoplesphere.local' },
      })
    ).status,
    403
  );

  const createdEmp = await req('/v1/employees', {
    method: 'POST',
    token: hrToken,
    body: { name: 'New Hire', email: 'hire@peoplesphere.local', department: 'Engineering', role: 'QA Engineer' },
  });
  assert.equal(createdEmp.status, 201);
  assert.match(createdEmp.body.employeeCode, /^SWZ-\d{4}$/);

  assert.equal((await req('/v1/payroll/summary', { token: employeeToken })).status, 403);
  const payrollSummary = await req('/v1/payroll/summary', { token: hrToken });
  assert.equal(payrollSummary.status, 200);
  assert.deepEqual(Object.keys(payrollSummary.body).sort(), ['deductions', 'gross', 'net', 'processed']);

  assert.equal(
    (await req('/v1/settings/organization', { method: 'PUT', token: hrToken, body: { companyName: 'Test' } })).status,
    403
  );
  assert.equal(
    (
      await req('/v1/settings/organization', {
        method: 'PUT',
        token: adminToken,
        body: { companyName: 'PeopleSphere', legalName: '', address: '', timezone: 'Asia/Dubai' },
      })
    ).status,
    200
  );
});

test('Attendance, Leave atomic approval, Onboarding/Offboarding stage progression, Assets, Reports', async () => {
  const hrToken = signAccessToken(usersById[UUIDS.hrUser]);
  const managerToken = signAccessToken(usersById[UUIDS.managerUser]);
  const employeeToken = signAccessToken(usersById[UUIDS.employeeUser]);

  // Attendance check-in -> Working, check-out -> Present
  const ci = await req('/v1/attendance/check-in', {
    method: 'POST',
    token: employeeToken,
    body: { note: 'Starting shift' },
  });
  assert.equal(ci.status, 201);
  assert.equal(ci.body.status, 'Working');

  const co = await req('/v1/attendance/check-out', {
    method: 'POST',
    token: employeeToken,
    body: {},
  });
  assert.equal(co.status, 200);
  assert.equal(co.body.status, 'Present');

  // Leave balance & atomic approval
  const balBefore = await req('/v1/leave/balance', { token: employeeToken });
  assert.equal(balBefore.status, 200);
  assert.equal(balBefore.body.annual, 16);

  const approve = await req(`/v1/leave/requests/${UUIDS.leaveReq}/status`, {
    method: 'PATCH',
    token: managerToken,
    body: { status: 'Approved' },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.body.status, 'Approved');

  const balAfter = await req('/v1/leave/balance', { token: employeeToken });
  assert.equal(balAfter.body.annual, 14);

  // Onboarding checklist toggle & stage recomputation
  const ob1 = await req(`/v1/onboarding/${UUIDS.onboarding}/checklist/item-1`, {
    method: 'PATCH',
    token: hrToken,
    body: {},
  });
  assert.equal(ob1.status, 200);
  assert.equal(ob1.body.stage, 'In Progress');

  const ob2 = await req(`/v1/onboarding/${UUIDS.onboarding}/checklist/item-2`, {
    method: 'PATCH',
    token: hrToken,
    body: {},
  });
  assert.equal(ob2.status, 200);
  assert.equal(ob2.body.stage, 'Completed');

  // Offboarding clearance toggle & status recomputation
  const off1 = await req(`/v1/offboarding/${UUIDS.offboarding}/clearance/clr-1`, {
    method: 'PATCH',
    token: hrToken,
    body: {},
  });
  assert.equal(off1.status, 200);
  assert.equal(off1.body.status, 'In Progress');

  // Asset assign & return to Unassigned
  const assigned = await req(`/v1/assets/${UUIDS.asset}/assign`, {
    method: 'PATCH',
    token: hrToken,
    body: { assignedTo: 'Elena Rostova' },
  });
  assert.equal(assigned.status, 200);
  assert.equal(assigned.body.status, 'Assigned');
  assert.equal(assigned.body.assignedTo, 'Elena Rostova');

  const unassigned = await req(`/v1/assets/${UUIDS.asset}/assign`, {
    method: 'PATCH',
    token: hrToken,
    body: { assignedTo: 'Unassigned' },
  });
  assert.equal(unassigned.status, 200);
  assert.equal(unassigned.body.status, 'Available');
  assert.equal(unassigned.body.assignedTo, 'Unassigned');

  // Reports analytics & CSV challan export
  const analytics = await req('/v1/reports/analytics', { token: managerToken });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.body.chartData.length, 6);
  assert.ok(Array.isArray(analytics.body.departmentBreakdown));

  const csvRes = await req('/v1/payroll/statutory?format=csv', { token: hrToken });
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);

  // Invalid date returns 400 instead of 500
  const badDateReg = await req('/v1/attendance/regularize', {
    method: 'POST',
    token: managerToken,
    body: { employee: 'Elena Rostova', date: 'not-a-date', checkIn: '09:00', checkOut: '18:00' },
  });
  assert.equal(badDateReg.status, 400);

  // Additional module smoke checks
  const routesToVerify = [
    ['/v1/timesheets', employeeToken],
    ['/v1/shifts', managerToken],
    ['/v1/leave/holidays', employeeToken],
    ['/v1/payroll/cycles', hrToken],
    ['/v1/payroll/records', hrToken],
    ['/v1/payroll/payslips', employeeToken],
    ['/v1/expenses', employeeToken],
    ['/v1/recruitment/jobs', hrToken],
    ['/v1/recruitment/candidates', hrToken],
    ['/v1/performance/goals', managerToken],
    ['/v1/performance/feedback', managerToken],
    ['/v1/tasks', employeeToken],
    ['/v1/documents', employeeToken],
    ['/v1/lms/courses', employeeToken],
    ['/v1/helpdesk/tickets', employeeToken],
    ['/v1/announcements', employeeToken],
    ['/v1/notifications', employeeToken],
    ['/v1/settings', employeeToken],
    ['/v1/dashboard', employeeToken],
  ];
  for (const [path, tok] of routesToVerify) {
    const r = await req(path, { token: tok });
    assert.equal(r.status, 200, `Expected 200 for ${path}, got ${r.status}`);
  }
});
