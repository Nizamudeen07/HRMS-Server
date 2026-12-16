const { z } = require('zod');

const optStr = (max = 200) => z.string().trim().max(max).optional().nullable();

const updateOrganization = z.object({
  body: z
    .object({
      companyName: optStr(150),
      name: optStr(150),
      legalName: optStr(200),
      domain: optStr(150),
      email: optStr(150),
      phone: optStr(50),
      website: optStr(200),
      country: optStr(100),
      timezone: optStr(100),
      currency: optStr(10),
      fiscalYearStart: optStr(30),
      address: optStr(500),
    })
    .passthrough(),
});

const updatePolicies = z.object({
  body: z
    .object({
      workingDays: z.array(z.string()).optional(),
      standardHoursPerDay: z.coerce.number().min(1).max(24).optional(),
      gracePeriodMins: z.coerce.number().int().min(0).max(120).optional(),
      leaveQuota: z
        .object({
          annual: z.coerce.number().min(0).optional(),
          sick: z.coerce.number().min(0).optional(),
          casual: z.coerce.number().min(0).optional(),
        })
        .optional(),
      carryForwardLimit: z.coerce.number().min(0).optional(),
      requireManagerApprovalForLeave: z.coerce.boolean().optional(),
      requireReceiptAboveAmount: z.coerce.number().min(0).optional(),
    })
    .passthrough(),
});

const updateSecurity = z.object({
  body: z
    .object({
      enforceMfa: z.coerce.boolean().optional(),
      passwordMinLength: z.coerce.number().int().min(6).max(64).optional(),
      sessionTimeoutMins: z.coerce.number().int().min(5).max(1440).optional(),
      refreshTokenDays: z.coerce.number().int().min(1).max(90).optional(),
      maxLoginAttempts: z.coerce.number().int().min(3).max(20).optional(),
      ipAllowlistEnabled: z.coerce.boolean().optional(),
    })
    .passthrough(),
});

module.exports = { updateOrganization, updatePolicies, updateSecurity };
