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

test('Only Admin can create HR login/password and provision HR access via /users or /employees', async () => {
  const adminUserId = '11110000-1111-4111-8111-111100001111';
  const hrActorId = '22220000-2222-4222-8222-222200002222';
  const rolesByName = {
    admin: { id: 'role-admin', name: 'admin', permissions: [] },
    hr: { id: 'role-hr', name: 'hr', permissions: [] },
    manager: { id: 'role-manager', name: 'manager', permissions: [] },
    employee: { id: 'role-employee', name: 'employee', permissions: [] },
  };
  const rolesById = Object.fromEntries(Object.values(rolesByName).map((r) => [r.id, r]));

  const users = [
    {
      id: adminUserId,
      name: 'Platform Admin',
      email: 'admin@peoplesphere.local',
      passwordHash: bcrypt.hashSync('AdminPass123!', 4),
      status: 'ACTIVE',
      deletedAt: null,
      department: 'Administration',
      roleId: 'role-admin',
      role: rolesByName.admin,
      employee: null,
    },
    {
      id: hrActorId,
      name: 'Existing HR',
      email: 'hr-actor@peoplesphere.local',
      passwordHash: bcrypt.hashSync('HrActorPass123!', 4),
      status: 'ACTIVE',
      deletedAt: null,
      department: 'Human Resources',
      roleId: 'role-hr',
      role: rolesByName.hr,
      employee: { id: 'emp-hr-actor', department: { name: 'Human Resources' }, deletedAt: null },
    },
  ];
  const employees = [];

  let userSeq = 1;
  let empSeq = 1;

  prisma.role.findFirst = async ({ where }) => rolesByName[where?.name] || null;
  prisma.department.findFirst = async () => ({ id: 'dept-hr', name: 'Human Resources' });
  prisma.auditLog.create = async () => ({ id: 'aud-1' });
  prisma.refreshSession.create = async () => ({ id: 'sess-1' });
  prisma.refreshSession.update = async () => ({ id: 'sess-1' });
  prisma.refreshSession.updateMany = async () => ({ count: 1 });
  prisma.leaveBalance.upsert = async () => ({});
  prisma.$transaction = async (arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg));

  prisma.user.findUnique = async ({ where }) =>
    users.find((u) => (where.email ? u.email === where.email : u.id === where.id)) || null;
  prisma.user.findFirst = async ({ where }) =>
    users.find((u) => {
      if (where?.id && u.id !== where.id) return false;
      if (where?.email?.equals && u.email.toLowerCase() !== where.email.equals.toLowerCase()) return false;
      if (typeof where?.email === 'string' && u.email !== where.email) return false;
      return Boolean(where?.id || where?.email);
    }) || null;
  prisma.user.create = async ({ data }) => {
    const role = rolesById[data.roleId] || rolesByName.employee;
    const created = {
      id: `33330000-3333-4333-8333-00000000000${userSeq++}`,
      status: 'ACTIVE',
      deletedAt: null,
      ...data,
      role,
      employee: null,
    };
    users.push(created);
    return created;
  };
  prisma.user.update = async ({ where, data }) => {
    const u = users.find((item) => item.id === where.id);
    if (!u) return null;
    Object.assign(u, data);
    if (data.roleId && rolesById[data.roleId]) {
      u.role = rolesById[data.roleId];
    }
    return u;
  };

  prisma.employee.count = async () => employees.length;
  prisma.employee.findUnique = async ({ where }) =>
    employees.find((e) => e.employeeCode === where.employeeCode) || null;
  prisma.employee.findFirst = async ({ where }) => {
    return (
      employees.find((emp) => {
        if (where?.deletedAt === null && emp.deletedAt !== null) return false;
        if (where?.deletedAt?.not === null && emp.deletedAt === null) return false;
        if (where?.id && emp.id !== where.id) return false;
        if (where?.userId && emp.userId !== where.userId) return false;
        if (where?.email && emp.email !== where.email) return false;
        if (where?.OR) {
          return where.OR.some(
            (cond) =>
              (cond.userId && emp.userId === cond.userId) ||
              (cond.email?.equals && emp.email.toLowerCase() === cond.email.equals.toLowerCase()) ||
              (cond.employeeCode?.equals && emp.employeeCode.toLowerCase() === cond.employeeCode.equals.toLowerCase()) ||
              (cond.name?.equals && emp.name.toLowerCase() === cond.name.equals.toLowerCase())
          );
        }
        return Boolean(where?.id || where?.userId || where?.email);
      }) || null
    );
  };
  prisma.employee.create = async ({ data }) => {
    const linkedUser = data.userId ? users.find((u) => u.id === data.userId) || null : null;
    const created = {
      id: `44440000-4444-4444-8444-00000000000${empSeq++}`,
      ...data,
      department: { name: data.departmentName },
      manager: null,
      user: linkedUser,
      deletedAt: null,
    };
    employees.push(created);
    if (linkedUser) linkedUser.employee = created;
    return created;
  };
  prisma.employee.update = async ({ where, data }) => {
    const emp = employees.find((e) => e.id === where.id);
    if (!emp) return null;
    Object.assign(emp, data);
    if (data.userId) {
      emp.user = users.find((u) => u.id === data.userId) || emp.user;
      if (emp.user) emp.user.employee = emp;
    }
    return emp;
  };

  const adminToken = signAccessToken(users[0]);
  const hrToken = signAccessToken(users[1]);

  // 1. Admin creates HR login + password via POST /v1/users -> HR can log in immediately
  const hrUserRes = await dispatch('/v1/users', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Priya HR',
      email: 'priya.hr@peoplesphere.local',
      password: 'HrPassword123',
      role: 'hr',
      department: 'Human Resources',
    },
  });
  assert.equal(hrUserRes.status, 201);
  assert.equal(hrUserRes.body.role, 'hr');
  assert.ok(hrUserRes.body.employeeId);

  const hrLoginRes = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'priya.hr@peoplesphere.local', password: 'HrPassword123' },
  });
  assert.equal(hrLoginRes.status, 200);
  assert.equal(hrLoginRes.body.user.role, 'hr');
  assert.equal(hrLoginRes.body.user.employeeId, hrUserRes.body.employeeId);

  // 2. Non-admin (HR) cannot create an HR account via /v1/users or /v1/employees
  const hrBlockedUsers = await dispatch('/v1/users', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Rogue HR',
      email: 'rogue@peoplesphere.local',
      password: 'HrPassword123',
      role: 'hr',
    },
  });
  assert.equal(hrBlockedUsers.status, 403);

  const hrBlockedEmp = await dispatch('/v1/employees', {
    method: 'POST',
    token: hrToken,
    body: {
      name: 'Rogue HR',
      email: 'rogue2@peoplesphere.local',
      department: 'Human Resources',
      role: 'HR Specialist',
      rbacRole: 'hr',
      password: 'HrPassword123',
    },
  });
  assert.equal(hrBlockedEmp.status, 403);

  // 3. Admin creates HR employee + password via POST /v1/employees
  const adminHrEmp = await dispatch('/v1/employees', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Neha HR',
      email: 'neha.hr@peoplesphere.local',
      department: 'Human Resources',
      role: 'HR Lead',
      rbacRole: 'hr',
      password: 'NehaHrPass123',
    },
  });
  assert.equal(adminHrEmp.status, 201);
  assert.equal(adminHrEmp.body.rbacRole, 'hr');
  assert.match(adminHrEmp.body.employeeCode, /^SWZ-\d{4}$/);

  const nehaLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'neha.hr@peoplesphere.local', password: 'NehaHrPass123' },
  });
  assert.equal(nehaLogin.status, 200);
  assert.equal(nehaLogin.body.user.role, 'hr');

  // 4. Non-admin (HR) cannot change another HR account's password
  const hrBlockedPassword = await dispatch(`/v1/employees/${adminHrEmp.body.id}/set-password`, {
    method: 'POST',
    token: hrToken,
    body: { password: 'ChangedPass123' },
  });
  assert.equal(hrBlockedPassword.status, 403);

  // 5. Admin promotes a regular employee to HR and sets password via PATCH /v1/employees/:id
  const regularEmp = await dispatch('/v1/employees', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Sam Staff',
      email: 'sam@peoplesphere.local',
      department: 'Operations',
      role: 'Coordinator',
    },
  });
  assert.equal(regularEmp.status, 201);

  const promoted = await dispatch(`/v1/employees/${regularEmp.body.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      rbacRole: 'hr',
      password: 'PromotedHrPass123',
    },
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.rbacRole, 'hr');

  const samLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'sam@peoplesphere.local', password: 'PromotedHrPass123' },
  });
  assert.equal(samLogin.status, 200);
  assert.equal(samLogin.body.user.role, 'hr');

  // 6. Soft-deleting an employee and re-creating with the same email succeeds without 409 Conflict
  const removed = await dispatch(`/v1/employees/${regularEmp.body.id}`, {
    method: 'DELETE',
    token: adminToken,
  });
  assert.equal(removed.status, 200);

  const recreated = await dispatch('/v1/employees', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Sam Rehired',
      email: 'sam@peoplesphere.local',
      department: 'Operations',
      role: 'Lead Coordinator',
      password: 'RehiredPass123',
    },
  });
  assert.equal(recreated.status, 201);
  assert.match(recreated.body.employeeCode, /^SWZ-\d{4}$/);

  const rehiredLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'sam@peoplesphere.local', password: 'RehiredPass123' },
  });
  assert.equal(rehiredLogin.status, 200);

  // 7. If a User's email was updated via PATCH /v1/users/:id, linked Employee email stays synced
  const updatedUser = await dispatch(`/v1/users/${recreated.body.userId}`, {
    method: 'PATCH',
    token: adminToken,
    body: { email: 'sam.new@peoplesphere.local' },
  });
  assert.equal(updatedUser.status, 200);

  const duplicateViaNewEmail = await dispatch('/v1/employees', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Duplicate Sam',
      email: 'sam.new@peoplesphere.local',
      department: 'Operations',
      role: 'Coordinator',
    },
  });
  assert.equal(duplicateViaNewEmail.status, 409);
  assert.equal(duplicateViaNewEmail.body.message, 'An employee with this email already exists');
});
