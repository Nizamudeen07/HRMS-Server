const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const env = require('../src/config/env');

const prisma = new PrismaClient();

const MODULES = [
  'users',
  'employees',
  'org_chart',
  'attendance',
  'timesheets',
  'shifts',
  'leave',
  'payroll',
  'expenses',
  'assets',
  'onboarding',
  'offboarding',
  'recruitment',
  'performance',
  'tasks',
  'documents',
  'lms',
  'helpdesk',
  'announcements',
  'notifications',
  'reports',
  'settings',
  'dashboard',
];

const ALL_PERMISSIONS = MODULES.flatMap((mod) =>
  ['read', 'create', 'update', 'delete'].map((action) => `${mod}:${action}`)
);

async function main() {
  // 1. Seed canonical RBAC Roles & Permissions (no dummy users/employees/records)
  const roleDefs = [
    { name: 'admin', description: 'Full platform administrator access' },
    { name: 'hr', description: 'Human Resources & Payroll operations access' },
    { name: 'manager', description: 'Team & department management access' },
    { name: 'employee', description: 'Employee self-service access' },
  ];

  const roles = {};
  for (const def of roleDefs) {
    roles[def.name] = await prisma.role.upsert({
      where: { name: def.name },
      update: { description: def.description },
      create: def,
    });
  }

  for (const key of ALL_PERMISSIONS) {
    const permission = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key, description: key.replace(':', ' ') },
    });

    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: roles.admin.id, permissionId: permission.id } },
      update: {},
      create: { roleId: roles.admin.id, permissionId: permission.id },
    });

    const isHrAllowed = !key.startsWith('settings:') && !key.startsWith('users:delete');
    if (isHrAllowed) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roles.hr.id, permissionId: permission.id } },
        update: {},
        create: { roleId: roles.hr.id, permissionId: permission.id },
      });
    }

    const managerPrefixes = [
      'employees:read',
      'org_chart:read',
      'attendance:',
      'timesheets:',
      'shifts:read',
      'leave:',
      'performance:',
      'tasks:',
      'documents:read',
      'lms:read',
      'helpdesk:',
      'announcements:',
      'notifications:',
      'reports:read',
      'dashboard:read',
    ];
    if (managerPrefixes.some((prefix) => key.startsWith(prefix))) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roles.manager.id, permissionId: permission.id } },
        update: {},
        create: { roleId: roles.manager.id, permissionId: permission.id },
      });
    }

    const employeeAllowed = [
      'attendance:read',
      'attendance:create',
      'attendance:update',
      'timesheets:read',
      'timesheets:create',
      'leave:read',
      'leave:create',
      'payroll:read',
      'expenses:read',
      'expenses:create',
      'assets:read',
      'tasks:read',
      'tasks:create',
      'tasks:update',
      'documents:read',
      'lms:read',
      'helpdesk:read',
      'helpdesk:create',
      'announcements:read',
      'notifications:read',
      'notifications:update',
      'notifications:delete',
      'dashboard:read',
    ];
    if (employeeAllowed.includes(key)) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roles.employee.id, permissionId: permission.id } },
        update: {},
        create: { roleId: roles.employee.id, permissionId: permission.id },
      });
    }
  }

  // 2. Seed baseline system settings (only if absent)
  const defaultSettings = [
    {
      key: 'organization',
      value: {
        companyName: process.env.COMPANY_NAME || 'Solwyz Technologies Pvt Ltd',
        name: process.env.COMPANY_NAME || 'Solwyz Technologies Pvt Ltd',
        legalName: process.env.COMPANY_LEGAL_NAME || 'Solwyz Technologies Pvt Ltd',
        domain: process.env.COMPANY_DOMAIN || 'solwyz.com',
        timezone: process.env.COMPANY_TIMEZONE || 'UTC',
        currency: process.env.COMPANY_CURRENCY || 'USD',
        fiscalYearStart: 'April',
        address: '',
      },
    },
    {
      key: 'policies',
      value: {
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        standardHoursPerDay: 8,
        gracePeriodMins: 15,
        leaveQuota: { annual: 18, sick: 12, casual: 8 },
        carryForwardLimit: 5,
        requireManagerApprovalForLeave: true,
        requireReceiptAboveAmount: 50,
      },
    },
    {
      key: 'security',
      value: {
        enforceMfa: false,
        passwordMinLength: 8,
        sessionTimeoutMins: 15,
        refreshTokenDays: 7,
        maxLoginAttempts: 5,
        ipAllowlistEnabled: false,
      },
    },
  ];
  for (const s of defaultSettings) {
    await prisma.setting.upsert({
      where: { key: s.key },
      update: {},
      create: { key: s.key, value: s.value, scope: 'GLOBAL' },
    });
  }

  // 3. Bootstrap initial Admin account ONLY from env (never hardcode passwords)
  const existingAdminCount = await prisma.user.count({
    where: { deletedAt: null, role: { name: 'admin' } },
  });

  if (existingAdminCount === 0) {
    const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@peoplesphere.local').trim().toLowerCase();
    const adminName = (process.env.SEED_ADMIN_NAME || 'Platform Administrator').trim();
    let adminPassword = process.env.SEED_ADMIN_PASSWORD;
    let generated = false;

    if (!adminPassword) {
      if (env.nodeEnv === 'production') {
        throw new Error('SEED_ADMIN_PASSWORD environment variable is required to bootstrap the first admin in production.');
      }
      adminPassword = `Adm!${crypto.randomBytes(9).toString('base64url')}9`;
      generated = true;
    }

    const passwordHash = await bcrypt.hash(adminPassword, env.bcryptRounds);
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: adminName,
        passwordHash,
        department: 'Administration',
        roleId: roles.admin.id,
        status: 'ACTIVE',
      },
    });

    console.log(`Initial admin bootstrapped: ${adminEmail}`);
    if (generated) {
      console.log(`Generated one-time admin password (save & change immediately): ${adminPassword}`);
    }
  } else {
    console.log('Admin account already exists; skipping bootstrap creation.');
  }

  console.log('RBAC roles, permissions, and baseline system settings verified (0 dummy records seeded).');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('Seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
