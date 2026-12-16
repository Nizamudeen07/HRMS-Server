const { Queue } = require('bullmq');
const env = require('../config/env');
const prisma = require('../config/db');
const transporter = require('../config/mail');
const { redisClient } = require('../config/redis');
const { emitToUser } = require('../sockets/notification.socket');
const logger = require('../utils/logger');

const connection = { url: env.redisUrl };
const queues = {};

const getQueue = (name) => {
  if (!queues[name]) {
    queues[name] = new Queue(name, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      },
    });
  }
  return queues[name];
};

const canUseRedisQueue = () => {
  if (env.nodeEnv === 'test') return false;
  if (env.nodeEnv === 'production' && !env.redisConfigured) return false;
  return redisClient.isOpen;
};

const safeEnqueue = async (queueName, jobName, data, options) => {
  if (env.nodeEnv === 'test') return null;
  if (!canUseRedisQueue()) return null;
  try {
    return await getQueue(queueName).add(jobName, data, options);
  } catch (error) {
    logger.warn(`Queue enqueue skipped (${queueName}/${jobName}): ${error.message}`);
    return null;
  }
};

const addEmailJob = async (name, data, options) => {
  if (env.nodeEnv === 'test') return null;
  const enqueued = await safeEnqueue('email', name, data, options);
  if (enqueued) return enqueued;

  if (env.mail.host && env.mail.host !== 'localhost') {
    try {
      await transporter.sendMail(data);
    } catch (error) {
      logger.warn(`Inline email send skipped (${name}): ${error.message}`);
    }
  }
  return null;
};

const addNotificationJob = async (name, data, options) => {
  if (env.nodeEnv === 'test') return null;
  const enqueued = await safeEnqueue('notification', name, data, options);
  if (enqueued) return enqueued;

  try {
    const notification = await prisma.notification.create({ data });
    emitToUser(notification.userId, 'notification:new', {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      metadata: notification.metadata || {},
      read: false,
      createdAt: notification.createdAt,
    });
  } catch (error) {
    logger.warn(`Inline notification skipped (${name}): ${error.message}`);
  }
  return null;
};

const addPayrollJob = (name, data, options) => safeEnqueue('payroll', name, data, options);

const closeQueues = async () => {
  await Promise.all(Object.values(queues).map((q) => q.close().catch(() => null)));
};

module.exports = { connection, getQueue, addEmailJob, addNotificationJob, addPayrollJob, closeQueues };
