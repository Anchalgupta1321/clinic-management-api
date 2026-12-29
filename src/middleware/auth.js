const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { pool } = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication token is required.');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication token is required.');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwt.secret);
  } catch {
    throw new ApiError(401, 'Invalid or expired authentication token.');
  }

  const [rows] = await pool.execute(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.role,
       p.id AS patient_id,
       d.id AS doctor_id,
       d.specialization
     FROM users u
     LEFT JOIN patients p ON p.user_id = u.id
     LEFT JOIN doctors d ON d.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [payload.sub]
  );

  if (rows.length === 0) {
    throw new ApiError(401, 'User account no longer exists.');
  }

  const user = rows[0];
  req.user = {
    id: Number(user.id),
    name: user.name,
    email: user.email,
    role: user.role,
    patientId: user.patient_id ? Number(user.patient_id) : null,
    doctorId: user.doctor_id ? Number(user.doctor_id) : null,
    specialization: user.specialization || null,
  };

  next();
});

const authorizeRoles = (...allowedRoles) => (req, _res, next) => {
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required.'));
  }
  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new ApiError(403, `Access denied. Required role: ${allowedRoles.join(' or ')}.`)
    );
  }
  return next();
};

module.exports = { authenticate, authorizeRoles };
