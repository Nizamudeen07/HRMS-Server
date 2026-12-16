const { z } = require('zod');

const email = z.string().trim().email().transform((value) => value.toLowerCase());

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

const login = z.object({
  body: z.object({
    email,
    password: z.string().min(1, 'Password is required').max(128),
  }),
});

const refresh = z.object({
  body: z.object({
    refreshToken: z.string().min(10, 'Refresh token is required'),
  }),
});

const forgotPassword = z.object({
  body: z.object({ email }),
});

const verifyOtp = z.object({
  body: z.object({
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
    email: email.optional(),
    purpose: z.string().min(2).default('password-reset'),
  }),
});

const resetPassword = z.object({
  body: z
    .object({
      password: strongPassword,
      confirmPassword: z.string().min(8, 'Confirm password must be at least 8 characters').max(128),
      token: z.string().min(10).optional(),
      resetToken: z.string().min(10).optional(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
});

const logout = z.object({
  body: z
    .object({
      refreshToken: z.string().optional(),
    })
    .optional(),
});

const sessionIdParam = z.object({
  params: z.object({ id: z.string().uuid() }),
});

const changePassword = z.object({
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required').max(128).optional(),
      oldPassword: z.string().min(1, 'Current password is required').max(128).optional(),
      newPassword: strongPassword.optional(),
      password: strongPassword.optional(),
      confirmPassword: z.string().min(8, 'Confirm password must be at least 8 characters').max(128).optional(),
    })
    .refine((data) => Boolean(data.currentPassword || data.oldPassword), {
      message: 'Current password is required',
      path: ['currentPassword'],
    })
    .refine((data) => Boolean(data.newPassword || data.password), {
      message: 'New password is required',
      path: ['newPassword'],
    })
    .refine(
      (data) => {
        const nextPassword = data.newPassword || data.password;
        return !data.confirmPassword || data.confirmPassword === nextPassword;
      },
      {
        message: 'Passwords do not match',
        path: ['confirmPassword'],
      }
    ),
});

module.exports = {
  strongPassword,
  login,
  refresh,
  forgotPassword,
  verifyOtp,
  resetPassword,
  changePassword,
  logout,
  sessionIdParam,
};
