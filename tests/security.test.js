process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../src/config/db');
const env = require('../src/config/env');
const app = require('../src/app');
const { signAccessToken } = require('../src/utils/tokens');

const { validateProductionSecurity } = env;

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

test('Production config validator rejects weak, short, duplicate secrets and wildcard CORS', () => {
  assert.throws(() =>
    validateProductionSecurity({
      nodeEnv: 'production',
      jwt: { accessSecret: 'supersecret', refreshSecret: 'b'.repeat(40), resetSecret: 'c'.repeat(40) },
      corsOrigins: ['https://app.peoplesphere.local'],
    })
  );

  assert.throws(() =>
    validateProductionSecurity({
      nodeEnv: 'production',
      jwt: { accessSecret: 'a'.repeat(40), refreshSecret: 'a'.repeat(40), resetSecret: 'c'.repeat(40) },
      corsOrigins: ['https://app.peoplesphere.local'],
    })
  );

  assert.throws(() =>
    validateProductionSecurity({
      nodeEnv: 'production',
      jwt: { accessSecret: 'a'.repeat(40), refreshSecret: 'b'.repeat(40), resetSecret: 'c'.repeat(40) },
      corsOrigins: ['*'],
    })
  );

  assert.doesNotThrow(() =>
    validateProductionSecurity({
      nodeEnv: 'production',
      jwt: { accessSecret: 'a'.repeat(40), refreshSecret: 'b'.repeat(40), resetSecret: 'c'.repeat(40) },
      corsOrigins: ['https://app.peoplesphere.local'],
    })
  );
});

test('JWT pinning rejects wrong issuer/audience/type and static /uploads is blocked', async () => {
  const wrongIssuer = jwt.sign(
    { sub: '11111111-1111-4111-8111-111111111111', type: 'access' },
    env.jwt.accessSecret,
    { algorithm: 'HS256', issuer: 'evil-issuer', audience: env.jwt.audience }
  );
  const res1 = await dispatch('/v1/auth/me', { token: wrongIssuer });
  assert.equal(res1.status, 401);

  const wrongType = jwt.sign(
    { sub: '11111111-1111-4111-8111-111111111111', type: 'refresh' },
    env.jwt.accessSecret,
    { algorithm: 'HS256', issuer: env.jwt.issuer, audience: env.jwt.audience }
  );
  const res2 = await dispatch('/v1/auth/me', { token: wrongType });
  assert.equal(res2.status, 401);

  // Public /uploads static serving is removed
  const staticUploads = await dispatch('/uploads/documents/secret.pdf');
  assert.equal(staticUploads.status, 404);

  // Authenticated /v1/files rejects unauthenticated calls
  const unauthFile = await dispatch('/v1/files/documents/secret.pdf');
  assert.equal(unauthFile.status, 401);
});

test('Account lockout after 5 failed attempts, XSS sanitization, and path traversal block', async () => {
  const userState = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Sec User',
    email: 'sec@peoplesphere.local',
    passwordHash: bcrypt.hashSync('StrongPass123!', 4),
    status: 'ACTIVE',
    deletedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    role: { name: 'employee', permissions: [] },
    employee: { id: '22222222-2222-4222-8222-222222222222', department: { name: 'Engineering' } },
  };
  const auditEvents = [];

  prisma.user.findUnique = async ({ where }) => (where.email === userState.email ? userState : null);
  prisma.user.findFirst = async ({ where }) => (where.id === userState.id ? userState : null);
  prisma.user.update = async ({ data }) => {
    Object.assign(userState, data);
    return userState;
  };
  prisma.auditLog.create = async ({ data }) => {
    auditEvents.push(data.action);
    return { id: 'a-1' };
  };
  prisma.task.create = async ({ data }) => ({
    id: 't-1',
    ...data,
    assignee: null,
    createdAt: new Date(),
  });

  // 4 failed attempts -> 401, 5th failed attempt -> 423 Locked
  for (let i = 1; i <= 4; i++) {
    const r = await dispatch('/v1/auth/login', {
      method: 'POST',
      body: { email: userState.email, password: 'WrongPassword1' },
    });
    assert.equal(r.status, 401);
  }
  const locked = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: userState.email, password: 'WrongPassword1' },
  });
  assert.equal(locked.status, 423);
  assert.ok(auditEvents.includes('auth.lockout'));

  // Unlock for authenticated XSS & file traversal checks
  userState.lockedUntil = null;
  userState.failedLoginAttempts = 0;
  const token = signAccessToken(userState);

  const xssTask = await dispatch('/v1/tasks', {
    method: 'POST',
    token,
    body: { title: '<script>alert(1)</script>Review Security Policy', priority: 'High' },
  });
  assert.equal(xssTask.status, 201);
  assert.equal(xssTask.body.title, 'Review Security Policy');

  const traversal = await dispatch('/v1/files/documents/..%2F.env', { token });
  assert.equal(traversal.status, 400);
});

