const { getIO } = require('../config/socket');

const emitToUser = (userId, event, payload) => {
  const io = getIO();
  if (io && userId) io.to(`user:${userId}`).emit(event, payload);
};

const emitToRole = (role, event, payload) => {
  const io = getIO();
  if (io && role) io.to(`role:${role}`).emit(event, payload);
};

const emitToOrganization = (organizationId, event, payload) => {
  const io = getIO();
  if (io && organizationId) io.to(`org:${organizationId}`).emit(event, payload);
};

module.exports = { emitToUser, emitToRole, emitToOrganization };
