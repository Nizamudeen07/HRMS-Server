process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const bcrypt = require('bcrypt');
const prisma = require('../src/config/db');
const app = require('../src/app');
const { signAccessToken } = require('../src/utils/tokens');

function dispatch(path, { method = 'GET', body, token } = {}) {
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
    };

    const payload = body !== undefined ? Buffer.from(JSON.stringify(body)) : null;
    if (payload) incoming.headers['content-length'] = String(payload.length);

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
        // non-JSON
      }
      resolve({ status: res.statusCode, body: parsed });
      return origEnd(chunk, encoding, cb);
    };
    res.on('error', reject);
    app(incoming, res);
    if (payload) incoming.push(payload);
    incoming.push(null);
  });
}

test('Employee login and raising requests resolves userId, mismatched user name, unlinked email, and missing profile', async () => {
  const empUserId = '10101010-1010-4010-8010-101010101010';
  const empId = '20202020-2020-4020-8020-202020202020';
  const otherEmpId = '30303030-3030-4030-8030-303030303030';
  const unlinkedUserId = '40404040-4040-4040-8040-404040404040';
  const unlinkedEmpId = '50505050-5050-4050-8050-505050505050';
  const noProfileUserId = '60606060-6060-4060-8060-606060606060';
  const hrUserId = '70707070-7070-4070-8070-707070707070';

  const passwordHash = bcrypt.hashSync('Password@123', 4);

  const employees = [
    {
      id: empId,
      userId: empUserId,
      employeeCode: 'EMP-0010',
      name: 'Elena Rostova',
      firstName: 'Elena',
      lastName: 'Rostova',
      email: 'elena@peoplesphere.local',
      departmentName: 'Engineering',
      department: { name: 'Engineering' },
      status: 'Active',
      deletedAt: null,
    },
    {
      id: otherEmpId,
      userId: '80808080-8080-4080-8080-808080808080',
      employeeCode: 'EMP-0011',
      name: 'Marcus Vance',
      firstName: 'Marcus',
      lastName: 'Vance',
      email: 'marcus@peoplesphere.local',
      departmentName: 'Engineering',
      department: { name: 'Engineering' },
      status: 'Active',
      deletedAt: null,
    },
    {
      id: unlinkedEmpId,
      userId: null,
      employeeCode: 'EMP-0012',
      name: 'Unlinked Employee',
      firstName: 'Unlinked',
      lastName: 'Employee',
      email: 'unlinked@peoplesphere.local',
      departmentName: 'Operations',
      department: { name: 'Operations' },
      status: 'Active',
      deletedAt: null,
    },
  ];

  const users = {
    [empUserId]: {
      id: empUserId,
      name: 'Elena R.', // intentionally differs from Employee.name
      email: 'elena@peoplesphere.local',
      passwordHash,
      status: 'ACTIVE',
      deletedAt: null,
      department: 'Engineering',
      role: { name: 'employee', permissions: [] },
      employee: employees[0],
    },
    [unlinkedUserId]: {
      id: unlinkedUserId,
      name: 'Unlinked User',
      email: 'unlinked@peoplesphere.local',
      passwordHash,
      status: 'ACTIVE',
      deletedAt: null,
      department: 'Operations',
      role: { name: 'employee', permissions: [] },
      employee: null,
    },
    [noProfileUserId]: {
      id: noProfileUserId,
      name: 'Fresh Employee',
      email: 'fresh@peoplesphere.local',
      passwordHash,
      status: 'ACTIVE',
      deletedAt: null,
      department: 'General',
      role: { name: 'employee', permissions: [] },
      employee: null,
    },
    [hrUserId]: {
      id: hrUserId,
      name: 'HR Admin',
      email: 'hr@peoplesphere.local',
      passwordHash,
      status: 'ACTIVE',
      deletedAt: null,
      department: 'HR',
      role: { name: 'hr', permissions: [] },
      employee: null,
    },
  };

  prisma.user.findUnique = async ({ where }) =>
    Object.values(users).find((u) => u.email === where.email || u.id === where.id) || null;
  prisma.user.findFirst = async ({ where }) =>
    Object.values(users).find((u) => (where.id ? u.id === where.id : true)) || null;
  prisma.user.update = async ({ where }) => users[where.id];
  prisma.refreshSession.create = async () => ({ id: 'sess-1' });
  prisma.refreshSession.update = async () => ({ id: 'sess-1' });
  prisma.auditLog.create = async () => ({ id: 'aud-1' });

  prisma.department.findFirst = async () => ({ id: 'dept-gen', name: 'General' });
  prisma.employee.count = async () => employees.length;
  prisma.employee.findUnique = async ({ where }) =>
    employees.find((e) => e.employeeCode === where.employeeCode) || null;
  prisma.employee.update = async ({ where, data }) => {
    const emp = employees.find((e) => e.id === where.id);
    if (emp) Object.assign(emp, data);
    return emp;
  };
  prisma.employee.create = async ({ data }) => {
    const created = {
      id: '90909090-9090-4090-8090-909090909090',
      ...data,
      department: { name: data.departmentName },
      manager: null,
      user: null,
      deletedAt: null,
    };
    employees.push(created);
    return created;
  };
  prisma.employee.findFirst = async ({ where }) => {
    const matchesCond = (emp, cond) => {
      if (cond.userId && emp.userId !== cond.userId) return false;
      if (cond.employeeCode?.equals && emp.employeeCode.toLowerCase() !== cond.employeeCode.equals.toLowerCase()) {
        return false;
      }
      if (cond.email?.equals && emp.email.toLowerCase() !== cond.email.equals.toLowerCase()) return false;
      if (cond.name?.equals && emp.name.toLowerCase() !== cond.name.equals.toLowerCase()) return false;
      return Boolean(cond.userId || cond.employeeCode || cond.email || cond.name);
    };

    return (
      employees.find((emp) => {
        if (where?.deletedAt === null && emp.deletedAt !== null) return false;
        if (where?.deletedAt?.not === null && emp.deletedAt === null) return false;
        if (where?.id && emp.id !== where.id) return false;
        if (where?.userId && emp.userId !== where.userId) return false;
        if (where?.OR) {
          return where.OR.some((cond) => matchesCond(emp, cond));
        }
        return Boolean(where?.id || where?.userId);
      }) || null
    );
  };

  prisma.leaveBalance.upsert = async ({ where }) => ({
    id: 'bal-1',
    employeeId: where.employeeId_year.employeeId,
    year: where.employeeId_year.year,
    annualEntitled: 18,
    annualUsed: 0,
    sickEntitled: 12,
    sickUsed: 0,
    casualEntitled: 8,
    casualUsed: 0,
  });
  prisma.leaveRequest.findFirst = async () => null;
  prisma.leaveRequest.create = async ({ data }) => ({
    id: 'lr-new',
    ...data,
    employee: employees.find((e) => e.id === data.employeeId),
  });
  prisma.attendance.findUnique = async () => null;
  prisma.attendance.upsert = async ({ create }) => ({
    id: 'att-new',
    ...create,
    employee: employees.find((e) => e.id === create.employeeId),
  });

  const empToken = signAccessToken(users[empUserId]);

  // 1. Frontend sends user.id as employeeId on check-in and leave request
  const checkInByUserId = await dispatch('/v1/attendance/check-in', {
    method: 'POST',
    token: empToken,
    body: { employeeId: empUserId, note: 'Check-in via userId' },
  });
  assert.equal(checkInByUserId.status, 201);
  assert.equal(checkInByUserId.body.employeeId, empId);

  const leaveByUserId = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      employeeId: empUserId,
      type: 'Annual',
      fromDate: '2026-12-22',
      toDate: '2026-12-23',
      reason: 'Vacation',
    },
  });
  assert.equal(leaveByUserId.status, 201);
  assert.equal(leaveByUserId.body.employeeId, empId);
  assert.equal(leaveByUserId.body.employeeCode, 'EMP-0010');

  // 1b. Raising a request using short employeeCode (e.g. SWZ-0001 / EMP-0010)
  const leaveByCode = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      employeeId: 'EMP-0010',
      type: 'Annual',
      fromDate: '2026-12-23',
      toDate: '2026-12-23',
      reason: 'Short ID check',
    },
  });
  assert.equal(leaveByCode.status, 201);
  assert.equal(leaveByCode.body.employeeId, empId);
  assert.equal(leaveByCode.body.employeeCode, 'EMP-0010');

  // 2. Frontend sends user.name ('Elena R.') which differs from Employee.name ('Elena Rostova')
  const leaveByUserName = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      employee: 'Elena R.',
      type: 'Sick',
      fromDate: '2026-12-24',
      toDate: '2026-12-24',
      reason: 'Doctor visit',
    },
  });
  assert.equal(leaveByUserName.status, 201);
  assert.equal(leaveByUserName.body.employeeId, empId);

  // 3. Frontend sends null employeeId
  const leaveWithNullId = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      employeeId: null,
      type: 'Casual',
      fromDate: '2026-12-26',
      toDate: '2026-12-26',
    },
  });
  assert.equal(leaveWithNullId.status, 201);
  assert.equal(leaveWithNullId.body.employeeId, empId);

  // 4. Employee attempting to raise a request for another employee is still forbidden (403)
  const crossEmpAttempt = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: empToken,
    body: {
      employeeId: otherEmpId,
      type: 'Annual',
      fromDate: '2026-12-27',
      toDate: '2026-12-27',
    },
  });
  assert.equal(crossEmpAttempt.status, 403);

  // 5. Unlinked employee (userId was null, email matches) logs in -> auto-links and raises request
  const unlinkedLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'unlinked@peoplesphere.local', password: 'Password@123' },
  });
  assert.equal(unlinkedLogin.status, 200);
  assert.equal(unlinkedLogin.body.user.employeeId, unlinkedEmpId);

  const unlinkedLeave = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: unlinkedLogin.body.accessToken,
    body: {
      employeeId: unlinkedUserId,
      type: 'Annual',
      fromDate: '2026-12-28',
      toDate: '2026-12-28',
    },
  });
  assert.equal(unlinkedLeave.status, 201);
  assert.equal(unlinkedLeave.body.employeeId, unlinkedEmpId);

  // 6. Employee user without an Employee profile logs in -> auto-provisions profile and raises request
  const freshLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'fresh@peoplesphere.local', password: 'Password@123' },
  });
  assert.equal(freshLogin.status, 200);
  assert.ok(freshLogin.body.user.employeeId);

  const freshLeave = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: freshLogin.body.accessToken,
    body: {
      employeeId: noProfileUserId,
      type: 'Annual',
      fromDate: '2026-12-29',
      toDate: '2026-12-29',
    },
  });
  assert.equal(freshLeave.status, 201);
  assert.equal(freshLeave.body.employeeId, freshLogin.body.user.employeeId);

  // 7. HR/Admin passing non-existent employee still gets 404
  const hrToken = signAccessToken(users[hrUserId]);
  const hrMissing = await dispatch('/v1/leave/requests', {
    method: 'POST',
    token: hrToken,
    body: {
      employee: 'Non Existent Person',
      type: 'Annual',
      fromDate: '2026-12-30',
      toDate: '2026-12-30',
    },
  });
  assert.equal(hrMissing.status, 404);

  // 8. Admin/HR without an employee profile gets 200 zeroed leave balance instead of 400
  const adminNoEmpUserId = '99990000-9999-4999-8999-999900009999';
  users[adminNoEmpUserId] = {
    id: adminNoEmpUserId,
    name: 'Platform Admin',
    email: 'admin-no-emp@peoplesphere.local',
    passwordHash,
    status: 'ACTIVE',
    deletedAt: null,
    department: 'Administration',
    role: { name: 'admin', permissions: [] },
    employee: null,
  };
  const adminToken = signAccessToken(users[adminNoEmpUserId]);
  const adminBal = await dispatch('/v1/leave/balance', { token: adminToken });
  assert.equal(adminBal.status, 200);
  assert.deepEqual(adminBal.body, { annual: 0, sick: 0, casual: 0 });
});
