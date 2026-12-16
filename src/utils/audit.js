const prisma = require('../config/db');
const logger = require('./logger');

const audit = async ({ actorId, action, entity, entityId, metadata, ipAddress, userAgent }) => {
  try {
    await prisma.auditLog.create({
      data: { actorId, action, entity, entityId, metadata, ipAddress, userAgent },
    });
  } catch (error) {
    logger.error('Audit log write failed', error);
  }
};

module.exports = audit;
