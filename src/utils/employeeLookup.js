const { StatusCodes } = require('http-status-codes');
const prisma = require('../config/db');
const AppError = require('./AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_IDENTIFIERS = new Set(['unassigned', 'null', 'undefined']);
const SELF_IDENTIFIERS = new Set(['self', 'me', 'current']);
const EMPLOYEE_INCLUDE = { department: true, manager: true, user: { include: { role: true } } };

const isUuid = (val) => typeof val === 'string' && UUID_REGEX.test(val.trim());

const normalizeIdentifier = (val) => {
  if (val === null || val === undefined) return null;
  const trimmed = String(val).trim();
  if (!trimmed || EMPTY_IDENTIFIERS.has(trimmed.toLowerCase())) return null;
  return trimmed;
};

const normalizeRoleName = (user) => {
  const raw = (user?.roleName || user?.role?.name || '').trim().toLowerCase();
  if (raw === 'super admin' || raw === 'superadmin') return 'admin';
  if (raw === 'hr/admin' || raw === 'hr admin') return 'hr';
  return raw || 'employee';
};

const splitName = ({ name, firstName, lastName }) => {
  if (firstName || lastName) {
    const fn = (firstName || '').trim();
    const ln = (lastName || '').trim();
    return {
      firstName: fn || ln,
      lastName: ln,
      fullName: `${fn} ${ln}`.trim(),
    };
  }
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || 'Employee',
    lastName: parts.slice(1).join(' '),
    fullName: (name || '').trim() || 'Employee',
  };
};

const generateNextEmployeeCode = async () => {
  const prefix = (process.env.EMPLOYEE_CODE_PREFIX || 'SWZ').trim().toUpperCase() || 'SWZ';
  const count = await prisma.employee.count();
  let seq = count + 1;
  while (true) {
    const code = `${prefix}-${String(seq).padStart(4, '0')}`;
    const exists = await prisma.employee.findUnique({ where: { employeeCode: code } });
    if (!exists) return code;
    seq += 1;
  }
};

const ensureDepartment = async (departmentName) => {
  const name = (departmentName || 'General').trim();
  const existing = await prisma.department.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, deletedAt: null },
  });
  if (existing) return existing;

  const baseCode = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'DEPT';
  const code = `${baseCode}-${Math.floor(100 + Math.random() * 900)}`;
  return prisma.department.create({
    data: { name, code },
  });
};

/**
 * Resolves an Employee record by UUID (Employee.id or linked User.id),
 * employeeCode (e.g. SWZ-0001), email, or full name.
 */
const findEmployeeByIdentifier = async (identifier) => {
  const trimmed = normalizeIdentifier(identifier);
  if (!trimmed) return null;

  if (isUuid(trimmed)) {
    const byId = await prisma.employee.findFirst({
      where: { id: trimmed, deletedAt: null },
      include: EMPLOYEE_INCLUDE,
    });
    if (byId) return byId;

    return prisma.employee.findFirst({
      where: { userId: trimmed, deletedAt: null },
      include: EMPLOYEE_INCLUDE,
    });
  }

  return prisma.employee.findFirst({
    where: {
      deletedAt: null,
      OR: [
        { employeeCode: { equals: trimmed, mode: 'insensitive' } },
        { email: { equals: trimmed, mode: 'insensitive' } },
        { name: { equals: trimmed, mode: 'insensitive' } },
      ],
    },
    include: EMPLOYEE_INCLUDE,
  });
};

/**
 * Finds the active Employee record linked to an authenticated User (by employee.id, userId, or email).
 */
const findEmployeeForUser = async (user) => {
  if (!user) return null;

  if (user.employee?.id && !user.employee.deletedAt) {
    const byLinkedId = await prisma.employee.findFirst({
      where: { id: user.employee.id, deletedAt: null },
      include: EMPLOYEE_INCLUDE,
    });
    if (byLinkedId) return byLinkedId;
  }

  if (user.id) {
    const byUserId = await prisma.employee.findFirst({
      where: { userId: user.id, deletedAt: null },
      include: EMPLOYEE_INCLUDE,
    });
    if (byUserId) return byUserId;
  }

  if (user.email) {
    const byEmail = await prisma.employee.findFirst({
      where: {
        deletedAt: null,
        OR: [{ email: { equals: user.email, mode: 'insensitive' } }],
      },
      include: EMPLOYEE_INCLUDE,
    });
    if (byEmail) {
      if (!byEmail.userId && user.id && typeof prisma.employee.update === 'function') {
        await prisma.employee
          .update({ where: { id: byEmail.id }, data: { userId: user.id } })
          .catch(() => null);
      }
      return byEmail;
    }
  }

  return null;
};

/**
 * Ensures an employee-role user has an active Employee profile, creating one if none exists.
 */
