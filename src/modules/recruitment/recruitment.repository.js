const prisma = require('../../config/db');
const BaseRepository = require('../../services/baseRepository');

module.exports = new BaseRepository(prisma.candidate, {
  searchFields: ['firstName', 'lastName', 'email'],
  defaultInclude: { jobPosting: true, interviews: true },
});
