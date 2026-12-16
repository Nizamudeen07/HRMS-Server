const { createClient } = require('redis');
const env = require('./env');
const logger = require('../utils/logger');

const redisClient = createClient({
  url: env.redisUrl,
  socket: {
    connectTimeout: 5000,
    reconnectStrategy: (retries) => {
      if (retries > 5) return new Error('Redis reconnect limit reached');
      return Math.min(retries * 500, 3000);
    },
  },
});

redisClient.on('error', (error) => logger.warn(`Redis error: ${error.message}`));
redisClient.on('connect', () => logger.info('Redis connected'));

const connectRedis = async () => {
  if (env.nodeEnv === 'production' && !env.redisConfigured) {
    logger.info('REDIS_URL not configured; running without Redis');
    return null;
  }
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
  return redisClient;
};

module.exports = { redisClient, connectRedis };