const provisionEmployeeForUser = async (user) => {
  const existing = await findEmployeeForUser(user);
  if (existing) return existing;

  const roleName = normalizeRoleName(user);
  if (!user?.id || !user?.email || !['employee', 'hr', 'manager'].includes(roleName)) {
    return null;
  }

  const softDeleted = await prisma.employee.findFirst({
    where: {
      deletedAt: { not: null },
      OR: [
        { userId: user.id },
        { email: { equals: user.email, mode: 'insensitive' } },
      ],
    },
  });
  if (softDeleted) return null;

  const { firstName, lastName, fullName } = splitName({
    name: user.name || user.email.split('@')[0],
  });
  const defaultTitle = roleName === 'hr' ? 'HR' : roleName === 'manager' ? 'Manager' : 'Employee';

  try {
    const dept = await ensureDepartment(user.department || 'General');
    const employeeCode = await generateNextEmployeeCode();
    const created = await prisma.employee.create({
      data: {
        userId: user.id,
        employeeCode,
        name: fullName,
        firstName,
        lastName,
        email: user.email.trim().toLowerCase(),
        role: defaultTitle,
        designation: defaultTitle,
        departmentId: dept.id,
        departmentName: dept.name,
        location: 'Remote',
        employmentType: 'Full-Time',
        status: 'Active',
        joiningDate: new Date(),
        salary: 0,
      },
      include: EMPLOYEE_INCLUDE,
    });

    await prisma.leaveBalance
      .upsert({
        where: { employeeId_year: { employeeId: created.id, year: new Date().getFullYear() } },
        update: {},
        create: { employeeId: created.id, year: new Date().getFullYear() },
      })
      .catch(() => null);

    return created;
  } catch (err) {
    if (err?.code === 'P2002') {
      return findEmployeeForUser(user);
    }
    throw err;
  }
};

/**
 * Attaches an active Employee profile onto a loaded User object if missing or unlinked.
 */
const ensureUserEmployee = async (user) => {
  if (!user || (user.employee && !user.employee.deletedAt)) {
    return user;
  }

  const resolved = (await findEmployeeForUser(user)) || (await provisionEmployeeForUser(user));
  if (resolved) {
    user.employee = resolved;
  }
  return user;
};

const isSelfIdentifier = (trimmed, user, selfEmployee) => {
  const lower = trimmed.toLowerCase();
  if (SELF_IDENTIFIERS.has(lower)) return true;
  if (user?.id && trimmed === user.id) return true;
  if (user?.email && lower === user.email.trim().toLowerCase()) return true;
  if (user?.name && lower === user.name.trim().toLowerCase()) return true;

  const emailPrefix = user?.email ? user.email.split('@')[0].trim().toLowerCase() : null;
  if (!user?.name && emailPrefix && lower === emailPrefix) return true;

  if (selfEmployee) {
    if (trimmed === selfEmployee.id) return true;
    if (selfEmployee.employeeCode && lower === selfEmployee.employeeCode.trim().toLowerCase()) return true;
    if (selfEmployee.email && lower === selfEmployee.email.trim().toLowerCase()) return true;
    if (selfEmployee.name && lower === selfEmployee.name.trim().toLowerCase()) return true;
  }

  return false;
};

/**
 * Resolves the target employee for self-service or manager/admin operations.
 * Employees can only act on their own employee record.
 */
const resolveTargetEmployee = async ({ employeeId, employee, user, allowCrossEmployee = false }) => {
  const identifier = normalizeIdentifier(employeeId) || normalizeIdentifier(employee);
  const roleName = normalizeRoleName(user);

  const resolveSelf = async () => {
    const emp = (await findEmployeeForUser(user)) || (await provisionEmployeeForUser(user));
    if (!emp) {
      throw new AppError('No employee profile is linked to this user', StatusCodes.BAD_REQUEST);
    }
    return emp;
  };

  if (!identifier) {
    return resolveSelf();
  }

  if (!allowCrossEmployee && roleName === 'employee') {
    const self = await resolveSelf();
    if (isSelfIdentifier(identifier, user, self)) {
      return self;
    }

    const target = await findEmployeeByIdentifier(identifier);
    if (!target) {
      const emailPrefix = user?.email ? user.email.split('@')[0].trim().toLowerCase() : null;
      if (emailPrefix && identifier.toLowerCase() === emailPrefix) {
        return self;
      }
      throw new AppError('Employee not found', StatusCodes.NOT_FOUND);
    }

    if (self.id !== target.id) {
      throw new AppError('Employees can only access or modify their own records', StatusCodes.FORBIDDEN);
    }
    return target;
  }

  const target = await findEmployeeByIdentifier(identifier);
  if (target) {
    return target;
  }

  if (isSelfIdentifier(identifier, user, null)) {
    return resolveSelf();
  }

  throw new AppError('Employee not found', StatusCodes.NOT_FOUND);
};

module.exports = {
  isUuid,
  splitName,
  generateNextEmployeeCode,
  ensureDepartment,
  findEmployeeByIdentifier,
  findEmployeeForUser,
  provisionEmployeeForUser,
  ensureUserEmployee,
  resolveTargetEmployee,
};
