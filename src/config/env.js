const dotenv = require('dotenv');

dotenv.config({ path: `.env.${process.env.NODE_ENV || 'development'}`, quiet: true });
dotenv.config({ quiet: true });

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseOrigins = (raw) =>
  (raw || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const defaultOrigins = ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:8081'];
const configuredOrigins = [
  ...parseOrigins(process.env.CORS_ORIGINS),
  ...parseOrigins(process.env.CLIENT_URL),
];

const nodeEnv = process.env.NODE_ENV || 'development';

const env = {
  nodeEnv,
  port: toNumber(process.env.PORT, 5000),
  apiPrefix: process.env.API_PREFIX || '/v1',
  appUrl: process.env.APP_URL || 'http://localhost:5000',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  corsOrigins: configuredOrigins.length ? Array.from(new Set(configuredOrigins)) : defaultOrigins,
  enableSwagger: process.env.ENABLE_SWAGGER ? process.env.ENABLE_SWAGGER === 'true' : nodeEnv !== 'production',
  databaseUrl: process.env.DATABASE_URL,
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'dev-access-secret-change-me',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me',
    resetSecret: process.env.JWT_RESET_SECRET || 'dev-reset-secret-change-me',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    resetExpiresIn: process.env.JWT_RESET_EXPIRES_IN || '10m',
    issuer: process.env.JWT_ISSUER || 'peoplesphere-hrms',
    audience: process.env.JWT_AUDIENCE || 'peoplesphere-clients',
  },
  auth: {
    maxFailedAttempts: toNumber(process.env.MAX_FAILED_LOGIN_ATTEMPTS, 5),
    lockoutMinutes: toNumber(process.env.ACCOUNT_LOCKOUT_MINUTES, 15),
  },
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  redisConfigured: Boolean(process.env.REDIS_URL),
  redisRequired: process.env.REDIS_REQUIRED === 'true',
  mail: {
    host: process.env.SMTP_HOST || 'localhost',
    port: toNumber(process.env.SMTP_PORT, 1025),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'PeopleSphere HRMS <no-reply@peoplesphere.local>',
  },
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  maxFileSizeMb: toNumber(process.env.MAX_FILE_SIZE_MB, 10),
  bcryptRounds: Math.max(10, toNumber(process.env.BCRYPT_ROUNDS, 12)),
  rateLimit: {
    enabled: process.env.RATE_LIMIT_ENABLED === 'true' || nodeEnv === 'production',
    windowMinutes: toNumber(process.env.RATE_LIMIT_WINDOW_MINUTES, 15),
    max: toNumber(process.env.RATE_LIMIT_MAX, 3000),
    authMax: toNumber(process.env.AUTH_RATE_LIMIT_MAX, 50),
  },
};

const validateProductionSecurity = (config = env) => {
  if (config.nodeEnv !== 'production') return;
  const weakSecrets = new Set([
    'dev-access-secret-change-me',
    'dev-refresh-secret-change-me',
    'dev-reset-secret-change-me',
    'supersecret',
    'refreshsecret',
    'replace-with-a-long-random-access-secret',
    'replace-with-a-long-random-refresh-secret',
    'replace-with-a-long-random-reset-secret',
  ]);
  const secrets = [config.jwt.accessSecret, config.jwt.refreshSecret, config.jwt.resetSecret];
  for (const secret of secrets) {
    if (!secret || weakSecrets.has(secret) || secret.length < 32) {
      throw new Error('Production startup aborted: JWT secrets must be unique, non-default, and at least 32 characters.');
    }
  }
  if (new Set(secrets).size < 3) {
    throw new Error('Production startup aborted: access, refresh, and reset JWT secrets must be distinct.');
  }
  if (config.corsOrigins.includes('*')) {
    throw new Error('Production startup aborted: wildcard CORS origin (*) is forbidden in production.');
  }
};

validateProductionSecurity(env);

module.exports = env;
module.exports.validateProductionSecurity = validateProductionSecurity;
