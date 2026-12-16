const bcrypt = require('bcrypt');
const dayjs = require('dayjs');
const { StatusCodes } = require('http-status-codes');
const prisma = require('../../config/db');
const env = require('../../config/env');
const AppError = require('../../utils/AppError');
const audit = require('../../utils/audit');
const { addEmailJob } = require('../../jobs/queues');
const { normalizeRole } = require('../../middleware/authMiddleware');
const { ensureUserEmployee } = require('../../utils/employeeLookup');
const {
  signAccessToken,
  signRefreshToken,
  signResetToken,
  verifyRefreshToken,
  verifyResetToken,
  hashToken,
  hmacOtpLookup,
  generateOtp,
} = require('../../utils/tokens');

const publicUserInclude = {
  role: { include: { permissions: { include: { permission: true } } } },
  employee: { include: { department: true } },
};

const formatAuthUser = (user) => {
  const activeEmployee = user.employee && !user.employee.deletedAt ? user.employee : null;
  return {
    id: user.id,
    name: user.name || activeEmployee?.name || user.email.split('@')[0],
    email: user.email,
    role: normalizeRole(user.role?.name || user.roleName),
    department: activeEmployee?.department?.name || activeEmployee?.departmentName || user.department || 'General',
    avatar: user.avatar || activeEmployee?.avatar || null,
    employeeId: activeEmployee?.id || null,
  };
};

const issueTokens = async (user, req) => {
  const session = await prisma.refreshSession.create({
    data: {
      userId: user.id,
      refreshTokenHash: 'pending',
      userAgent: req.headers['user-agent'] || null,
      ipAddress: req.ip || null,
      expiresAt: dayjs().add(7, 'day').toDate(),
    },
  });
  await ensureUserEmployee(user);
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, session.id);
  await prisma.refreshSession.update({
    where: { id: session.id },
    data: { refreshTokenHash: hashToken(refreshToken) },
  });
  return { accessToken, refreshToken };
};

