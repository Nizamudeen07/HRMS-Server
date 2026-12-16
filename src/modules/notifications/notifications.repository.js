const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.notification, {
  searchFields: ['title', 'message', 'type'],
  defaultInclude: { user: { select: { id: true, email: true } } },
});
