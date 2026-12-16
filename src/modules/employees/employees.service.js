const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const env = require('../../config/env');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { addEmailJob } = require('../../jobs/queues');
const { formatEmployee, parseDateOrThrow } = require('../../utils/formatters');
const {
  splitName,
  generateNextEmployeeCode,
  ensureDepartment,
  findEmployeeByIdentifier,
} = require('../../utils/employeeLookup');
const { normalizeRole } = require('../../middleware/authMiddleware');

const generateTemporaryPassword = () => `Emp!${crypto.randomBytes(6).toString('base64url')}9aA`;
const EMPLOYEE_INCLUDE = { department: true, manager: true, user: { include: { role: true } } };

const assertAdminOnlyPrivilegedRole = (roleName, actor, actionLabel = 'manage') => {
  if (!roleName) return;
  const normalized = normalizeRole(roleName);
  if ((normalized === 'admin' || normalized === 'hr') && actor?.roleName !== 'admin') {
    throw new AppError(
      `Only administrators can ${actionLabel} ${normalized === 'admin' ? 'admin' : 'HR'} accounts`,
      StatusCodes.FORBIDDEN
    );
  }
};

const list = async ({ status, department, search }) => {
  const where = {
    deletedAt: null,
    ...(status ? { status } : {}),
    ...(department && department !== 'All'
      ? {
          OR: [
            { departmentName: { equals: department, mode: 'insensitive' } },
            { department: { name: { equals: department, mode: 'insensitive' } } },
          ],
        }
      : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { employeeCode: { contains: search, mode: 'insensitive' } },
            { role: { contains: search, mode: 'insensitive' } },
            { departmentName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const rows = await prisma.employee.findMany({
    where,
    include: EMPLOYEE_INCLUDE,
    orderBy: [{ employeeCode: 'asc' }],
  });

  return rows.map(formatEmployee);
};

const getById = async (id) => {
  const emp = await findEmployeeByIdentifier(id);
  if (!emp) throw new AppError('Employee not found', StatusCodes.NOT_FOUND);
  return formatEmployee(emp);
};

const create = async (payload, actor) => {
  const existingEmail = await prisma.employee.findFirst({
    where: {
      deletedAt: null,
      OR: [{ email: { equals: payload.email, mode: 'insensitive' } }],
    },
  });
  if (existingEmail) {
    throw new AppError('An employee with this email already exists', StatusCodes.CONFLICT);
  }

  if (payload.rbacRole) {
    assertAdminOnlyPrivilegedRole(payload.rbacRole, actor, 'create');
  }

  const { firstName, lastName, fullName } = splitName(payload);
  const dept = await ensureDepartment(payload.department);
  const managerRecord = payload.managerId
    ? await findEmployeeByIdentifier(payload.managerId)
    : payload.manager
    ? await findEmployeeByIdentifier(payload.manager)
    : null;

  const employeeCode = payload.employeeCode || (await generateNextEmployeeCode());
  if (payload.employeeCode) {
    const existingCode = await prisma.employee.findUnique({ where: { employeeCode } });
    if (existingCode) {
      throw new AppError('An employee with this employee ID already exists', StatusCodes.CONFLICT);
    }
  }
  const joiningDate = payload.joining || payload.joiningDate ? parseDateOrThrow(payload.joining || payload.joiningDate, 'joiningDate') : new Date();
  const jobRole = payload.role || payload.designation || 'Employee';

  const archivedEmployee = await prisma.employee.findFirst({
    where: {
      deletedAt: { not: null },
      OR: [{ email: { equals: payload.email, mode: 'insensitive' } }],
    },
  });
  if (archivedEmployee?.deletedAt) {
    await prisma.employee.update({
      where: { id: archivedEmployee.id },
      data: {
        email: `archived.${Date.now()}.${archivedEmployee.email}`,
        userId: null,
      },
    });
  }

  let linkedUser = await prisma.user.findUnique({ where: { email: payload.email }, include: { role: true } });
  if (!linkedUser) {
    const byInsensitiveEmail = await prisma.user.findFirst({
      where: { email: { equals: payload.email, mode: 'insensitive' } },
      include: { role: true },
    });
    if (byInsensitiveEmail?.email?.toLowerCase() === payload.email.toLowerCase()) {
      linkedUser = byInsensitiveEmail;
    }
  }
  let temporaryPassword = null;
  if (!linkedUser) {
    const roleRecord = await prisma.role.findFirst({
      where: { name: payload.rbacRole || 'employee' },
    });
    if (roleRecord) {
      const hasExplicitPassword = Boolean(payload.password);
      const rawPassword = payload.password || generateTemporaryPassword();
      if (!hasExplicitPassword) temporaryPassword = rawPassword;

      const passwordHash = await bcrypt.hash(rawPassword, env.bcryptRounds);
      linkedUser = await prisma.user.create({
        data: {
          name: fullName,
          email: payload.email,
          passwordHash,
          department: dept.name,
          roleId: roleRecord.id,
          status: 'ACTIVE',
        },
      });
    }
  } else {
    assertAdminOnlyPrivilegedRole(linkedUser.role?.name, actor, 'link or modify');
    const existingForUser = await prisma.employee.findFirst({
      where: { userId: linkedUser.id },
    });
    if (existingForUser) {
      if (existingForUser.deletedAt) {
        await prisma.employee.update({
          where: { id: existingForUser.id },
          data: {
            email: `archived.${Date.now()}.${existingForUser.email}`,
            userId: null,
          },
        });
      } else {
        throw new AppError(
          `A user account with this email is already linked to employee ${existingForUser.employeeCode || existingForUser.email}`,
          StatusCodes.CONFLICT
        );
      }
    }

    const userUpdateData = {
      name: fullName,
      department: dept.name,
      ...(linkedUser.deletedAt || linkedUser.status !== 'ACTIVE'
        ? { deletedAt: null, status: 'ACTIVE', failedLoginAttempts: 0, lockedUntil: null }
        : {}),
    };
    if (payload.rbacRole) {
      const roleRecord = await prisma.role.findFirst({ where: { name: payload.rbacRole } });
      if (roleRecord) {
        userUpdateData.roleId = roleRecord.id;
      }
    }
    await prisma.user.update({ where: { id: linkedUser.id }, data: userUpdateData });

    if (payload.password) {
      await applyUserPassword(linkedUser.id, payload.password, actor);
    } else if (linkedUser.deletedAt || linkedUser.status !== 'ACTIVE') {
      const rawPassword = generateTemporaryPassword();
      temporaryPassword = rawPassword;
      await applyUserPassword(linkedUser.id, rawPassword, actor);
    }
  }

  const created = await prisma.employee.create({
    data: {
      userId: linkedUser?.id || null,
      employeeCode,
      name: fullName,
      firstName,
      lastName,
      email: payload.email,
      phone: payload.phone || null,
      role: jobRole,
      designation: jobRole,
      departmentId: dept.id,
      departmentName: dept.name,
      location: payload.location || 'Remote',
      employmentType: payload.employmentType || 'Full-Time',
      managerId: managerRecord?.id || null,
      managerName: managerRecord?.name || (typeof payload.manager === 'string' ? payload.manager : null),
      status: payload.status || 'Active',
      joiningDate,
      salary: payload.salary || 0,
    },
    include: EMPLOYEE_INCLUDE,
  });

  await prisma.leaveBalance.upsert({
    where: { employeeId_year: { employeeId: created.id, year: new Date().getFullYear() } },
    update: {},
    create: { employeeId: created.id, year: new Date().getFullYear() },
  });

  if (temporaryPassword) {
    await addEmailJob('employee-welcome', {
      to: payload.email,
      from: env.mail.from,
      subject: 'Your Solwyz HRMS account credentials',
      text: `Welcome ${fullName}. Your account is active. Email: ${payload.email}`,
    });
  }

  await audit({
    actorId: actor?.id,
    action: 'employee.create',
    entity: 'Employee',
    entityId: created.id,
    metadata: { employeeCode: created.employeeCode, email: created.email },
  });

  const formatted = formatEmployee(created);
  return temporaryPassword ? { ...formatted, temporaryPassword } : formatted;
};

const applyUserPassword = async (userId, rawPassword, actor) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true },
  });
  if (!user) throw new AppError('Linked user account not found', StatusCodes.NOT_FOUND);

  assertAdminOnlyPrivilegedRole(user.role?.name, actor, 'change the password for');

  const passwordHash = await bcrypt.hash(rawPassword, env.bcryptRounds);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
};

