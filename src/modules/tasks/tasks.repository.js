const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.task, {
  searchFields: ['title', 'description'],
  defaultInclude: { assignee: { select: { id: true, email: true } }, creator: { select: { id: true, email: true } } },
});
