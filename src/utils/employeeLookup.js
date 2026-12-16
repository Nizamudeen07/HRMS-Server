const { StatusCodes } = require('http-status-codes');
const prisma = require('../config/db');
const AppError = require('./AppError');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUuid = (val) => typeof val === 'string' && UUID_REGEX.test(val.trim());

/**
 * Resolves an Employee record by UUID, employeeCode (EMP-XXXX), email, or full name.
 */
const findEmployeeByIdentifier = async (identifier) => {
  if (!identifier) return null;
  const trimmed = String(identifier).trim();
  if (!trimmed || trimmed.toLowerCase() === 'unassigned') return null;

  if (isUuid(trimmed)) {
    return prisma.employee.findFirst({
      where: { id: trimmed, deletedAt: null },
      include: { department: true, manager: true, user: true },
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
    include: { department: true, manager: true, user: true },
  });
};

/**
 * Resolves the target employee for self-service or manager/admin operations.
 * Employees can only act on their own employee record.
 */
const resolveTargetEmployee = async ({ employeeId, employee, user, allowCrossEmployee = false }) => {
  const identifier = employeeId || employee;

  if (!identifier) {
    if (user?.employee?.id) {
      return prisma.employee.findFirst({
        where: { id: user.employee.id, deletedAt: null },
        include: { department: true, manager: true, user: true },
      });
    }
    throw new AppError('No employee profile is linked to this user', StatusCodes.BAD_REQUEST);
  }

  const target = await findEmployeeByIdentifier(identifier);
  if (!target) {
    throw new AppError('Employee not found', StatusCodes.NOT_FOUND);
  }

  if (!allowCrossEmployee && user?.roleName === 'employee' && user?.employee?.id !== target.id) {
    throw new AppError('Employees can only access or modify their own records', StatusCodes.FORBIDDEN);
  }

  return target;
};

module.exports = { isUuid, findEmployeeByIdentifier, resolveTargetEmployee };