const update = async (id, payload, actor) => {
  const existing = await findEmployeeByIdentifier(id);
  if (!existing) throw new AppError('Employee not found', StatusCodes.NOT_FOUND);

  const data = {};
  if (payload.name || payload.firstName || payload.lastName) {
    const names = splitName({
      name: payload.name || existing.name,
      firstName: payload.firstName,
      lastName: payload.lastName,
    });
    data.name = names.fullName;
    data.firstName = names.firstName;
    data.lastName = names.lastName;
  }
  if (payload.employeeCode && payload.employeeCode !== existing.employeeCode) {
    const codeInUse = await prisma.employee.findUnique({ where: { employeeCode: payload.employeeCode } });
    if (codeInUse && codeInUse.id !== existing.id) {
      throw new AppError('An employee with this employee ID already exists', StatusCodes.CONFLICT);
    }
    data.employeeCode = payload.employeeCode;
  }
  if (payload.email) data.email = payload.email;
  if (payload.phone !== undefined) data.phone = payload.phone;
  if (payload.role || payload.designation) {
    data.role = payload.role || payload.designation;
    data.designation = data.role;
  }
  if (payload.department) {
    const dept = await ensureDepartment(payload.department);
    data.departmentId = dept.id;
    data.departmentName = dept.name;
  }
  if (payload.location !== undefined) data.location = payload.location;
  if (payload.employmentType) data.employmentType = payload.employmentType;
  if (payload.status) data.status = payload.status;
  if (payload.salary !== undefined) data.salary = payload.salary;
  if (payload.joining || payload.joiningDate) {
    data.joiningDate = parseDateOrThrow(payload.joining || payload.joiningDate, 'joiningDate');
  }
  if (payload.managerId !== undefined || payload.manager !== undefined) {
    const mgr = payload.managerId
      ? await findEmployeeByIdentifier(payload.managerId)
      : payload.manager
      ? await findEmployeeByIdentifier(payload.manager)
      : null;
    data.managerId = mgr?.id || null;
    data.managerName = mgr?.name || (typeof payload.manager === 'string' ? payload.manager : null);
  }

  if (payload.rbacRole) {
    assertAdminOnlyPrivilegedRole(payload.rbacRole, actor, 'assign');
  }
  if ((payload.rbacRole || payload.password) && existing.user?.role?.name) {
    assertAdminOnlyPrivilegedRole(existing.user.role.name, actor, 'update');
  }

  let targetUserId = existing.userId;
  if (payload.password) {
    if (targetUserId) {
      await applyUserPassword(targetUserId, payload.password, actor);
    } else {
      await setPassword(existing.id, { password: payload.password }, actor);
      const linked = await prisma.user.findUnique({ where: { email: existing.email } });
      targetUserId = linked?.id || null;
    }
  } else if (!targetUserId && existing.email) {
    const linked = await prisma.user.findUnique({ where: { email: existing.email } });
    if (linked) {
      targetUserId = linked.id;
      data.userId = linked.id;
    }
  }

  const userUpdates = {
    ...(data.name ? { name: data.name } : {}),
    ...(data.email ? { email: data.email } : {}),
    ...(data.departmentName ? { department: data.departmentName } : {}),
  };
  if (payload.rbacRole) {
    const roleRecord = await prisma.role.findFirst({ where: { name: payload.rbacRole } });
    if (!roleRecord) throw new AppError(`Role '${payload.rbacRole}' not found`, StatusCodes.BAD_REQUEST);
    userUpdates.roleId = roleRecord.id;
  }

  if (targetUserId && Object.keys(userUpdates).length > 0) {
    await prisma.user.update({
      where: { id: targetUserId },
      data: userUpdates,
    });
  }

  const updated = await prisma.employee.update({
    where: { id: existing.id },
    data,
    include: EMPLOYEE_INCLUDE,
  });

  await audit({
    actorId: actor?.id,
    action: 'employee.update',
    entity: 'Employee',
    entityId: updated.id,
  });

  return formatEmployee(updated);
};

