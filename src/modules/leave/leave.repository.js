const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.leaveRequest, {
  defaultInclude: { employee: { include: { department: true } } },
});
