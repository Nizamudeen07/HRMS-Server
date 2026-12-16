const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { randomUUID } = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const MIME_TO_EXTENSIONS = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
};

const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    const folder = file.fieldname === 'resume' ? 'resumes' : file.fieldname === 'profilePhoto' ? 'profiles' : 'documents';
    const destination = path.resolve(process.cwd(), env.uploadDir, folder);
    fs.mkdirSync(destination, { recursive: true });
    cb(null, destination);
  },
  filename: (_req, file, cb) => {
    const allowedExts = MIME_TO_EXTENSIONS[file.mimetype] || [];
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = allowedExts.includes(ext) ? ext : allowedExts[0] || '';
    cb(null, `${Date.now()}-${randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: env.maxFileSizeMb * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowedExts = MIME_TO_EXTENSIONS[file.mimetype];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowedExts || (ext && !allowedExts.includes(ext))) {
      return cb(new AppError('Unsupported or mismatched file type', 400));
    }
    return cb(null, true);
  },
});

module.exports = upload;
