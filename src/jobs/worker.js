require('../config/env');
const { Worker } = require('bullmq');
const transporter = require('../config/mail');
const prisma = require('../config/db');
const logger = require('../utils/logger');
const { connection, getQueue } = require('./queues');
const { emitToUser, emitToRole } = require('../sockets/notification.socket');

const emailWorker = new Worker(
  'email',
  async (job) => {
    await transporter.sendMail(job.data);
  },
  { connection }
);

const notificationWorker = new Worker(
  'notification',
  async (job) => {
    const notification = await prisma.notification.create({ data: job.data });
    emitToUser(notification.userId, 'notification:new', {
      id: notification.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      metadata: notification.metadata || {},
      read: false,
      createdAt: notification.createdAt,
    });
  },
  { connection }
);

const payrollWorker = new Worker(
  'payroll',
  async (job) => {
    const { recordId } = job.data;
    if (!recordId) return;
    await prisma.payrollRecord.update({
      where: { id: recordId },
      data: { status: 'Verified', verifiedAt: new Date() },
    });
  },
  { connection }
);

const maintenanceWorker = new Worker(
  'maintenance',
  async (job) => {
    if (job.name === 'daily-sla-check') {
      const overdue = await prisma.helpdeskTicket.findMany({
        where: {
          deletedAt: null,
          status: { in: ['Open', 'In Progress'] },
          slaDueAt: { lt: new Date() },
        },
      });
      if (overdue.length > 0) {
        emitToRole('hr', 'helpdesk:sla-breach', { count: overdue.length });
      }
    } else if (job.name === 'payroll-cutoff-reminder') {
      emitToRole('hr', 'payroll:cutoff-reminder', { date: new Date().toISOString() });
    }
  },
  { connection }
);

const registerRecurringJobs = async () => {
  const queue = getQueue('maintenance');
  await queue.add('daily-sla-check', {}, { repeat: { pattern: '0 * * * *' }, jobId: 'daily-sla-check' });
  await queue.add('payroll-cutoff-reminder', {}, { repeat: { pattern: '0 9 25 * *' }, jobId: 'payroll-cutoff-reminder' });
};

registerRecurringJobs().catch((err) => logger.warn(`Recurring job registration skipped: ${err.message}`));

[emailWorker, notificationWorker, payrollWorker, maintenanceWorker].forEach((worker) => {
  worker.on('completed', (job) => logger.info(`${worker.name} job completed: ${job.id}`));
  worker.on('failed', (job, error) => logger.error(`${worker.name} job failed: ${job?.id}`, error));
});

const shutdown = async () => {
  await Promise.all([
    emailWorker.close(),
    notificationWorker.close(),
    payrollWorker.close(),
    maintenanceWorker.close(),
  ]);
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