const setPassword = async (id, payload = {}, actor) => {
  const existing = await findEmployeeByIdentifier(id);
  if (!existing) throw new AppError('Employee not found', StatusCodes.NOT_FOUND);

  let userId = existing.userId;
  let temporaryPassword = null;
  const rawPassword = payload?.password || generateTemporaryPassword();
  if (!payload?.password) temporaryPassword = rawPassword;

  if (!userId) {
    const existingUser = await prisma.user.findUnique({ where: { email: existing.email } });
    if (existingUser) {
      userId = existingUser.id;
      await prisma.employee.update({ where: { id: existing.id }, data: { userId } });
      await applyUserPassword(userId, rawPassword, actor);
    } else {
      const roleRecord = await prisma.role.findFirst({ where: { name: 'employee' } });
      if (!roleRecord) throw new AppError('Employee role not configured', StatusCodes.INTERNAL_SERVER_ERROR);
      const passwordHash = await bcrypt.hash(rawPassword, env.bcryptRounds);
      const createdUser = await prisma.user.create({
        data: {
          name: existing.name,
          email: existing.email,
          passwordHash,
          department: existing.departmentName || 'General',
          roleId: roleRecord.id,
          status: 'ACTIVE',
        },
      });
      userId = createdUser.id;
      await prisma.employee.update({ where: { id: existing.id }, data: { userId } });
    }
  } else {
    await applyUserPassword(userId, rawPassword, actor);
  }

  await audit({
    actorId: actor?.id,
    action: 'employee.set_password',
    entity: 'Employee',
    entityId: existing.id,
  });

  return {
    message: 'Employee password updated and account activated',
    email: existing.email,
    ...(temporaryPassword ? { temporaryPassword } : {}),
  };
};

