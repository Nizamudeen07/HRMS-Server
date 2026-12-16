const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.employee, {
  searchFields: ['employeeCode', 'firstName', 'lastName', 'designation'],
  defaultInclude: { user: { select: { id: true, email: true, status: true } }, department: true, manager: true },
});
