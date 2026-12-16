const { Server } = require('socket.io');
const env = require('./env');
const logger = require('../utils/logger');
const { normalizeRole } = require('../middleware/authMiddleware');
const { verifyAccessToken } = require('../utils/tokens');

let io;

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins.includes('*') ? true : env.corsOrigins,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const payload = verifyAccessToken(token);
      socket.user = { ...payload, role: normalizeRole(payload.role) };
      return next();
    } catch (_error) {
      return next(new Error('Invalid socket token'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.user?.sub) {
      socket.join(`user:${socket.user.sub}`);
      socket.join(`role:${socket.user.role}`);
    }

    socket.on('disconnect', () => logger.info(`Socket disconnected ${socket.id}`));
  });

  return io;
};

const getIO = () => io;

module.exports = { initSocket, getIO };
