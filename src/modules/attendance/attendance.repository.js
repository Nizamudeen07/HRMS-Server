const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.attendance, {
  defaultInclude: { employee: { include: { department: true } } },
});
