const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../../config/db');
const { env } = require('../../config/env');
const ApiError = require('../../utils/ApiError');

function signToken(userId, role) {
  return jwt.sign({ sub: String(userId), role }, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
  });
}

async function registerUser(payload) {
  const { name, email, password, role, specialization, date_of_birth, blood_group, allergies } = payload;

  const [existing] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing.length > 0) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [userResult] = await connection.execute(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, passwordHash, role]
    );
    const userId = Number(userResult.insertId);

    let patientId = null;
    let doctorId = null;

    if (role === 'DOCTOR') {
      const [doctorResult] = await connection.execute(
        'INSERT INTO doctors (user_id, specialization) VALUES (?, ?)',
        [userId, specialization]
      );
      doctorId = Number(doctorResult.insertId);
    } else {
      const [patientResult] = await connection.execute(
        'INSERT INTO patients (user_id, date_of_birth, blood_group, allergies) VALUES (?, ?, ?, ?)',
        [userId, date_of_birth || null, blood_group || null, allergies || null]
      );
      patientId = Number(patientResult.insertId);
    }

    await connection.commit();

    const token = signToken(userId, role);

    return {
      token,
      user: {
        id: userId,
        name,
        email,
        role,
        ...(role === 'DOCTOR' ? { doctorId, specialization } : { patientId }),
      },
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function loginUser({ email, password }) {
  const [rows] = await pool.execute(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.password_hash,
       u.role,
       p.id AS patient_id,
       d.id AS doctor_id,
       d.specialization
     FROM users u
     LEFT JOIN patients p ON p.user_id = u.id
     LEFT JOIN doctors d ON d.user_id = u.id
     WHERE u.email = ?
     LIMIT 1`,
    [email]
  );

  if (rows.length === 0) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const user = rows[0];
  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const token = signToken(user.id, user.role);

  return {
    token,
    user: {
      id: Number(user.id),
      name: user.name,
      email: user.email,
      role: user.role,
      ...(user.role === 'DOCTOR'
        ? { doctorId: Number(user.doctor_id), specialization: user.specialization }
        : { patientId: Number(user.patient_id) }),
    },
  };
}

module.exports = { registerUser, loginUser };
