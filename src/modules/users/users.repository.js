const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.user, {
  searchFields: ['email'],
  defaultInclude: { role: { include: { permissions: { include: { permission: true } } } }, employee: true },
});
