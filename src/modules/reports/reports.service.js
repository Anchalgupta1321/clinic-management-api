const path = require('path');
const fs = require('fs');
const { pool } = require('../../config/db');
const { env } = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { doctorHasPatientAccess } = require('../../services/access.service');
const { removeFileIfExists } = require('../../middleware/upload');

function formatReport(row) {
  return {
    id: Number(row.id),
    patient_id: Number(row.patient_id),
    title: row.title,
    original_filename: row.original_filename,
    mime_type: row.mime_type,
    file_size: Number(row.file_size),
    uploaded_at: row.uploaded_at,
  };
}

function resolveSafeReportPath(storedFilename) {
  const uploadsRoot = path.resolve(env.uploads.dir);
  const fullPath = path.resolve(uploadsRoot, path.basename(storedFilename));
  if (!fullPath.startsWith(`${uploadsRoot}${path.sep}`) && fullPath !== uploadsRoot) {
    throw new ApiError(400, 'Invalid report file path.');
  }
  return fullPath;
}

async function createMedicalReport(actor, { title, file }) {
  const cleanTitle = typeof title === 'string' ? title.trim() : '';

  if (!file) {
    throw new ApiError(400, 'A report file is required (PDF, JPG/JPEG, or PNG, max 5 MB).');
  }

  if (!cleanTitle || cleanTitle.length > 200) {
    await removeFileIfExists(file.path);
    throw new ApiError(400, 'A report title (1 to 200 characters) is required.');
  }

  try {
    const [result] = await pool.execute(
      `INSERT INTO medical_reports
         (patient_id, title, original_filename, stored_filename, mime_type, file_size)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        actor.patientId,
        cleanTitle,
        path.basename(file.originalname || file.filename).slice(0, 255),
        file.filename,
        file.mimetype.toLowerCase(),
        file.size,
      ]
    );

    const [rows] = await pool.execute('SELECT * FROM medical_reports WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    return formatReport(rows[0]);
  } catch (err) {
    await removeFileIfExists(file.path);
    throw err;
  }
}

async function listMedicalReportsForActor(actor, { patientId } = {}) {
  let targetPatientId;

  if (actor.role === 'PATIENT') {
    if (patientId && Number(patientId) !== actor.patientId) {
      throw new ApiError(403, 'You can only list your own medical reports.');
    }
    targetPatientId = actor.patientId;
  } else if (actor.role === 'DOCTOR') {
    if (!patientId) {
      throw new ApiError(400, 'Doctors must specify a patientId query parameter.');
    }
    const allowed = await doctorHasPatientAccess(actor.doctorId, patientId);
    if (!allowed) {
      throw new ApiError(
        403,
        'Access denied. You can only view reports for patients with an ACCEPTED or COMPLETED appointment.'
      );
    }
    targetPatientId = Number(patientId);
  } else {
    throw new ApiError(403, 'Access denied.');
  }

  const [rows] = await pool.execute(
    `SELECT *
     FROM medical_reports
     WHERE patient_id = ?
     ORDER BY uploaded_at DESC, id DESC`,
    [targetPatientId]
  );

  return rows.map(formatReport);
}

async function getReportForDownload(actor, reportId) {
  const [rows] = await pool.execute('SELECT * FROM medical_reports WHERE id = ? LIMIT 1', [reportId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Medical report not found.');
  }

  const report = rows[0];
  const ownerPatientId = Number(report.patient_id);

  if (actor.role === 'PATIENT') {
    if (actor.patientId !== ownerPatientId) {
      throw new ApiError(403, 'You can only download your own medical reports.');
    }
  } else if (actor.role === 'DOCTOR') {
    const allowed = await doctorHasPatientAccess(actor.doctorId, ownerPatientId);
    if (!allowed) {
      throw new ApiError(
        403,
        'Access denied. You can only download reports for patients with an ACCEPTED or COMPLETED appointment.'
      );
    }
  } else {
    throw new ApiError(403, 'Access denied.');
  }

  const filePath = resolveSafeReportPath(report.stored_filename);
  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, 'Stored report file is missing from the server.');
  }

  return {
    filePath,
    downloadName: report.original_filename,
    mimeType: report.mime_type,
  };
}

async function deleteMedicalReport(actor, reportId) {
  if (actor.role !== 'PATIENT') {
    throw new ApiError(403, 'Only the patient who owns this report can delete it.');
  }

  const [rows] = await pool.execute('SELECT * FROM medical_reports WHERE id = ? LIMIT 1', [reportId]);
  if (rows.length === 0) {
    throw new ApiError(404, 'Medical report not found.');
  }

  const report = rows[0];
  if (Number(report.patient_id) !== actor.patientId) {
    throw new ApiError(403, 'You can only delete your own medical reports.');
  }

  const filePath = resolveSafeReportPath(report.stored_filename);
  await pool.execute('DELETE FROM medical_reports WHERE id = ? AND patient_id = ?', [
    reportId,
    actor.patientId,
  ]);
  await removeFileIfExists(filePath);

  return { deletedId: Number(reportId) };
}

module.exports = {
  createMedicalReport,
  listMedicalReportsForActor,
  getReportForDownload,
  deleteMedicalReport,
};