test('HR/Admin employee password provisioning and privilege-escalation guard', async () => {
  const hrUser = {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'HR Lead',
    email: 'hr@solwyz.com',
    status: 'ACTIVE',
    deletedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    role: { name: 'hr', permissions: [] },
    employee: { id: '44444444-4444-4444-8444-444444444444', department: { name: 'HR' } },
  };
  const targetEmp = {
    id: '55555555-5555-4555-8555-555555555555',
    userId: '66666666-6666-4666-8666-666666666666',
    employeeCode: 'EMP-0099',
    name: 'Dev User',
    firstName: 'Dev',
    lastName: 'User',
    email: 'dev@solwyz.com',
    departmentName: 'Engineering',
    department: { name: 'Engineering' },
    status: 'Active',
    joiningDate: new Date(),
    salary: 100000,
    manager: null,
    user: { id: '66666666-6666-4666-8666-666666666666', role: { name: 'employee' } },
  };
  const adminEmp = {
    ...targetEmp,
    id: '77777777-7777-4777-8777-777777777777',
    userId: '88888888-8888-4888-8888-888888888888',
    employeeCode: 'EMP-0001',
    user: { id: '88888888-8888-4888-8888-888888888888', role: { name: 'admin' } },
  };

  prisma.user.findFirst = async ({ where }) => (where.id === hrUser.id ? hrUser : null);
  prisma.user.findUnique = async ({ where }) => {
    if (where.id === targetEmp.userId) return targetEmp.user;
    if (where.id === adminEmp.userId) return adminEmp.user;
    return null;
  };
  prisma.user.create = async ({ data }) => ({ id: '99999999-9999-4999-8999-999999999999', ...data });
  prisma.user.update = async ({ where, data }) => ({ id: where.id, ...data });
  prisma.role.findFirst = async () => ({ id: 'role-emp', name: 'employee' });
  prisma.department.findFirst = async () => ({ id: 'dept-1', name: 'Engineering' });
  prisma.employee.count = async () => 10;
  prisma.employee.findUnique = async () => null;
  prisma.employee.findFirst = async ({ where }) => {
    if (where?.email) return null;
    if (where?.id === targetEmp.id) return targetEmp;
    if (where?.id === adminEmp.id) return adminEmp;
    return null;
  };
  prisma.employee.create = async ({ data }) => ({
    id: 'aaaaaaaa-1111-4111-8111-111111111111',
    ...data,
    department: { name: data.departmentName },
    manager: null,
    user: { status: 'ACTIVE' },
  });
  prisma.leaveBalance.upsert = async () => ({});
  prisma.refreshSession.updateMany = async () => ({ count: 1 });
  prisma.auditLog.create = async () => ({ id: 'aud-1' });
  prisma.$transaction = async (ops) => Promise.all(ops);

  const hrToken = signAccessToken(hrUser);

  // HR creating employee without password generates strong one-time temporaryPassword
  const created = await dispatch('/v1/employees', {
    method: 'POST',
    token: hrToken,
    body: { name: 'New Staff', email: 'newstaff@solwyz.com', department: 'Engineering', role: 'Engineer' },
  });
  assert.equal(created.status, 201);
  assert.ok(created.body.temporaryPassword);
  assert.match(created.body.temporaryPassword, /[A-Z]/);
  assert.match(created.body.temporaryPassword, /[a-z]/);
  assert.match(created.body.temporaryPassword, /[0-9]/);

  // HR setting password for regular employee succeeds
  const setEmpPass = await dispatch(`/v1/employees/${targetEmp.id}/set-password`, {
    method: 'POST',
    token: hrToken,
    body: { password: 'EmployeePass123' },
  });
  assert.equal(setEmpPass.status, 200);

  // HR trying to reset an admin's password is blocked with 403
  const escalate = await dispatch(`/v1/employees/${adminEmp.id}/set-password`, {
    method: 'POST',
    token: hrToken,
    body: { password: 'EmployeePass123' },
  });
  assert.equal(escalate.status, 403);
});
