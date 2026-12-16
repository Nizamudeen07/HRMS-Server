const crypto = require('crypto');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { formatDate, parseDateOrThrow } = require('../../utils/formatters');

const DEFAULT_ONBOARDING_CHECKLIST = [
  { id: 'doc-verification', label: 'Identity & Offer Letter Verification', done: false },
  { id: 'it-provisioning', label: 'Laptop, Email & SSO Provisioning', done: false },
  { id: 'policy-ack', label: 'Employee Handbook & Security Policies', done: false },
  { id: 'team-intro', label: 'Buddy Assignment & Team Orientation', done: false },
];

const DEFAULT_OFFBOARDING_CLEARANCE = [
  { id: 'knowledge-transfer', label: 'Knowledge Transfer & Handover', done: false },
  { id: 'asset-return', label: 'IT Asset & Badge Return', done: false },
  { id: 'access-revocation', label: 'Email, VPN & Repo Access Revoked', done: false },
  { id: 'fnf-settlement', label: 'Full & Final Payroll Settlement', done: false },
];

const normalizeItems = (items, fallback) => {
  const source = Array.isArray(items) && items.length > 0 ? items : fallback;
  return source.map((item) => ({
    id: item.id || crypto.randomUUID(),
    label: item.label,
    done: Boolean(item.done),
  }));
};

const computeStage = (items, zeroLabel, partialLabel, completeLabel) => {
  if (!items.length) return zeroLabel;
  const doneCount = items.filter((item) => item.done).length;
  if (doneCount === 0) return zeroLabel;
  if (doneCount === items.length) return completeLabel;
  return partialLabel;
};

const formatOnboarding = (rec) => ({
  id: rec.id,
  employeeId: rec.employeeId || null,
  name: rec.name,
  role: rec.role,
  department: rec.department,
  joiningDate: formatDate(rec.joiningDate),
  buddy: rec.buddy || '',
  stage: rec.stage,
  checklist: Array.isArray(rec.checklist) ? rec.checklist : [],
});

const formatOffboarding = (rec) => ({
  id: rec.id,
  employeeId: rec.employeeId || null,
  name: rec.name,
  role: rec.role,
  department: rec.department,
  lastWorkingDay: formatDate(rec.lastWorkingDay),
  reason: rec.reason || '',
  status: rec.status,
  clearance: Array.isArray(rec.clearance) ? rec.clearance : [],
});

const listOnboarding = async () => {
  const rows = await prisma.onboardingRecord.findMany({
    where: { deletedAt: null },
    orderBy: { joiningDate: 'asc' },
  });
  return rows.map(formatOnboarding);
};

const createOnboarding = async (payload, actor) => {
  const checklist = normalizeItems(payload.checklist, DEFAULT_ONBOARDING_CHECKLIST);
  const stage = computeStage(checklist, 'Pre-boarding', 'In Progress', 'Completed');

  const created = await prisma.onboardingRecord.create({
    data: {
      employeeId: payload.employeeId || null,
      name: payload.name,
      role: payload.role,
      department: payload.department,
      joiningDate: parseDateOrThrow(payload.joiningDate, 'joiningDate'),
      buddy: payload.buddy || null,
      stage,
      checklist,
    },
  });

  await audit({
    actorId: actor.id,
    action: 'onboarding.create',
    entity: 'OnboardingRecord',
    entityId: created.id,
  });

  return formatOnboarding(created);
};

const toggleOnboardingItem = async (id, itemId, body = {}, actor) => {
  const record = await prisma.onboardingRecord.findFirst({ where: { id, deletedAt: null } });
  if (!record) throw new AppError('Onboarding record not found', StatusCodes.NOT_FOUND);

  const checklist = Array.isArray(record.checklist) ? [...record.checklist] : [];
  const idx = checklist.findIndex((item) => String(item.id) === String(itemId));
  if (idx === -1) throw new AppError('Checklist item not found', StatusCodes.NOT_FOUND);

  checklist[idx] = {
    ...checklist[idx],
    done: typeof body?.done === 'boolean' ? body.done : !checklist[idx].done,
  };

  const stage = computeStage(checklist, 'Pre-boarding', 'In Progress', 'Completed');
  const updated = await prisma.onboardingRecord.update({
    where: { id },
    data: { checklist, stage },
  });

  await audit({
    actorId: actor.id,
    action: 'onboarding.checklist.toggle',
    entity: 'OnboardingRecord',
    entityId: updated.id,
    metadata: { itemId, stage },
  });

  return formatOnboarding(updated);
};

const listOffboarding = async () => {
  const rows = await prisma.offboardingRecord.findMany({
    where: { deletedAt: null },
    orderBy: { lastWorkingDay: 'asc' },
  });
  return rows.map(formatOffboarding);
};

const createOffboarding = async (payload, actor) => {
  const clearance = normalizeItems(payload.clearance, DEFAULT_OFFBOARDING_CLEARANCE);
  const status = computeStage(clearance, 'Initiated', 'In Progress', 'Completed');

  const created = await prisma.offboardingRecord.create({
    data: {
      employeeId: payload.employeeId || null,
      name: payload.name,
      role: payload.role,
      department: payload.department,
      lastWorkingDay: parseDateOrThrow(payload.lastWorkingDay, 'lastWorkingDay'),
      reason: payload.reason || null,
      status,
      clearance,
    },
  });

  await audit({
    actorId: actor.id,
    action: 'offboarding.create',
    entity: 'OffboardingRecord',
    entityId: created.id,
  });

  return formatOffboarding(created);
};

const toggleOffboardingItem = async (id, itemId, body = {}, actor) => {
  const record = await prisma.offboardingRecord.findFirst({ where: { id, deletedAt: null } });
  if (!record) throw new AppError('Offboarding record not found', StatusCodes.NOT_FOUND);

  const clearance = Array.isArray(record.clearance) ? [...record.clearance] : [];
  const idx = clearance.findIndex((item) => String(item.id) === String(itemId));
  if (idx === -1) throw new AppError('Clearance item not found', StatusCodes.NOT_FOUND);

  clearance[idx] = {
    ...clearance[idx],
    done: typeof body?.done === 'boolean' ? body.done : !clearance[idx].done,
  };

  const status = computeStage(clearance, 'Initiated', 'In Progress', 'Completed');
  const updated = await prisma.offboardingRecord.update({
    where: { id },
    data: { clearance, status },
  });

  await audit({
    actorId: actor.id,
    action: 'offboarding.clearance.toggle',
    entity: 'OffboardingRecord',
    entityId: updated.id,
    metadata: { itemId, status },
  });

  return formatOffboarding(updated);
};

module.exports = {
  listOnboarding,
  createOnboarding,
  toggleOnboardingItem,
  listOffboarding,
  createOffboarding,
  toggleOffboardingItem,
};
