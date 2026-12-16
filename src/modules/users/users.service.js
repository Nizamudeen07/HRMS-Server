const bcrypt = require('bcrypt');
const { StatusCodes } = require('http-status-codes');
const BaseService = require('../../services/baseService');
const repository = require('./users.repository');
const prisma = require('../../config/db');
const env = require('../../config/env');
const AppError = require('../../utils/AppError');
const { ensureUserEmployee } = require('../../utils/employeeLookup');
const { formatAuthUser } = require('../auth/auth.service');

const sanitize = (user) => {
  if (!user) return null;
  return {
    ...formatAuthUser(user),
    status: user.status,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
};

class UsersService extends BaseService {
  constructor() {
    super(repository, 'User');
  }

  async list(payload) {
    const result = await super.list(payload);
    return {
      ...result,
      items: result.items.map(sanitize),
    };
  }

  async get(id) {
    const user = await super.get(id);
    return sanitize(user);
  }

  async create(data) {
    const { password, role, roleId, name, ...rest } = data;
    let resolvedRoleId = roleId;
    if (!resolvedRoleId && role) {
      const roleRec = await prisma.role.findFirst({ where: { name: role } });
      if (!roleRec) throw new AppError(`Role '${role}' not found`, StatusCodes.BAD_REQUEST);
      resolvedRoleId = roleRec.id;
    }

    const created = await repository.create({
      ...rest,
      name: name || rest.email.split('@')[0],
      roleId: resolvedRoleId,
      passwordHash: await bcrypt.hash(password, env.bcryptRounds),
    });
    await ensureUserEmployee(created);
    return sanitize(created);
  }

  async update(id, data) {
    const { password, role, ...rest } = data;
    const payload = { ...rest };
    if (role) {
      const roleRec = await prisma.role.findFirst({ where: { name: role } });
      if (!roleRec) throw new AppError(`Role '${role}' not found`, StatusCodes.BAD_REQUEST);
      payload.roleId = roleRec.id;
    }
    if (password) payload.passwordHash = await bcrypt.hash(password, env.bcryptRounds);
    const updated = await super.update(id, payload);
    if (updated?.employee?.id && !updated.employee.deletedAt && (rest.name || rest.email || rest.department)) {
      await prisma.employee
        .update({
          where: { id: updated.employee.id },
          data: {
            ...(rest.name ? { name: rest.name } : {}),
            ...(rest.email ? { email: rest.email } : {}),
            ...(rest.department ? { departmentName: rest.department } : {}),
          },
        })
        .catch(() => null);
    }
    return sanitize(updated);
  }
}

module.exports = new UsersService();
