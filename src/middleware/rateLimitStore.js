const { ipKeyGenerator } = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { redisClient } = require('../config/redis');

class HybridRateLimitStore {
  constructor(prefix = 'rl:api:') {
    this.prefix = prefix;
    this.windowMs = 15 * 60 * 1000;
    this.memory = new Map();
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const namespaced = `${this.prefix}${key}`;
    if (redisClient.isOpen && env.nodeEnv !== 'test') {
      try {
        const count = await redisClient.incr(namespaced);
        if (count === 1) {
          await redisClient.pExpire(namespaced, this.windowMs);
        }
        const ttlMs = await redisClient.pTTL(namespaced);
        const resetTime = new Date(Date.now() + (ttlMs > 0 ? ttlMs : this.windowMs));
        return { totalHits: count, resetTime };
      } catch (_err) {
        // Fallback to in-memory store if Redis command fails
      }
    }

    const now = Date.now();
    const existing = this.memory.get(namespaced);
    if (!existing || existing.expiresAt <= now) {
      const entry = { count: 1, expiresAt: now + this.windowMs };
      this.memory.set(namespaced, entry);
      return { totalHits: 1, resetTime: new Date(entry.expiresAt) };
    }
    existing.count += 1;
    return { totalHits: existing.count, resetTime: new Date(existing.expiresAt) };
  }

  async decrement(key) {
    const namespaced = `${this.prefix}${key}`;
    if (redisClient.isOpen && env.nodeEnv !== 'test') {
      try {
        await redisClient.decr(namespaced);
        return;
      } catch (_err) {
        // Fallback
      }
    }
    const existing = this.memory.get(namespaced);
    if (existing && existing.count > 0) existing.count -= 1;
  }

  async resetKey(key) {
    const namespaced = `${this.prefix}${key}`;
    if (redisClient.isOpen && env.nodeEnv !== 'test') {
      try {
        await redisClient.del(namespaced);
      } catch (_err) {
        // Ignore
      }
    }
    this.memory.delete(namespaced);
  }
}

const createRateLimitStore = (prefix) => new HybridRateLimitStore(prefix);

const rateLimitKeyGenerator = (req) => {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  if (headerToken) {
    try {
      const payload = jwt.verify(headerToken, env.jwt.accessSecret, {
        algorithms: ['HS256'],
        issuer: env.jwt.issuer,
        audience: env.jwt.audience,
      });
      if (payload?.sub) return `user:${payload.sub}`;
    } catch (_err) {
      // Fall back to IP key on invalid/expired token
    }
  }
  return ipKeyGenerator(req.ip || '127.0.0.1');
};

module.exports = { HybridRateLimitStore, createRateLimitStore, rateLimitKeyGenerator };
