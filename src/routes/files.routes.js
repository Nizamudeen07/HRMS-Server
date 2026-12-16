const path = require('path');
const fs = require('fs');
const express = require('express');
const { StatusCodes } = require('http-status-codes');
const authenticate = require('../middleware/authMiddleware');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const prisma = require('../config/db');
const env = require('../config/env');

const router = express.Router();
const ALLOWED_FOLDERS = new Set(['documents', 'resumes', 'profiles']);

router.use(authenticate);

router.get(
  '/:folder/:filename',
  asyncHandler(async (req, res) => {
    const { folder, filename } = req.params;
    if (!ALLOWED_FOLDERS.has(folder)) {
      throw new AppError('Invalid file folder', StatusCodes.BAD_REQUEST);
    }

    const safeName = path.basename(filename);
    if (!safeName || safeName !== filename || safeName.includes('..')) {
      throw new AppError('Invalid filename', StatusCodes.BAD_REQUEST);
    }

    const baseDir = path.resolve(process.cwd(), env.uploadDir, folder);
    const fullPath = path.resolve(baseDir, safeName);
    if (!fullPath.startsWith(baseDir + path.sep)) {
      throw new AppError('Invalid file path', StatusCodes.BAD_REQUEST);
    }

    // Enforce authorization for non-admin/hr users
    if (req.user.roleName !== 'admin' && req.user.roleName !== 'hr') {
      const [empDoc, policyDoc] = await Promise.all([
        prisma.employeeDocument.findFirst({
          where: { filePath: { endsWith: safeName }, deletedAt: null },
        }),
        prisma.policyDocument.findFirst({
          where: { filePath: { endsWith: safeName }, deletedAt: null },
        }),
      ]);

      const ownsEmpDoc = empDoc && req.user.employee?.id && empDoc.employeeId === req.user.employee.id;
      if (!ownsEmpDoc && !policyDoc) {
        throw new AppError('You do not have permission to access this file', StatusCodes.FORBIDDEN);
      }
    }

    if (!fs.existsSync(fullPath)) {
      throw new AppError('File not found', StatusCodes.NOT_FOUND);
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.sendFile(fullPath);
  })
);

module.exports = router;
