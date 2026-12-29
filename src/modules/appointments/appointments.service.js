const { pool } = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const {
  sendNewAppointmentEmail,
  sendAppointmentAcceptedEmail,
  sendAppointmentRejectedEmail,
} = require('../../services/email.service');

const VALID_TRANSITIONS = {
  REQUESTED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['COMPLETED'],
  REJECTED: [],
  COMPLETED: [],
};

function toMySqlDateTime(isoString) {
  return new Date(isoString).toISOString().slice(0, 19).replace('T', ' ');
}

function formatAppointment(row) {
  return {
    id: Number(row.id),
    patient_id: Number(row.patient_id),
    doctor_id: Number(row.doctor_id),
    appointment_date: row.appointment_date,
    reason: row.reason,
    status: row.status,
    notes_count: Number(row.notes_count || 0),
    patient: {
      id: Number(row.patient_id),
      name: row.patient_name,
      email: row.patient_email,
    },
    doctor: {
      id: Number(row.doctor_id),
      name: row.doctor_name,
      email: row.doctor_email,
      specialization: row.doctor_specialization,
    },
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const APPOINTMENT_SELECT = `
  SELECT
    a.id,
    a.patient_id,
    a.doctor_id,
    a.appointment_date,
    a.reason,
    a.status,
    a.created_at,
    a.updated_at,
    pu.name AS patient_name,
    pu.email AS patient_email,
    du.name AS doctor_name,
    du.email AS doctor_email,
    d.specialization AS doctor_specialization,
    (SELECT COUNT(*) FROM doctor_notes dn WHERE dn.appointment_id = a.id) AS notes_count
  FROM appointments a
  INNER JOIN patients p ON p.id = a.patient_id
  INNER JOIN users pu ON pu.id = p.user_id
  INNER JOIN doctors d ON d.id = a.doctor_id
  INNER JOIN users du ON du.id = d.user_id
`;

async function getRawAppointmentById(appointmentId) {
  const [rows] = await pool.execute(`${APPOINTMENT_SELECT} WHERE a.id = ? LIMIT 1`, [appointmentId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Appointment not found.');
  }
  return rows[0];
}

async function createAppointment(actor, { doctor_id, appointment_date, reason }) {
  const [doctorRows] = await pool.execute(
    `SELECT d.id, u.name, u.email, d.specialization
     FROM doctors d
     INNER JOIN users u ON u.id = d.user_id
     WHERE d.id = ?
     LIMIT 1`,
    [doctor_id]
  );

  if (doctorRows.length === 0) {
    throw new ApiError(404, 'Selected doctor not found.');
  }

  const doctor = doctorRows[0];
  const mysqlDateTime = toMySqlDateTime(appointment_date);

  const [result] = await pool.execute(
    `INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason, status)
     VALUES (?, ?, ?, ?, 'REQUESTED')`,
    [actor.patientId, doctor_id, mysqlDateTime, reason]
  );

  const appointmentId = Number(result.insertId);
  const appointment = formatAppointment(await getRawAppointmentById(appointmentId));

  // Notify doctor safely — email failure must never undo appointment creation
  const emailNotification = await sendNewAppointmentEmail({
    doctorEmail: doctor.email,
    doctorName: doctor.name,
    patientName: actor.name,
    appointmentDate: appointment_date,
    reason,
    appointmentId,
  });

  return { appointment, emailNotification };
}

async function listAppointmentsForActor(actor, { status, page = 1, limit = 20 }) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const conditions = [];
  const params = [];

  if (actor.role === 'PATIENT') {
    conditions.push('a.patient_id = ?');
    params.push(actor.patientId);
  } else if (actor.role === 'DOCTOR') {
    conditions.push('a.doctor_id = ?');
    params.push(actor.doctorId);
  }

  if (status) {
    conditions.push('a.status = ?');
    params.push(status);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [countRows] = await pool.execute(
    `SELECT COUNT(*) AS total FROM appointments a ${whereClause}`,
    params
  );
  const total = Number(countRows[0].total);

  const [rows] = await pool.query(
    `${APPOINTMENT_SELECT} ${whereClause} ORDER BY a.appointment_date DESC, a.id DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  return {
    appointments: rows.map(formatAppointment),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

async function getAppointmentForActor(actor, appointmentId) {
  const row = await getRawAppointmentById(appointmentId);
  const isOwningPatient = actor.role === 'PATIENT' && Number(row.patient_id) === actor.patientId;
  const isAssignedDoctor = actor.role === 'DOCTOR' && Number(row.doctor_id) === actor.doctorId;

  if (!isOwningPatient && !isAssignedDoctor) {
    throw new ApiError(403, 'Access denied to this appointment.');
  }

  return formatAppointment(row);
}

async function updateAppointmentStatus(actor, appointmentId, nextStatus) {
  if (actor.role !== 'DOCTOR') {
    throw new ApiError(403, 'Patients cannot change appointment statuses.');
  }

  const row = await getRawAppointmentById(appointmentId);

  if (Number(row.doctor_id) !== actor.doctorId) {
    throw new ApiError(403, 'Only the assigned doctor can update this appointment status.');
  }

  const currentStatus = row.status;
  const allowedNext = VALID_TRANSITIONS[currentStatus] || [];

  if (!allowedNext.includes(nextStatus)) {
    throw new ApiError(
      400,
      `Invalid status transition from ${currentStatus} to ${nextStatus}. Allowed transitions: ${
        allowedNext.length ? allowedNext.join(', ') : 'none'
      }.`
    );
  }

  if (nextStatus === 'COMPLETED') {
    const [noteRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt
       FROM doctor_notes
       WHERE appointment_id = ? AND doctor_id = ?`,
      [appointmentId, actor.doctorId]
    );
    if (Number(noteRows[0].cnt) === 0) {
      throw new ApiError(
        400,
        'An appointment can only be marked COMPLETED once the doctor has added at least one note.'
      );
    }
  }

  await pool.execute(
    'UPDATE appointments SET status = ? WHERE id = ? AND doctor_id = ?',
    [nextStatus, appointmentId, actor.doctorId]
  );

  const updated = formatAppointment(await getRawAppointmentById(appointmentId));

  // Send email notifications AFTER DB update — failures must never undo status update
  let emailNotification = { sent: false, skipped: true, reason: 'No email required for this status.' };

  if (nextStatus === 'ACCEPTED') {
    emailNotification = await sendAppointmentAcceptedEmail({
      patientEmail: row.patient_email,
      patientName: row.patient_name,
      doctorName: row.doctor_name,
      specialization: row.doctor_specialization,
      appointmentDate: row.appointment_date,
      appointmentId,
    });
  } else if (nextStatus === 'REJECTED') {
    emailNotification = await sendAppointmentRejectedEmail({
      patientEmail: row.patient_email,
      patientName: row.patient_name,
      doctorName: row.doctor_name,
      specialization: row.doctor_specialization,
      appointmentDate: row.appointment_date,
      appointmentId,
    });
  }

  return { appointment: updated, emailNotification };
}

module.exports = {
  createAppointment,
  listAppointmentsForActor,
  getAppointmentForActor,
  updateAppointmentStatus,
  getRawAppointmentById,
};
