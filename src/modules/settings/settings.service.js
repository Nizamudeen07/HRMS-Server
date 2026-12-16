const prisma = require('../../config/db');
const audit = require('../../utils/audit');

const DEFAULTS = {
  organization: {
    companyName: process.env.COMPANY_NAME || 'Solwyz Technologies Pvt Ltd',
    name: process.env.COMPANY_NAME || 'Solwyz Technologies Pvt Ltd',
    legalName: process.env.COMPANY_LEGAL_NAME || 'Solwyz Technologies Pvt Ltd',
    domain: process.env.COMPANY_DOMAIN || 'solwyz.com',
    email: process.env.COMPANY_EMAIL || '',
    phone: '',
    website: '',
    country: '',
    timezone: process.env.COMPANY_TIMEZONE || 'UTC',
    currency: process.env.COMPANY_CURRENCY || 'USD',
    fiscalYearStart: 'April',
    address: '',
  },
  policies: {
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    standardHoursPerDay: 8,
    gracePeriodMins: 15,
    leaveQuota: { annual: 18, sick: 12, casual: 8 },
    carryForwardLimit: 5,
    requireManagerApprovalForLeave: true,
    requireReceiptAboveAmount: 50,
  },
  security: {
    enforceMfa: false,
    passwordMinLength: 8,
    sessionTimeoutMins: 15,
    refreshTokenDays: 7,
    maxLoginAttempts: 5,
    ipAllowlistEnabled: false,
  },
};

const normalizeOrg = (obj = {}) => {
  const merged = { ...DEFAULTS.organization, ...obj };
  for (const key of Object.keys(merged)) {
    if (merged[key] === null || merged[key] === undefined) {
      merged[key] = '';
    }
  }
  return merged;
};

const getAll = async () => {
  const rows = await prisma.setting.findMany({
    where: { key: { in: ['organization', 'policies', 'security'] }, deletedAt: null },
  });

  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    organization: normalizeOrg(map.get('organization') || {}),
    policies: { ...DEFAULTS.policies, ...(map.get('policies') || {}) },
    security: { ...DEFAULTS.security, ...(map.get('security') || {}) },
  };
};

const updateSection = async (key, payload, actor) => {
  const unwrapped =
    payload && typeof payload[key] === 'object' && !Array.isArray(payload[key])
      ? payload[key]
      : payload || {};
  const cleanPayload = { ...unwrapped };
  delete cleanPayload.message;
  delete cleanPayload.organization;
  delete cleanPayload.policies;
  delete cleanPayload.security;

  const existing = await prisma.setting.findUnique({ where: { key } });
  const existingClean = { ...(existing?.value || {}) };
  delete existingClean.message;
  delete existingClean.organization;
  delete existingClean.policies;
  delete existingClean.security;

  const rawMerged = {
    ...DEFAULTS[key],
    ...existingClean,
    ...cleanPayload,
  };
  const merged = key === 'organization' ? normalizeOrg(rawMerged) : rawMerged;

  const saved = await prisma.setting.upsert({
    where: { key },
    update: { value: merged },
    create: { key, value: merged, scope: 'GLOBAL' },
  });

  await audit({
    actorId: actor.id,
    action: `settings.${key}.update`,
    entity: 'Setting',
    entityId: saved.id,
  });

  return saved.value;
};

module.exports = { getAll, updateSection };
