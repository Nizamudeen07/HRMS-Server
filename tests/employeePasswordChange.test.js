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

test('Employee can change their own password when authenticated', async () => {
  const empUserId = 'aaaaaaaa-1111-4111-8111-111111111111';
  const empId = 'bbbbbbbb-2222-4222-8222-222222222222';
  const userState = {
    id: empUserId,
    name: 'Elena Rostova',
    email: 'elena@peoplesphere.local',
    passwordHash: bcrypt.hashSync('OldPass123!', 4),
    status: 'ACTIVE',
    deletedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    department: 'Engineering',
    role: { name: 'employee', permissions: [] },
    employee: {
      id: empId,
      name: 'Elena Rostova',
      email: 'elena@peoplesphere.local',
      department: { name: 'Engineering' },
      deletedAt: null,
    },
  };
  let revokedCalls = 0;

  prisma.user.findUnique = async ({ where }) => (where.email === userState.email || where.id === userState.id ? userState : null);
  prisma.user.findFirst = async ({ where }) => (where.id === userState.id ? userState : null);
  prisma.user.update = async ({ data }) => {
    Object.assign(userState, data);
    return userState;
  };
  prisma.refreshSession.create = async () => ({ id: 'sess-new' });
  prisma.refreshSession.update = async () => ({ id: 'sess-new' });
  prisma.refreshSession.updateMany = async () => {
    revokedCalls += 1;
    return { count: 1 };
  };
  prisma.auditLog.create = async () => ({ id: 'aud-1' });
  prisma.$transaction = async (ops) => Promise.all(ops);

  const token = signAccessToken(userState);

  // Unauthenticated blocked
  const unauth = await dispatch('/v1/auth/change-password', {
    method: 'POST',
    body: { currentPassword: 'OldPass123!', newPassword: 'NewPass456!' },
  });
  assert.equal(unauth.status, 401);

  // Wrong current password rejected
  const wrongCurrent = await dispatch('/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { currentPassword: 'WrongPassword1', newPassword: 'NewPass456!', confirmPassword: 'NewPass456!' },
  });
  assert.equal(wrongCurrent.status, 400);

  // Mismatched confirmPassword rejected
  const mismatch = await dispatch('/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { currentPassword: 'OldPass123!', newPassword: 'NewPass456!', confirmPassword: 'OtherPass456!' },
  });
  assert.equal(mismatch.status, 400);

  // Reusing current password rejected
  const reuse = await dispatch('/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { currentPassword: 'OldPass123!', newPassword: 'OldPass123!', confirmPassword: 'OldPass123!' },
  });
  assert.equal(reuse.status, 400);

  // Successful password update
  const changed = await dispatch('/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { currentPassword: 'OldPass123!', newPassword: 'NewPass456!', confirmPassword: 'NewPass456!' },
  });
  assert.equal(changed.status, 200);
  assert.ok(changed.body.accessToken);
  assert.ok(changed.body.refreshToken);
  assert.equal(revokedCalls, 1);

  // Old password no longer works, new password works
  const oldLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'elena@peoplesphere.local', password: 'OldPass123!' },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await dispatch('/v1/auth/login', {
    method: 'POST',
    body: { email: 'elena@peoplesphere.local', password: 'NewPass456!' },
  });
  assert.equal(newLogin.status, 200);

  // PATCH /v1/auth/password alias also works
  const aliasChanged = await dispatch('/v1/auth/password', {
    method: 'PATCH',
    token: newLogin.body.accessToken,
    body: { currentPassword: 'NewPass456!', newPassword: 'ThirdPass789!' },
  });
  assert.equal(aliasChanged.status, 200);
});