const login = async (payload, req) => {
  const user = await prisma.user.findUnique({
    where: { email: payload.email },
    include: publicUserInclude,
  });

  if (!user || user.deletedAt || user.status !== 'ACTIVE') {
    throw new AppError('Invalid email or password', StatusCodes.UNAUTHORIZED);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(
      'Account temporarily locked due to repeated failed login attempts. Try again later.',
      StatusCodes.LOCKED
    );
  }

  const passwordMatches = await bcrypt.compare(payload.password, user.passwordHash);
  if (!passwordMatches) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const shouldLock = attempts >= env.auth.maxFailedAttempts;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: shouldLock ? dayjs().add(env.auth.lockoutMinutes, 'minute').toDate() : null,
      },
    });
    await audit({
      actorId: user.id,
      action: shouldLock ? 'auth.lockout' : 'auth.login_failed',
      entity: 'User',
      entityId: user.id,
      metadata: { attempts },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    throw new AppError(
      shouldLock
        ? `Account locked for ${env.auth.lockoutMinutes} minutes after too many failed attempts.`
        : 'Invalid email or password',
      shouldLock ? StatusCodes.LOCKED : StatusCodes.UNAUTHORIZED
    );
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  await audit({
    actorId: user.id,
    action: 'auth.login',
    entity: 'User',
    entityId: user.id,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  await ensureUserEmployee(user);
  const tokens = await issueTokens(user, req);
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: formatAuthUser(user),
  };
};

const refresh = async (refreshToken) => {
  if (!refreshToken) {
    throw new AppError('Refresh token is required', StatusCodes.UNAUTHORIZED);
  }

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (_error) {
    throw new AppError('Invalid or expired refresh token', StatusCodes.UNAUTHORIZED);
  }

  const session = await prisma.refreshSession.findUnique({ where: { id: payload.sessionId } });
  if (
    !session ||
    session.revokedAt ||
    session.refreshTokenHash !== hashToken(refreshToken) ||
    session.expiresAt < new Date()
  ) {
    throw new AppError('Invalid or expired refresh token', StatusCodes.UNAUTHORIZED);
  }

  const user = await prisma.user.findFirst({
    where: { id: payload.sub, deletedAt: null, status: 'ACTIVE' },
    include: publicUserInclude,
  });
  if (!user || (user.lockedUntil && user.lockedUntil > new Date())) {
    throw new AppError('User is inactive or locked', StatusCodes.UNAUTHORIZED);
  }

  await prisma.refreshSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  await ensureUserEmployee(user);
  const accessToken = signAccessToken(user);
  return { accessToken };
};

const logout = async (refreshToken, user) => {
  if (refreshToken) {
    try {
      const payload = verifyRefreshToken(refreshToken);
      await prisma.refreshSession.updateMany({
        where: { id: payload.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch (_error) {
      // Ignore invalid token during logout
    }
  } else if (user?.id) {
    await prisma.refreshSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
};

const logoutAll = async (userId, req) => {
  const res = await prisma.refreshSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await audit({
    actorId: userId,
    action: 'auth.logout_all',
    entity: 'User',
    entityId: userId,
    metadata: { revokedSessions: res.count },
    ipAddress: req?.ip,
    userAgent: req?.headers?.['user-agent'],
  });
  return { message: 'All active sessions revoked', revokedCount: res.count };
};

const listSessions = async (userId) => {
  const sessions = await prisma.refreshSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      lastUsedAt: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
  return sessions;
};

const revokeSession = async (sessionId, userId) => {
  const existing = await prisma.refreshSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null },
  });
  if (!existing) throw new AppError('Active session not found', StatusCodes.NOT_FOUND);
  await prisma.refreshSession.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() },
  });
};

const forgotPassword = async (email) => {
  const user = await prisma.user.findFirst({ where: { email, deletedAt: null } });
  if (!user) return;

  const otp = generateOtp();
  await prisma.otpVerification.create({
    data: {
      userId: user.id,
      purpose: 'password-reset',
      otpHash: await bcrypt.hash(otp, env.bcryptRounds),
      otpLookupHash: hmacOtpLookup(otp),
      expiresAt: dayjs().add(10, 'minute').toDate(),
    },
  });

  await addEmailJob('password-reset-otp', {
    to: email,
    from: env.mail.from,
    subject: 'Your PeopleSphere password reset OTP',
    text: `Your 6-digit password reset verification code is: ${otp}. It expires in 10 minutes.`,
  });
};

const verifyOtp = async ({ email, otp, purpose = 'password-reset' }) => {
  let userId = null;
  if (email) {
    const user = await prisma.user.findFirst({ where: { email, deletedAt: null } });
    if (!user) throw new AppError('Invalid or expired OTP', StatusCodes.BAD_REQUEST);
    userId = user.id;
  }

  const record = await prisma.otpVerification.findFirst({
    where: {
      ...(userId ? { userId } : { otpLookupHash: hmacOtpLookup(otp) }),
      purpose,
      verifiedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record || record.attempts >= 5) {
    throw new AppError('Invalid or expired OTP', StatusCodes.BAD_REQUEST);
  }

  const matches = await bcrypt.compare(otp, record.otpHash);
  if (!matches) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError('Invalid or expired OTP', StatusCodes.BAD_REQUEST);
  }

  const resetToken = signResetToken(record.userId);
  await prisma.$transaction([
    prisma.otpVerification.update({
      where: { id: record.id },
      data: { verifiedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: record.userId,
        tokenHash: hashToken(resetToken),
        expiresAt: dayjs().add(10, 'minute').toDate(),
      },
    }),
  ]);

  return { resetToken };
};

const resetPassword = async ({ token, password }) => {
  if (!token) {
    throw new AppError('Reset token is required', StatusCodes.BAD_REQUEST);
  }

  let payload;
  try {
    payload = verifyResetToken(token);
  } catch (_error) {
    throw new AppError('Invalid or expired reset token', StatusCodes.BAD_REQUEST);
  }

  const record = await prisma.passwordResetToken.findFirst({
    where: {
      userId: payload.sub,
      tokenHash: hashToken(token),
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!record) {
    throw new AppError('Invalid or expired reset token', StatusCodes.BAD_REQUEST);
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: payload.sub },
      data: {
        passwordHash,
        status: 'ACTIVE',
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshSession.updateMany({
      where: { userId: payload.sub, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await audit({
    actorId: payload.sub,
    action: 'auth.password_reset',
    entity: 'User',
    entityId: payload.sub,
  });
};

const changePassword = async (userId, payload, req) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null, status: 'ACTIVE' },
    include: publicUserInclude,
  });
  if (!user) {
    throw new AppError('User account not found or inactive', StatusCodes.NOT_FOUND);
  }

  const currentPassword = payload.currentPassword || payload.oldPassword;
  const nextPassword = payload.newPassword || payload.password;

  const currentMatches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!currentMatches) {
    throw new AppError('Current password is incorrect', StatusCodes.BAD_REQUEST);
  }

  const sameAsCurrent = await bcrypt.compare(nextPassword, user.passwordHash);
  if (sameAsCurrent) {
    throw new AppError('New password must be different from current password', StatusCodes.BAD_REQUEST);
  }

  const passwordHash = await bcrypt.hash(nextPassword, env.bcryptRounds);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.refreshSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await audit({
    actorId: user.id,
    action: 'auth.password_change',
    entity: 'User',
    entityId: user.id,
    ipAddress: req?.ip,
    userAgent: req?.headers?.['user-agent'],
  });

  const tokens = await issueTokens(user, req || { headers: {} });
  return {
    message: 'Password updated successfully',
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  };
};

module.exports = {
  formatAuthUser,
  login,
  refresh,
  logout,
  logoutAll,
  listSessions,
  revokeSession,
  forgotPassword,
  verifyOtp,
  resetPassword,
  changePassword,
};
