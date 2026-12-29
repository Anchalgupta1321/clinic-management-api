const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { env } = require('../config/env');
const ApiError = require('../utils/ApiError');

const ALLOWED_TYPES = new Map([
  ['application/pdf', ['.pdf']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/png', ['.png']],
]);

function ensureUploadDir() {
  if (!fs.existsSync(env.uploads.dir)) {
    fs.mkdirSync(env.uploads.dir, { recursive: true });
  }
}

async function removeFileIfExists(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Failed to remove file:', filePath, err.message);
    }
  }
}

function hasValidMagicBytes(filePath, mimeType) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(8);
    const bytesRead = fs.readSync(fd, buffer, 0, 8, 0);
    if (bytesRead < 4) return false;

    if (mimeType === 'application/pdf') {
      // %PDF
      return buffer.subarray(0, 4).toString('ascii') === '%PDF';
    }
    if (mimeType === 'image/jpeg') {
      // FF D8 FF
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      // 89 50 4E 47 0D 0A 1A 0A
      return (
        bytesRead >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureUploadDir();
      cb(null, env.uploads.dir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.pdf', '.jpg', '.jpeg', '.png'].includes(ext) ? ext : '';
    const uniqueName = `${crypto.randomUUID()}${safeExt}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (_req, file, cb) => {
  const mime = (file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();
  const allowedExts = ALLOWED_TYPES.get(mime);

  if (!allowedExts || !allowedExts.includes(ext)) {
    return cb(new ApiError(400, 'Invalid file type. Only PDF, JPG/JPEG, and PNG files are allowed.'));
  }
  return cb(null, true);
};

const uploadReport = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.uploads.maxFileSizeBytes,
    files: 1,
  },
}).single('file');

function verifyUploadedFileSignature(req, _res, next) {
  if (!req.file) {
    return next();
  }
  const isValid = hasValidMagicBytes(req.file.path, req.file.mimetype.toLowerCase());
  if (!isValid) {
    removeFileIfExists(req.file.path);
    return next(
      new ApiError(400, 'Uploaded file content does not match the allowed PDF, JPG/JPEG, or PNG formats.')
    );
  }
  return next();
}

module.exports = {
  uploadReport,
  verifyUploadedFileSignature,
  removeFileIfExists,
  ensureUploadDir,
};
