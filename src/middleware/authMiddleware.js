const jwt = require('jsonwebtoken');
const { StatusCodes } = require('http-status-codes');
const env = require('../config/env');
const prisma = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { ensureUserEmployee } = require('../utils/employeeLookup');

const normalizeRole = (roleName) => {
  const value = (roleName || '').trim().toLowerCase();
  if (value === 'super admin' || value === 'superadmin') return 'admin';
  if (value === 'hr/admin' || value === 'hr admin') return 'hr';
  return value || 'employee';
};

const authenticate = asyncHandler(async (req, _res, next) => {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const token = headerToken || req.cookies?.accessToken;
  if (!token) throw new AppError('Authentication required', StatusCodes.UNAUTHORIZED);

  const payload = jwt.verify(token, env.jwt.accessSecret, {
    algorithms: ['HS256'],
    issuer: env.jwt.issuer,
    audience: env.jwt.audience,
  });
  if (payload.type && payload.type !== 'access') {
    throw new AppError('Invalid authentication token', StatusCodes.UNAUTHORIZED);
  }

  const user = await prisma.user.findFirst({
    where: { id: payload.sub, deletedAt: null, status: 'ACTIVE' },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      employee: { include: { department: true } },
    },
  });
  if (!user) throw new AppError('User is inactive or no longer exists', StatusCodes.UNAUTHORIZED);
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError('Account is temporarily locked', StatusCodes.LOCKED);
  }

  user.roleName = normalizeRole(user.role?.name);
  await ensureUserEmployee(user);
  req.user = user;
  next();
});

module.exports = authenticate;
module.exports.normalizeRole = normalizeRole;
