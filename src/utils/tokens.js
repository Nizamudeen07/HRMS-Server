const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { normalizeRole } = require('../middleware/authMiddleware');

const JWT_VERIFY_OPTS = {
  algorithms: ['HS256'],
  issuer: env.jwt.issuer,
  audience: env.jwt.audience,
};

const signAccessToken = (user) =>
  jwt.sign(
    {
      sub: user.id,
      type: 'access',
      role: normalizeRole(user.role?.name || user.roleName),
      employeeId: user.employee?.id || null,
      permissions: user.role?.permissions?.map((permission) => permission.permission?.key || permission.key) || [],
    },
    env.jwt.accessSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwt.accessExpiresIn,
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
      jwtid: crypto.randomUUID(),
    }
  );

const signRefreshToken = (user, sessionId) =>
  jwt.sign(
    { sub: user.id, type: 'refresh', sessionId },
    env.jwt.refreshSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwt.refreshExpiresIn,
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
      jwtid: crypto.randomUUID(),
    }
  );

const signResetToken = (userId) =>
  jwt.sign(
    { sub: userId, type: 'reset', purpose: 'password-reset' },
    env.jwt.resetSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwt.resetExpiresIn,
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
      jwtid: crypto.randomUUID(),
    }
  );

const verifyAccessToken = (token) => {
  const payload = jwt.verify(token, env.jwt.accessSecret, JWT_VERIFY_OPTS);
  if (payload.type && payload.type !== 'access') {
    throw new jwt.JsonWebTokenError('Invalid token type');
  }
  return payload;
};

const verifyRefreshToken = (token) => {
  const payload = jwt.verify(token, env.jwt.refreshSecret, JWT_VERIFY_OPTS);
  if (payload.type && payload.type !== 'refresh') {
    throw new jwt.JsonWebTokenError('Invalid token type');
  }
  return payload;
};

const verifyResetToken = (token) => {
  const payload = jwt.verify(token, env.jwt.resetSecret, JWT_VERIFY_OPTS);
  if (payload.purpose !== 'password-reset') {
    throw new jwt.JsonWebTokenError('Invalid token purpose');
  }
  return payload;
};

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

const hmacOtpLookup = (otp) =>
  crypto.createHmac('sha256', env.jwt.resetSecret).update(String(otp)).digest('hex');

const generateOtp = () => String(crypto.randomInt(100000, 999999));

module.exports = {
  signAccessToken,
  signRefreshToken,
  signResetToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyResetToken,
  hashToken,
  hmacOtpLookup,
  generateOtp,
};
