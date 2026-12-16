const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const morgan = require('morgan');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const hpp = require('hpp');
const swaggerUi = require('swagger-ui-express');
const env = require('./config/env');
const prisma = require('./config/db');
const { redisClient } = require('./config/redis');
const logger = require('./utils/logger');
const routes = require('./routes');
const swaggerSpec = require('./utils/swagger');
const sanitizeMiddleware = require('./middleware/sanitizeMiddleware');
const { createRateLimitStore, rateLimitKeyGenerator } = require('./middleware/rateLimitStore');
const { notFound, errorMiddleware } = require('./middleware/errorMiddleware');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

const corsOptions = {
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
};
app.use(cors(corsOptions));

app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(hpp());
app.use(sanitizeMiddleware);

app.use(
  rateLimit({
    windowMs: env.rateLimit.windowMinutes * 60 * 1000,
    limit: env.rateLimit.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: createRateLimitStore('rl:api:'),
    keyGenerator: rateLimitKeyGenerator,
    skip: () => !env.rateLimit.enabled || env.nodeEnv === 'test',
    message: {
      message: 'Too many requests, please try again later.',
      status: 429,
      details: [],
    },
  })
);

if (env.nodeEnv !== 'test') {
  app.use(morgan('combined', { stream: { write: (message) => logger.info(message.trim()) } }));
}

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'PeopleSphere HRMS API',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/health/ready', async (_req, res) => {
  const checks = { database: 'down', redis: 'down' };
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'up';
  } catch (_err) {
    checks.database = 'down';
  }
  try {
    if (redisClient.isOpen) {
      await redisClient.ping();
      checks.redis = 'up';
    }
  } catch (_err) {
    checks.redis = 'down';
  }
  const healthy = checks.database === 'up';
  res.status(healthy ? 200 : 503).json({ status: healthy ? 'ready' : 'degraded', checks });
});

if (env.enableSwagger) {
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

app.use(env.apiPrefix, routes);
if (env.apiPrefix !== '/api/v1') {
  app.use('/api/v1', routes);
}
if (env.apiPrefix !== '/v1') {
  app.use('/v1', routes);
}

app.use(notFound);
app.use(errorMiddleware);

module.exports = app;
