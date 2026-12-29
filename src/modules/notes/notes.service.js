const { pool } = require('../../config/db');
const ApiError = require('../../utils/ApiError');

function formatNote(row) {
  return {
    id: Number(row.id),
    appointment_id: Number(row.appointment_id),
    doctor_id: Number(row.doctor_id),
    doctor_name: row.doctor_name,
    doctor_specialization: row.doctor_specialization,
    note: row.note,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const NOTE_SELECT = `
  SELECT
    dn.id,
    dn.appointment_id,
    dn.doctor_id,
    dn.note,
    dn.created_at,
    dn.updated_at,
    du.name AS doctor_name,
    d.specialization AS doctor_specialization
  FROM doctor_notes dn
  INNER JOIN doctors d ON d.id = dn.doctor_id
  INNER JOIN users du ON du.id = d.user_id
`;

async function getAppointmentRow(appointmentId) {
  const [rows] = await pool.execute('SELECT * FROM appointments WHERE id = ? LIMIT 1', [appointmentId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Appointment not found.');
  }
  return rows[0];
}

async function createDoctorNote(actor, appointmentId, noteText) {
  if (actor.role !== 'DOCTOR') {
    throw new ApiError(403, 'Only authorized doctors can add notes.');
  }

  const appointment = await getAppointmentRow(appointmentId);
  if (Number(appointment.doctor_id) !== actor.doctorId) {
    throw new ApiError(403, 'Only the assigned doctor can add notes to this appointment.');
  }

  if (!['ACCEPTED', 'COMPLETED'].includes(appointment.status)) {
    throw new ApiError(
      400,
      `Notes can only be added to ACCEPTED or COMPLETED appointments (current status: ${appointment.status}).`
    );
  }

  const [result] = await pool.execute(
    'INSERT INTO doctor_notes (appointment_id, doctor_id, note) VALUES (?, ?, ?)',
    [appointmentId, actor.doctorId, noteText]
  );

  const [rows] = await pool.execute(`${NOTE_SELECT} WHERE dn.id = ? LIMIT 1`, [result.insertId]);
  return formatNote(rows[0]);
}

async function listNotesForAppointment(actor, appointmentId) {
  const appointment = await getAppointmentRow(appointmentId);

  const isOwningPatient = actor.role === 'PATIENT' && Number(appointment.patient_id) === actor.patientId;
  const isAssignedDoctor = actor.role === 'DOCTOR' && Number(appointment.doctor_id) === actor.doctorId;

  if (!isOwningPatient && !isAssignedDoctor) {
    throw new ApiError(403, 'Access denied to notes for this appointment.');
  }

  const [rows] = await pool.execute(
    `${NOTE_SELECT} WHERE dn.appointment_id = ? ORDER BY dn.created_at ASC, dn.id ASC`,
    [appointmentId]
  );

  return rows.map(formatNote);
}

async function updateDoctorNote(actor, noteId, noteText) {
  if (actor.role !== 'DOCTOR') {
    throw new ApiError(403, 'Patients cannot edit doctor notes.');
  }

  const [rows] = await pool.execute('SELECT * FROM doctor_notes WHERE id = ? LIMIT 1', [noteId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Doctor note not found.');
  }

  const existing = rows[0];
  if (Number(existing.doctor_id) !== actor.doctorId) {
    throw new ApiError(403, 'Only the doctor who created this note can edit it.');
  }

  await pool.execute('UPDATE doctor_notes SET note = ? WHERE id = ? AND doctor_id = ?', [
    noteText,
    noteId,
    actor.doctorId,
  ]);

  const [updatedRows] = await pool.execute(`${NOTE_SELECT} WHERE dn.id = ? LIMIT 1`, [noteId]);
  return formatNote(updatedRows[0]);
}

async function deleteDoctorNote(actor, noteId) {
  if (actor.role !== 'DOCTOR') {
    throw new ApiError(403, 'Patients cannot delete doctor notes.');
  }

  const [rows] = await pool.execute(
    `SELECT dn.*, a.status AS appointment_status
     FROM doctor_notes dn
     INNER JOIN appointments a ON a.id = dn.appointment_id
     WHERE dn.id = ?
     LIMIT 1`,
    [noteId]
  );

  if (rows.length === 0) {
    throw new ApiError(404, 'Doctor note not found.');
  }

  const existing = rows[0];
  if (Number(existing.doctor_id) !== actor.doctorId) {
    throw new ApiError(403, 'Only the doctor who created this note can delete it.');
  }

  if (existing.appointment_status === 'COMPLETED') {
    const [countRows] = await pool.execute(
      'SELECT COUNT(*) AS cnt FROM doctor_notes WHERE appointment_id = ?',
      [existing.appointment_id]
    );
    if (Number(countRows[0].cnt) <= 1) {
      throw new ApiError(
        400,
        'Cannot delete the only note on a COMPLETED appointment.'
      );
    }
  }

  await pool.execute('DELETE FROM doctor_notes WHERE id = ? AND doctor_id = ?', [
    noteId,
    actor.doctorId,
  ]);

  return { deletedId: Number(noteId) };
}

module.exports = {
  createDoctorNote,
  listNotesForAppointment,
  updateDoctorNote,
  deleteDoctorNote,
};
