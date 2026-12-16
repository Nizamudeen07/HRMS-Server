const { StatusCodes } = require('http-status-codes');
const authService = require('./auth.service');
const asyncHandler = require('../../utils/asyncHandler');
const env = require('../../config/env');

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body, req);
  res.status(StatusCodes.OK).json(result);
});

const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refresh(req.validated.body.refreshToken);
  res.status(StatusCodes.OK).json(result);
});

const logout = asyncHandler(async (req, res) => {
  const refreshToken = req.body?.refreshToken || req.cookies?.refreshToken;
  await authService.logout(refreshToken, req.user);
  res.clearCookie('resetToken');
  res.status(StatusCodes.OK).json({ message: 'Logged out successfully' });
});

const logoutAll = asyncHandler(async (req, res) => {
  const result = await authService.logoutAll(req.user.id, req);
  res.status(StatusCodes.OK).json(result);
});

const listSessions = asyncHandler(async (req, res) => {
  const sessions = await authService.listSessions(req.user.id);
  res.status(StatusCodes.OK).json(sessions);
});

const revokeSession = asyncHandler(async (req, res) => {
  await authService.revokeSession(req.params.id, req.user.id);
  res.status(StatusCodes.OK).json({ message: 'Session revoked' });
});

const forgotPassword = asyncHandler(async (req, res) => {
  await authService.forgotPassword(req.validated.body.email);
  res.status(StatusCodes.OK).json({
    message: 'If an account with that email exists, a 6-digit verification code has been sent.',
  });
});

const verifyOtp = asyncHandler(async (req, res) => {
  const { resetToken } = await authService.verifyOtp(req.validated.body);
  res.cookie('resetToken', resetToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 10 * 60 * 1000,
  });
  res.status(StatusCodes.OK).json({
    message: 'OTP verified successfully',
    resetToken,
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  const bearerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const token =
    req.validated.body.resetToken ||
    req.validated.body.token ||
    bearerToken ||
    req.cookies?.resetToken;

  await authService.resetPassword({
    token,
    password: req.validated.body.password,
  });
  res.clearCookie('resetToken');
  res.status(StatusCodes.OK).json({ message: 'Password reset successful' });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user.id, req.validated.body, req);
  res.status(StatusCodes.OK).json(result);
});

const me = asyncHandler(async (req, res) => {
  res.status(StatusCodes.OK).json(authService.formatAuthUser(req.user));
});

module.exports = {
  login,
  refresh,
  logout,
  logoutAll,
  listSessions,
  revokeSession,
  forgotPassword,
  resetPassword,
  verifyOtp,
  changePassword,
  me,
};
