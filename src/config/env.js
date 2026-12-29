const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const parseBoolean = (value, defaultValue = false) => {
  if (value === undefined || value === null || value === '') return defaultValue;
  return String(value).toLowerCase() === 'true';
};

const parseNumber = (value, defaultValue) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : defaultValue;
};

const maxFileSizeMb = parseNumber(process.env.MAX_FILE_SIZE_MB, 5);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest: process.env.NODE_ENV === 'test',
  port: parseNumber(process.env.PORT, 3000),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseNumber(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'clinic_management',
    connectionLimit: parseNumber(process.env.DB_CONNECTION_LIMIT, 10),
    allowPublicKeyRetrieval: parseBoolean(process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL, false),
    ssl: parseBoolean(process.env.DB_SSL, false),
  },
  jwt: {
    secret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-only-change-me-jwt-secret-key'),
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  },
  uploads: {
    dir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads'),
    maxFileSizeMb,
    maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
  },
  email: {
    enabled: parseBoolean(process.env.EMAIL_ENABLED, false),
    from: process.env.EMAIL_FROM || 'noreply@clinic.local',
    host: process.env.SMTP_HOST || '',
    port: parseNumber(process.env.SMTP_PORT, 587),
    secure: parseBoolean(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
};

function validateEnv() {
  if (env.nodeEnv === 'production' && (!env.jwt.secret || env.jwt.secret.length < 16)) {
    throw new Error('JWT_SECRET must be set and at least 16 characters long in production.');
  }
}

module.exports = { env, validateEnv };
