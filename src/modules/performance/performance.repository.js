const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.performanceReview, {
  searchFields: ['cycle', 'feedback'],
  defaultInclude: { employee: true, reviewer: true },
});
