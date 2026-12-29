const { pool } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { doctorHasPatientAccess } = require('../../services/access.service');

function formatPatient(row) {
  let dob = row.date_of_birth;
  if (dob instanceof Date) {
    dob = dob.toISOString().slice(0, 10);
  }
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    name: row.name,
    email: row.email,
    date_of_birth: dob || null,
    blood_group: row.blood_group || null,
    allergies: row.allergies || null,
    updatedAt: row.updated_at,
  };
}

async function getPatientById(patientId) {
  const [rows] = await pool.execute(
    `SELECT
       p.id,
       p.user_id,
       u.name,
       u.email,
       p.date_of_birth,
       p.blood_group,
       p.allergies,
       p.updated_at
     FROM patients p
     INNER JOIN users u ON u.id = p.user_id
     WHERE p.id = ?
     LIMIT 1`,
    [patientId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Patient not found.');
  }

  return formatPatient(rows[0]);
}

async function updatePatientProfile(patientId, updates) {
  const fields = [];
  const values = [];

  if (updates.date_of_birth !== undefined) {
    fields.push('date_of_birth = ?');
    values.push(updates.date_of_birth);
  }
  if (updates.blood_group !== undefined) {
    fields.push('blood_group = ?');
    values.push(updates.blood_group);
  }
  if (updates.allergies !== undefined) {
    fields.push('allergies = ?');
    values.push(updates.allergies);
  }

  if (fields.length > 0) {
    values.push(patientId);
    await pool.execute(`UPDATE patients SET ${fields.join(', ')} WHERE id = ?`, values);
  }

  return getPatientById(patientId);
}

async function getPatientProfileForActor(actor, patientId) {
  const patient = await getPatientById(patientId);

  if (actor.role === 'PATIENT') {
    if (actor.patientId !== Number(patientId)) {
      throw new ApiError(403, 'You can only view your own patient profile.');
    }
    return patient;
  }

  if (actor.role === 'DOCTOR') {
    const allowed = await doctorHasPatientAccess(actor.doctorId, patientId);
    if (!allowed) {
      throw new ApiError(
        403,
        'Access denied. You can only view a patient profile if you have an ACCEPTED or COMPLETED appointment with them.'
      );
    }
    return patient;
  }

  throw new ApiError(403, 'Access denied.');
}

module.exports = { getPatientById, updatePatientProfile, getPatientProfileForActor };
