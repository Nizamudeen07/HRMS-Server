const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.payroll, {
  defaultInclude: { employee: true },
});
