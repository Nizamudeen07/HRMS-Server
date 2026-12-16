const { StatusCodes } = require('http-status-codes');
const AppError = require('../utils/AppError');
const { normalizeRole } = require('./authMiddleware');

const requireRoles = (...roles) => {
  const allowed = roles.map((r) => normalizeRole(r));
  return (req, _res, next) => {
    const userRole = normalizeRole(req.user?.roleName || req.user?.role?.name);
    if (!req.user || !allowed.includes(userRole)) {
      throw new AppError('You do not have permission to perform this action', StatusCodes.FORBIDDEN);
    }
    next();
  };
};

const authorizePermissions = (...permissions) => (req, _res, next) => {
  const userRole = normalizeRole(req.user?.roleName || req.user?.role?.name);
  if (userRole === 'admin') return next();
  const granted = req.user?.role?.permissions?.map((item) => item.permission.key) || [];
  const allowed = permissions.every((permission) => granted.includes(permission));
  if (!allowed) {
    throw new AppError('Insufficient permissions', StatusCodes.FORBIDDEN);
  }
  next();
};

module.exports = { requireRoles, authorizeRoles: requireRoles, authorizePermissions };
