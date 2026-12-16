const http = require('http');
const app = require('./app');
const env = require('./config/env');
const prisma = require('./config/db');
const { connectRedis, redisClient } = require('./config/redis');
const { initSocket } = require('./config/socket');
const { closeQueues } = require('./jobs/queues');
const logger = require('./utils/logger');

const server = http.createServer(app);
initSocket(server);

const start = async () => {
  try {
    await prisma.$connect();
    try {
      await connectRedis();
    } catch (redisErr) {
      if (env.redisRequired) {
        throw redisErr;
      }
      logger.warn(`Redis unavailable; running with in-memory rate limits and inline job fallback: ${redisErr.message}`);
    }

    server.listen(env.port, () => {
      logger.info(`PeopleSphere HRMS API listening on port ${env.port} (${env.apiPrefix})`);
    });
  } catch (error) {
    logger.error('Server startup failed', error);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  logger.info(`${signal} received, shutting down gracefully`);
  server.close(async () => {
    await closeQueues().catch(() => null);
    if (redisClient.isOpen) await redisClient.quit().catch(() => null);
    await prisma.$disconnect().catch(() => null);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