const remove = async (id, actor) => {
  const existing = await findEmployeeByIdentifier(id);
  if (!existing) throw new AppError('Employee not found', StatusCodes.NOT_FOUND);

  assertAdminOnlyPrivilegedRole(existing.user?.role?.name, actor, 'remove');

  const now = new Date();
  const ops = [
    prisma.employee.update({
      where: { id: existing.id },
      data: { status: 'Inactive', deletedAt: now, exitDate: now },
    }),
  ];
  if (existing.userId) {
    ops.push(
      prisma.user.update({
        where: { id: existing.userId },
        data: { status: 'SUSPENDED', deletedAt: now },
      }),
      prisma.refreshSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now },
      })
    );
  }
  await prisma.$transaction(ops);

  await audit({
    actorId: actor?.id,
    action: 'employee.delete',
    entity: 'Employee',
    entityId: existing.id,
  });
};

const attachDocument = async (employeeId, file, type = 'general') => {
  const existing = await findEmployeeByIdentifier(employeeId);
  if (!existing) throw new AppError('Employee not found', StatusCodes.NOT_FOUND);
  if (!file) throw new AppError('File is required', StatusCodes.BAD_REQUEST);

  return prisma.employeeDocument.create({
    data: {
      employeeId: existing.id,
      type,
      fileName: file.originalname,
      filePath: file.path,
      mimeType: file.mimetype,
      size: file.size,
    },
  });
};

const getOrgChart = async () => {
  const employees = await prisma.employee.findMany({
    where: { deletedAt: null },
    include: { department: true, manager: true, user: true },
    orderBy: [{ employeeCode: 'asc' }],
  });

  const nodesById = new Map();
  const formatted = employees.map((emp) => {
    const item = {
      ...formatEmployee(emp),
      children: [],
    };
    nodesById.set(emp.id, item);
    return item;
  });

  const tree = [];
  for (const node of formatted) {
    if (node.managerId && nodesById.has(node.managerId) && node.managerId !== node.id) {
      nodesById.get(node.managerId).children.push(node);
    } else {
      tree.push(node);
    }
  }

  const departmentMap = new Map();
  for (const node of formatted) {
    const dept = node.department || 'General';
    if (!departmentMap.has(dept)) {
      departmentMap.set(dept, { department: dept, count: 0, members: [] });
    }
    const entry = departmentMap.get(dept);
    entry.count += 1;
    entry.members.push({
      id: node.id,
      employeeCode: node.employeeCode,
      name: node.name,
      role: node.role,
      manager: node.manager,
      status: node.status,
      avatar: node.avatar,
    });
  }

  return {
    tree,
    departments: Array.from(departmentMap.values()),
    totalEmployees: formatted.length,
  };
};

module.exports = { list, getById, create, update, setPassword, remove, attachDocument, getOrgChart };
