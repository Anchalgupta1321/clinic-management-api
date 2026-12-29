const { pool } = require('../../config/db');
const ApiError = require('../../utils/ApiError');

async function searchDoctors({ specialization, page = 1, limit = 20 }) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const conditions = [];
  const params = [];

  if (specialization && specialization.trim()) {
    conditions.push('LOWER(d.specialization) LIKE ?');
    params.push(`%${specialization.trim().toLowerCase()}%`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total
     FROM doctors d
     INNER JOIN users u ON u.id = d.user_id
     ${whereClause}`,
    params
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query(
    `SELECT
       d.id,
       d.user_id AS userId,
       u.name,
       d.specialization,
       d.created_at AS createdAt
     FROM doctors d
     INNER JOIN users u ON u.id = d.user_id
     ${whereClause}
     ORDER BY u.name ASC
     LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  return {
    doctors: rows.map((row) => ({
      ...row,
      id: Number(row.id),
      userId: Number(row.userId),
    })),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

async function getDoctorById(doctorId) {
  const [rows] = await pool.execute(
    `SELECT
       d.id,
       d.user_id AS userId,
       u.name,
       d.specialization,
       d.created_at AS createdAt
     FROM doctors d
     INNER JOIN users u ON u.id = d.user_id
     WHERE d.id = ?
     LIMIT 1`,
    [doctorId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Doctor not found.');
  }

  return {
    ...rows[0],
    id: Number(rows[0].id),
    userId: Number(rows[0].userId),
  };
}

module.exports = { searchDoctors, getDoctorById };
