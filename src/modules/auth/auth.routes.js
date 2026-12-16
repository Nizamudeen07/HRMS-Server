const express = require('express');
const rateLimit = require('express-rate-limit');
const controller = require('./auth.controller');
const validation = require('./auth.validation');
const validate = require('../../middleware/validateMiddleware');
const authenticate = require('../../middleware/authMiddleware');
const { createRateLimitStore } = require('../../middleware/rateLimitStore');
const env = require('../../config/env');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: env.rateLimit.windowMinutes * 60 * 1000,
  limit: env.rateLimit.authMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  store: createRateLimitStore('rl:auth:'),
  skip: () => !env.rateLimit.enabled || env.nodeEnv === 'test',
  message: {
    message: 'Too many authentication attempts. Please try again later.',
    status: 429,
    details: [],
  },
});

router.post('/login', authLimiter, validate(validation.login), controller.login);
router.post('/refresh', validate(validation.refresh), controller.refresh);
router.post('/forgot-password', authLimiter, validate(validation.forgotPassword), controller.forgotPassword);
router.post('/verify-otp', authLimiter, validate(validation.verifyOtp), controller.verifyOtp);
router.post('/reset-password', authLimiter, validate(validation.resetPassword), controller.resetPassword);
router.post('/change-password', authenticate, validate(validation.changePassword), controller.changePassword);
router.patch('/change-password', authenticate, validate(validation.changePassword), controller.changePassword);
router.put('/password', authenticate, validate(validation.changePassword), controller.changePassword);
router.patch('/password', authenticate, validate(validation.changePassword), controller.changePassword);
router.get('/me', authenticate, controller.me);
router.get('/sessions', authenticate, controller.listSessions);
router.delete('/sessions/:id', authenticate, validate(validation.sessionIdParam), controller.revokeSession);
router.post('/logout', authenticate, validate(validation.logout), controller.logout);
router.post('/logout-all', authenticate, controller.logoutAll);

module.exports = router;
