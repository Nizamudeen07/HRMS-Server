const dayjs = require('dayjs');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { emitToUser, emitToRole } = require('../../sockets/notification.socket');

const formatTicket = (t) => ({
  id: t.id,
  ticketNumber: t.ticketNumber,
  employee: t.employeeName,
  department: t.department || 'General',
  category: t.category,
  subject: t.subject,
  description: t.description,
  priority: t.priority,
  status: t.status,
  resolution: t.resolution || null,
  slaDueAt: t.slaDueAt,
  resolvedAt: t.resolvedAt,
  createdAt: t.createdAt,
});

const formatAnnouncement = (a) => ({
  id: a.id,
  title: a.title,
  content: a.content,
  category: a.category,
  priority: a.priority,
  pinned: a.pinned,
  author: a.authorName,
  department: a.department || 'All',
  publishedAt: a.publishedAt,
});

const listTickets = async (user) => {
  const where = { deletedAt: null };
  if (user.roleName === 'employee') {
    where.userId = user.id;
  }

  const rows = await prisma.helpdeskTicket.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(formatTicket);
};

const generateNextTicketNumber = async () => {
  const count = await prisma.helpdeskTicket.count();
  let seq = 1001 + count;
  while (true) {
    const candidate = `TKT-${seq}`;
    const exists = await prisma.helpdeskTicket.findUnique({ where: { ticketNumber: candidate } });
    if (!exists) return candidate;
    seq += 1;
  }
};

const createTicket = async (payload, user) => {
  const ticketNumber = await generateNextTicketNumber();
  const slaHours = payload.priority === 'Urgent' ? 4 : payload.priority === 'High' ? 12 : 48;

  const created = await prisma.helpdeskTicket.create({
    data: {
      ticketNumber,
      userId: user.id,
      employeeName: user.name || user.employee?.name || user.email,
      department: user.employee?.departmentName || user.department || 'General',
      category: payload.category,
      subject: payload.subject,
      description: payload.description,
      priority: payload.priority,
      status: 'Open',
      slaDueAt: dayjs().add(slaHours, 'hour').toDate(),
    },
  });

  const formatted = formatTicket(created);
  emitToRole('hr', 'helpdesk:new', formatted);
  return formatted;
};

const updateTicket = async (id, payload, actor) => {
  const existing = await prisma.helpdeskTicket.findFirst({ where: { id, deletedAt: null } });
  if (!existing) throw new AppError('Helpdesk ticket not found', StatusCodes.NOT_FOUND);

  const isResolved = payload.status === 'Resolved' || payload.status === 'Closed';
  const updated = await prisma.helpdeskTicket.update({
    where: { id },
    data: {
      ...(payload.status ? { status: payload.status } : {}),
      ...(payload.resolution !== undefined ? { resolution: payload.resolution } : {}),
      ...(isResolved && !existing.resolvedAt ? { resolvedAt: new Date() } : {}),
    },
  });

  emitToUser(updated.userId, 'helpdesk:updated', formatTicket(updated));
  await audit({
    actorId: actor.id,
    action: 'helpdesk.ticket.update',
    entity: 'HelpdeskTicket',
    entityId: updated.id,
    metadata: { status: updated.status },
  });

  return formatTicket(updated);
};

const listAnnouncements = async () => {
  const rows = await prisma.announcement.findMany({
    where: { deletedAt: null },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
  });
  return rows.map(formatAnnouncement);
};

const createAnnouncement = async (payload, actor) => {
  const created = await prisma.announcement.create({
    data: {
      title: payload.title,
      content: payload.content,
      category: payload.category,
      priority: payload.priority,
      pinned: payload.pinned,
      authorId: actor.id,
      authorName: actor.name || actor.email,
      department: payload.department,
    },
  });

  const formatted = formatAnnouncement(created);
  emitToRole('employee', 'announcement:new', formatted);
  return formatted;
};

module.exports = { listTickets, createTicket, updateTicket, listAnnouncements, createAnnouncement };
