process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-for-clinic-management-api';
process.env.EMAIL_ENABLED = 'true';
process.env.SMTP_HOST = 'smtp.invalid.local';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const request = require('supertest');
const nodemailer = require('nodemailer');

// Use an isolated temporary uploads directory for tests
const tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-test-uploads-'));
process.env.UPLOAD_DIR = tempUploadDir;

// Force nodemailer to fail so we explicitly verify email failure resilience
let emailAttempts = 0;
nodemailer.createTransport = () => ({
  sendMail: async () => {
    emailAttempts += 1;
    throw new Error('Simulated SMTP outage');
  },
});

const { pool } = require('../src/config/db');
const app = require('../src/app');

// ---- Lightweight in-memory mock implementing the MySQL pool contract ----
function createMockDb() {
  const db = {
    seq: { users: 1, patients: 1, doctors: 1, appointments: 1, reports: 1, notes: 1 },
    users: [],
    patients: [],
    doctors: [],
    appointments: [],
    reports: [],
    notes: [],
  };

  function joinAppointment(a) {
    const p = db.patients.find((x) => x.id === a.patient_id);
    const pu = db.users.find((x) => x.id === p.user_id);
    const d = db.doctors.find((x) => x.id === a.doctor_id);
    const du = db.users.find((x) => x.id === d.user_id);
    return {
      ...a,
      patient_name: pu.name,
      patient_email: pu.email,
      doctor_name: du.name,
      doctor_email: du.email,
      doctor_specialization: d.specialization,
      notes_count: db.notes.filter((n) => n.appointment_id === a.id).length,
    };
  }

  function joinNote(n) {
    const d = db.doctors.find((x) => x.id === n.doctor_id);
    const du = db.users.find((x) => x.id === d.user_id);
    return {
      ...n,
      doctor_name: du.name,
      doctor_specialization: d.specialization,
    };
  }

  async function execute(rawSql, params = []) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    // Users
    if (sql.startsWith('SELECT id FROM users WHERE email = ?')) {
      return [db.users.filter((u) => u.email === params[0]).map((u) => ({ id: u.id }))];
    }
    if (sql.startsWith('INSERT INTO users')) {
      const id = db.seq.users++;
      db.users.push({
        id,
        name: params[0],
        email: params[1],
        password_hash: params[2],
        role: params[3],
        created_at: new Date(),
      });
      return [{ insertId: id }];
    }
    if (sql.includes('FROM users u LEFT JOIN patients p ON p.user_id = u.id') && sql.includes('WHERE u.id = ?')) {
      const u = db.users.find((x) => x.id === Number(params[0]));
      if (!u) return [[]];
      const p = db.patients.find((x) => x.user_id === u.id);
      const d = db.doctors.find((x) => x.user_id === u.id);
      return [[{
        ...u,
        patient_id: p ? p.id : null,
        doctor_id: d ? d.id : null,
        specialization: d ? d.specialization : null,
      }]];
    }
    if (sql.includes('FROM users u LEFT JOIN patients p ON p.user_id = u.id') && sql.includes('WHERE u.email = ?')) {
      const u = db.users.find((x) => x.email === params[0]);
      if (!u) return [[]];
      const p = db.patients.find((x) => x.user_id === u.id);
      const d = db.doctors.find((x) => x.user_id === u.id);
      return [[{
        ...u,
        patient_id: p ? p.id : null,
        doctor_id: d ? d.id : null,
        specialization: d ? d.specialization : null,
      }]];
    }

    // Doctors
    if (sql.startsWith('INSERT INTO doctors')) {
      const id = db.seq.doctors++;
      db.doctors.push({ id, user_id: Number(params[0]), specialization: params[1], created_at: new Date() });
      return [{ insertId: id }];
    }
    if (sql.startsWith('SELECT COUNT(*) AS total FROM doctors d')) {
      let rows = db.doctors.slice();
      if (sql.includes('LIKE ?')) {
        const term = params[0].replace(/%/g, '').toLowerCase();
        rows = rows.filter((d) => d.specialization.toLowerCase().includes(term));
      }
      return [[{ total: rows.length }]];
    }
    if (sql.includes('FROM doctors d INNER JOIN users u ON u.id = d.user_id') && sql.includes('LIMIT ? OFFSET ?')) {
      let rows = db.doctors.slice();
      let idx = 0;
      if (sql.includes('LIKE ?')) {
        const term = params[idx++].replace(/%/g, '').toLowerCase();
        rows = rows.filter((d) => d.specialization.toLowerCase().includes(term));
      }
      const limit = Number(params[idx++]);
      const offset = Number(params[idx]);
      const mapped = rows.slice(offset, offset + limit).map((d) => {
        const u = db.users.find((x) => x.id === d.user_id);
        return { id: d.id, userId: d.user_id, name: u.name, specialization: d.specialization, createdAt: d.created_at };
      });
      return [mapped];
    }
    if (sql.includes('FROM doctors d INNER JOIN users u ON u.id = d.user_id WHERE d.id = ?')) {
      const d = db.doctors.find((x) => x.id === Number(params[0]));
      if (!d) return [[]];
      const u = db.users.find((x) => x.id === d.user_id);
      return [[{ id: d.id, user_id: d.user_id, userId: d.user_id, name: u.name, email: u.email, specialization: d.specialization, createdAt: d.created_at }]];
    }

    // Patients
    if (sql.startsWith('INSERT INTO patients')) {
      const id = db.seq.patients++;
      db.patients.push({
        id,
        user_id: Number(params[0]),
        date_of_birth: params[1],
        blood_group: params[2],
        allergies: params[3],
        updated_at: new Date(),
      });
      return [{ insertId: id }];
    }
    if (sql.includes('FROM patients p INNER JOIN users u ON u.id = p.user_id WHERE p.id = ?')) {
      const p = db.patients.find((x) => x.id === Number(params[0]));
      if (!p) return [[]];
      const u = db.users.find((x) => x.id === p.user_id);
      return [[{ ...p, name: u.name, email: u.email }]];
    }
    if (sql.startsWith('UPDATE patients SET')) {
      const patientId = Number(params[params.length - 1]);
      const p = db.patients.find((x) => x.id === patientId);
      const setClause = sql.slice('UPDATE patients SET '.length, sql.indexOf(' WHERE '));
      const parts = setClause.split(',').map((s) => s.trim().split(' = ')[0]);
      parts.forEach((col, i) => {
        p[col] = params[i];
      });
      p.updated_at = new Date();
      return [{ affectedRows: 1 }];
    }

    // Access check
    if (sql.includes("FROM appointments WHERE doctor_id = ? AND patient_id = ? AND status IN ('ACCEPTED', 'COMPLETED')")) {
      const found = db.appointments.some(
        (a) =>
          a.doctor_id === Number(params[0]) &&
          a.patient_id === Number(params[1]) &&
          ['ACCEPTED', 'COMPLETED'].includes(a.status)
      );
      return [found ? [{ 1: 1 }] : []];
    }

    // Appointments
    if (sql.startsWith('INSERT INTO appointments')) {
      const id = db.seq.appointments++;
      db.appointments.push({
        id,
        patient_id: Number(params[0]),
        doctor_id: Number(params[1]),
        appointment_date: params[2],
        reason: params[3],
        status: 'REQUESTED',
        created_at: new Date(),
        updated_at: new Date(),
      });
      return [{ insertId: id }];
    }
    if (sql.includes('FROM appointments a') && sql.includes('WHERE a.id = ? LIMIT 1')) {
      const a = db.appointments.find((x) => x.id === Number(params[0]));
      return [a ? [joinAppointment(a)] : []];
    }
    if (sql.startsWith('SELECT * FROM appointments WHERE id = ?')) {
      const a = db.appointments.find((x) => x.id === Number(params[0]));
      return [a ? [a] : []];
    }
    if (sql.startsWith('SELECT COUNT(*) AS total FROM appointments a')) {
      let rows = db.appointments.slice();
      let idx = 0;
      if (sql.includes('a.patient_id = ?')) rows = rows.filter((a) => a.patient_id === Number(params[idx++]));
      if (sql.includes('a.doctor_id = ?')) rows = rows.filter((a) => a.doctor_id === Number(params[idx++]));
      if (sql.includes('a.status = ?')) rows = rows.filter((a) => a.status === params[idx++]);
      return [[{ total: rows.length }]];
    }
    if (sql.includes('FROM appointments a') && sql.includes('LIMIT ? OFFSET ?')) {
      let rows = db.appointments.slice();
      let idx = 0;
      if (sql.includes('a.patient_id = ?')) rows = rows.filter((a) => a.patient_id === Number(params[idx++]));
      if (sql.includes('a.doctor_id = ?')) rows = rows.filter((a) => a.doctor_id === Number(params[idx++]));
      if (sql.includes('a.status = ?')) rows = rows.filter((a) => a.status === params[idx++]);
      const limit = Number(params[idx++]);
      const offset = Number(params[idx]);
      return [rows.slice(offset, offset + limit).map(joinAppointment)];
    }
    if (sql.startsWith('UPDATE appointments SET status = ?')) {
      const a = db.appointments.find((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[2]));
      if (a) {
        a.status = params[0];
        a.updated_at = new Date();
      }
      return [{ affectedRows: a ? 1 : 0 }];
    }

    // Doctor notes
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM doctor_notes WHERE appointment_id = ? AND doctor_id = ?')) {
      const cnt = db.notes.filter(
        (n) => n.appointment_id === Number(params[0]) && n.doctor_id === Number(params[1])
      ).length;
      return [[{ cnt }]];
    }
    if (sql.startsWith('SELECT COUNT(*) AS cnt FROM doctor_notes WHERE appointment_id = ?')) {
      const cnt = db.notes.filter((n) => n.appointment_id === Number(params[0])).length;
      return [[{ cnt }]];
    }
    if (sql.startsWith('INSERT INTO doctor_notes')) {
      const id = db.seq.notes++;
      db.notes.push({
        id,
        appointment_id: Number(params[0]),
        doctor_id: Number(params[1]),
        note: params[2],
        created_at: new Date(),
        updated_at: new Date(),
      });
      return [{ insertId: id }];
    }
    if (sql.includes('FROM doctor_notes dn') && sql.includes('WHERE dn.id = ? LIMIT 1') && !sql.includes('appointment_status')) {
      const n = db.notes.find((x) => x.id === Number(params[0]));
      return [n ? [joinNote(n)] : []];
    }
    if (sql.includes('FROM doctor_notes dn') && sql.includes('WHERE dn.appointment_id = ?')) {
      const rows = db.notes.filter((n) => n.appointment_id === Number(params[0])).map(joinNote);
      return [rows];
    }
    if (sql.startsWith('SELECT * FROM doctor_notes WHERE id = ?')) {
      const n = db.notes.find((x) => x.id === Number(params[0]));
      return [n ? [n] : []];
    }
    if (sql.includes('a.status AS appointment_status FROM doctor_notes dn')) {
      const n = db.notes.find((x) => x.id === Number(params[0]));
      if (!n) return [[]];
      const a = db.appointments.find((x) => x.id === n.appointment_id);
      return [[{ ...n, appointment_status: a.status }]];
    }
    if (sql.startsWith('UPDATE doctor_notes SET note = ?')) {
      const n = db.notes.find((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[2]));
      if (n) {
        n.note = params[0];
        n.updated_at = new Date();
      }
      return [{ affectedRows: n ? 1 : 0 }];
    }
    if (sql.startsWith('DELETE FROM doctor_notes WHERE id = ?')) {
      const idx = db.notes.findIndex((x) => x.id === Number(params[0]) && x.doctor_id === Number(params[1]));
      if (idx !== -1) db.notes.splice(idx, 1);
      return [{ affectedRows: idx !== -1 ? 1 : 0 }];
    }

    // Medical reports
    if (sql.startsWith('INSERT INTO medical_reports')) {
      const id = db.seq.reports++;
      db.reports.push({
        id,
        patient_id: Number(params[0]),
        title: params[1],
        original_filename: params[2],
        stored_filename: params[3],
        mime_type: params[4],
        file_size: Number(params[5]),
        uploaded_at: new Date(),
      });
      return [{ insertId: id }];
    }
    if (sql.startsWith('SELECT * FROM medical_reports WHERE id = ?')) {
      const r = db.reports.find((x) => x.id === Number(params[0]));
      return [r ? [r] : []];
    }
    if (sql.startsWith('SELECT * FROM medical_reports WHERE patient_id = ?')) {
      return [db.reports.filter((x) => x.patient_id === Number(params[0]))];
    }
    if (sql.startsWith('DELETE FROM medical_reports WHERE id = ?')) {
      const idx = db.reports.findIndex((x) => x.id === Number(params[0]) && x.patient_id === Number(params[1]));
      if (idx !== -1) db.reports.splice(idx, 1);
      return [{ affectedRows: idx !== -1 ? 1 : 0 }];
    }

    throw new Error(`Unhandled mock SQL query: ${sql}`);
  }

  return {
    db,
    execute,
    query: execute,
    async getConnection() {
      return {
        execute,
        query: execute,
        async ping() {},
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };
}

const mock = createMockDb();
pool.execute = mock.execute;
pool.query = mock.query;
pool.getConnection = mock.getConnection;

test.after(() => {
  fs.rmSync(tempUploadDir, { recursive: true, force: true });
});

test('full clinic management workflow & access control rules', async () => {
  // 1. Health check works
  const health = await request(app).get('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.database, 'connected');

  // 2. Doctor registration requires specialization
  const badDoc = await request(app).post('/api/auth/register').send({
    name: 'Dr. Missing Spec',
    email: 'nospec@clinic.local',
    password: 'Password@123',
    role: 'DOCTOR',
  });
  assert.equal(badDoc.status, 400);

  // 3. Register two doctors & one patient
  const doc1Res = await request(app).post('/api/auth/register').send({
    name: 'Dr. Ananya Sharma',
    email: 'ananya@clinic.local',
    password: 'Password@123',
    role: 'DOCTOR',
    specialization: 'Cardiology',
  });
  assert.equal(doc1Res.status, 201);
  const doctor1Token = doc1Res.body.data.token;
  const doctor1Id = doc1Res.body.data.user.doctorId;

  const doc2Res = await request(app).post('/api/auth/register').send({
    name: 'Dr. Rohan Mehta',
    email: 'rohan@clinic.local',
    password: 'Password@123',
    role: 'DOCTOR',
    specialization: 'Dermatology',
  });
  assert.equal(doc2Res.status, 201);
  const doctor2Token = doc2Res.body.data.token;

  const patRes = await request(app).post('/api/auth/register').send({
    name: 'Priya Nair',
    email: 'priya@clinic.local',
    password: 'Password@123',
    role: 'PATIENT',
  });
  assert.equal(patRes.status, 201);
  const patientToken = patRes.body.data.token;
  const patientId = patRes.body.data.user.patientId;

  // 4. Duplicate email rejected
  const dupRes = await request(app).post('/api/auth/register').send({
    name: 'Priya Duplicate',
    email: 'priya@clinic.local',
    password: 'Password@123',
    role: 'PATIENT',
  });
  assert.equal(dupRes.status, 409);

  // 5. Login verifies credentials
  const badLogin = await request(app).post('/api/auth/login').send({
    email: 'priya@clinic.local',
    password: 'WrongPassword',
  });
  assert.equal(badLogin.status, 401);

  const okLogin = await request(app).post('/api/auth/login').send({
    email: 'priya@clinic.local',
    password: 'Password@123',
  });
  assert.equal(okLogin.status, 200);
  assert.ok(okLogin.body.data.token);

  // 6. Search doctors by specialization (case-insensitive partial)
  const searchRes = await request(app).get('/api/doctors?specialization=cardio');
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.body.data.doctors.length, 1);
  assert.equal(searchRes.body.data.doctors[0].specialization, 'Cardiology');

  // 7. Patient updates own profile
  const updateProfile = await request(app)
    .put('/api/patients/me')
    .set('Authorization', `Bearer ${patientToken}`)
    .send({
      date_of_birth: '1996-05-14',
      blood_group: 'O+',
      allergies: 'Penicillin',
    });
  assert.equal(updateProfile.status, 200);
  assert.equal(updateProfile.body.data.patient.blood_group, 'O+');

  // 8. Doctor CANNOT view patient profile without ACCEPTED/COMPLETED appointment
  const deniedProfile = await request(app)
    .get(`/api/patients/${patientId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(deniedProfile.status, 403);

  // 9. Patient requests appointment (simulated email failure MUST NOT fail request)
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const apptRes = await request(app)
    .post('/api/appointments')
    .set('Authorization', `Bearer ${patientToken}`)
    .send({
      doctor_id: doctor1Id,
      appointment_date: futureDate,
      reason: 'Routine cardiac evaluation',
    });
  assert.equal(apptRes.status, 201);
  assert.equal(apptRes.body.data.appointment.status, 'REQUESTED');
  assert.equal(apptRes.body.data.emailNotification.sent, false);
  const appointmentId = apptRes.body.data.appointment.id;

  // Still cannot view patient profile while status is REQUESTED
  const stillDenied = await request(app)
    .get(`/api/patients/${patientId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(stillDenied.status, 403);

  // 10. Patient cannot change appointment status
  const patientStatusAttempt = await request(app)
    .patch(`/api/appointments/${appointmentId}/status`)
    .set('Authorization', `Bearer ${patientToken}`)
    .send({ status: 'ACCEPTED' });
  assert.equal(patientStatusAttempt.status, 403);

  // 11. Unassigned doctor cannot change appointment status
  const otherDocStatusAttempt = await request(app)
    .patch(`/api/appointments/${appointmentId}/status`)
    .set('Authorization', `Bearer ${doctor2Token}`)
    .send({ status: 'ACCEPTED' });
  assert.equal(otherDocStatusAttempt.status, 403);

  // 12. Assigned doctor accepts appointment (email fails, status MUST STILL be ACCEPTED)
  const acceptRes = await request(app)
    .patch(`/api/appointments/${appointmentId}/status`)
    .set('Authorization', `Bearer ${doctor1Token}`)
    .send({ status: 'ACCEPTED' });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.body.data.appointment.status, 'ACCEPTED');
  assert.equal(acceptRes.body.data.emailNotification.sent, false);
  assert.ok(emailAttempts >= 2);

  // 13. Now assigned doctor CAN view patient profile; unassigned doctor still CANNOT
  const allowedProfile = await request(app)
    .get(`/api/patients/${patientId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(allowedProfile.status, 200);
  assert.equal(allowedProfile.body.data.patient.allergies, 'Penicillin');

  const doc2StillDenied = await request(app)
    .get(`/api/patients/${patientId}`)
    .set('Authorization', `Bearer ${doctor2Token}`);
  assert.equal(doc2StillDenied.status, 403);

  // 14. Cannot mark COMPLETED before adding doctor note
  const earlyComplete = await request(app)
    .patch(`/api/appointments/${appointmentId}/status`)
    .set('Authorization', `Bearer ${doctor1Token}`)
    .send({ status: 'COMPLETED' });
  assert.equal(earlyComplete.status, 400);

  // 15. Assigned doctor adds note; patient reads it; patient CANNOT edit/delete it
  const noteRes = await request(app)
    .post(`/api/appointments/${appointmentId}/notes`)
    .set('Authorization', `Bearer ${doctor1Token}`)
    .send({ note: 'ECG normal. Follow-up in 3 months.' });
  assert.equal(noteRes.status, 201);
  const noteId = noteRes.body.data.note.id;

  const readNotes = await request(app)
    .get(`/api/appointments/${appointmentId}/notes`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(readNotes.status, 200);
  assert.equal(readNotes.body.data.notes.length, 1);

  const patEditNote = await request(app)
    .put(`/api/notes/${noteId}`)
    .set('Authorization', `Bearer ${patientToken}`)
    .send({ note: 'Hacked' });
  assert.equal(patEditNote.status, 403);

  const patDelNote = await request(app)
    .delete(`/api/notes/${noteId}`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(patDelNote.status, 403);

  // 16. Now doctor CAN mark appointment COMPLETED
  const completeRes = await request(app)
    .patch(`/api/appointments/${appointmentId}/status`)
    .set('Authorization', `Bearer ${doctor1Token}`)
    .send({ status: 'COMPLETED' });
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.body.data.appointment.status, 'COMPLETED');

  // Cannot delete the only note of a COMPLETED appointment
  const delLastNote = await request(app)
    .delete(`/api/notes/${noteId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(delLastNote.status, 400);

  // 17. Medical Reports: reject spoofed PDF (wrong magic bytes)
  const spoofRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Spoofed File')
    .attach('file', Buffer.from('not a real pdf'), { filename: 'fake.pdf', contentType: 'application/pdf' });
  assert.equal(spoofRes.status, 400);
  assert.equal(fs.readdirSync(tempUploadDir).length, 0, 'Spoofed upload must be deleted from disk');

  // 18. Medical Reports: upload valid PDF, require title, list, download, delete removes file
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
  const missingTitle = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .attach('file', validPdf, { filename: 'lab.pdf', contentType: 'application/pdf' });
  assert.equal(missingTitle.status, 400);
  assert.equal(fs.readdirSync(tempUploadDir).length, 0, 'File without title must be cleaned up');

  const uploadRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Blood Test Report')
    .attach('file', validPdf, { filename: 'blood-test.pdf', contentType: 'application/pdf' });
  assert.equal(uploadRes.status, 201);
  const reportId = uploadRes.body.data.report.id;
  assert.equal(fs.readdirSync(tempUploadDir).length, 1);

  const listRep = await request(app)
    .get('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(listRep.status, 200);
  assert.equal(listRep.body.data.reports.length, 1);

  // Authorized doctor can list & download; unassigned doctor cannot
  const docListRep = await request(app)
    .get(`/api/reports?patientId=${patientId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(docListRep.status, 200);
  assert.equal(docListRep.body.data.reports.length, 1);

  const doc2ListRep = await request(app)
    .get(`/api/reports?patientId=${patientId}`)
    .set('Authorization', `Bearer ${doctor2Token}`);
  assert.equal(doc2ListRep.status, 403);

  const downloadRep = await request(app)
    .get(`/api/reports/${reportId}/download`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(downloadRep.status, 200);
  assert.deepEqual(Buffer.from(downloadRep.body), validPdf);

  // Doctor cannot delete a patient's report
  const docDeleteRep = await request(app)
    .delete(`/api/reports/${reportId}`)
    .set('Authorization', `Bearer ${doctor1Token}`);
  assert.equal(docDeleteRep.status, 403);

  // Patient deletes report and stored file
  const deleteRep = await request(app)
    .delete(`/api/reports/${reportId}`)
    .set('Authorization', `Bearer ${patientToken}`);
  assert.equal(deleteRep.status, 200);
  assert.equal(fs.readdirSync(tempUploadDir).length, 0, 'Deleted report file must be removed from disk');

  // 18b. Medical Reports: reject disallowed extension, >5 MB file, and multiple files at once
  const txtRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Invalid Text File')
    .attach('file', Buffer.from('hello world'), { filename: 'notes.txt', contentType: 'text/plain' });
  assert.equal(txtRes.status, 400);

  const oversizedPdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n'),
    Buffer.alloc(5 * 1024 * 1024 + 1024, 0x41),
  ]);
  const tooBigRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Too Large Report')
    .attach('file', oversizedPdf, { filename: 'huge.pdf', contentType: 'application/pdf' });
  assert.equal(tooBigRes.status, 400);
  assert.match(tooBigRes.body.message, /5 MB/);

  const multiFileRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Two Files')
    .attach('file', validPdf, { filename: 'a.pdf', contentType: 'application/pdf' })
    .attach('file', validPdf, { filename: 'b.pdf', contentType: 'application/pdf' });
  assert.equal(multiFileRes.status, 400);
  assert.equal(fs.readdirSync(tempUploadDir).length, 0, 'Rejected uploads must leave zero files on disk');

  // 18c. Medical Reports: accept valid JPG and PNG uploads
  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const jpgRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'X-Ray JPEG')
    .attach('file', validJpeg, { filename: 'xray.jpg', contentType: 'image/jpeg' });
  assert.equal(jpgRes.status, 201);

  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const pngRes = await request(app)
    .post('/api/reports')
    .set('Authorization', `Bearer ${patientToken}`)
    .field('title', 'Scan PNG')
    .attach('file', validPng, { filename: 'scan.png', contentType: 'image/png' });
  assert.equal(pngRes.status, 201);

  // Clean up JPG & PNG via delete API
  assert.equal((await request(app).delete(`/api/reports/${jpgRes.body.data.report.id}`).set('Authorization', `Bearer ${patientToken}`)).status, 200);
  assert.equal((await request(app).delete(`/api/reports/${pngRes.body.data.report.id}`).set('Authorization', `Bearer ${patientToken}`)).status, 200);
  assert.equal(fs.readdirSync(tempUploadDir).length, 0);

  // 19. Rejection flow, invalid transitions, and doctor profile remains blocked
  const appt2Res = await request(app)
    .post('/api/appointments')
    .set('Authorization', `Bearer ${patientToken}`)
    .send({
      doctor_id: doc2Res.body.data.user.doctorId,
      appointment_date: futureDate,
      reason: 'Skin rash follow-up',
    });
  assert.equal(appt2Res.status, 201);
  const appt2Id = appt2Res.body.data.appointment.id;

  // Cannot add note while REQUESTED
  const earlyNote = await request(app)
    .post(`/api/appointments/${appt2Id}/notes`)
    .set('Authorization', `Bearer ${doctor2Token}`)
    .send({ note: 'Premature note' });
  assert.equal(earlyNote.status, 400);

  // Doctor 2 rejects (email outage must not break rejection!)
  const rejectRes = await request(app)
    .patch(`/api/appointments/${appt2Id}/status`)
    .set('Authorization', `Bearer ${doctor2Token}`)
    .send({ status: 'REJECTED' });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.body.data.appointment.status, 'REJECTED');
  assert.equal(rejectRes.body.data.emailNotification.sent, false);

  // Invalid transition REJECTED -> ACCEPTED
  const reopenRes = await request(app)
    .patch(`/api/appointments/${appt2Id}/status`)
    .set('Authorization', `Bearer ${doctor2Token}`)
    .send({ status: 'ACCEPTED' });
  assert.equal(reopenRes.status, 400);

  // Doctor 2 still cannot view patient profile (only REJECTED appointment)
  const deniedAfterReject = await request(app)
    .get(`/api/patients/${patientId}`)
    .set('Authorization', `Bearer ${doctor2Token}`);
  assert.equal(deniedAfterReject.status, 403);

  // Invalid blood group & future date_of_birth rejected
  const badBlood = await request(app)
    .put('/api/patients/me')
    .set('Authorization', `Bearer ${patientToken}`)
    .send({ blood_group: 'Z+' });
  assert.equal(badBlood.status, 400);

  const badDob = await request(app)
    .put('/api/patients/me')
    .set('Authorization', `Bearer ${patientToken}`)
    .send({ date_of_birth: '2099-01-01' });
  assert.equal(badDob.status, 400);

  // 20. Swagger endpoints serve YAML & UI without strict CSP blocking UI
  const swaggerYaml = await request(app).get('/swagger.yaml');
  assert.equal(swaggerYaml.status, 200);
  assert.match(swaggerYaml.text, /openapi: 3\.0\.3/);

  const swaggerUiRes = await request(app).get('/api-docs/');
  assert.equal(swaggerUiRes.status, 200);
  assert.equal(swaggerUiRes.headers['content-security-policy'], undefined);
  assert.match(swaggerUiRes.text, /swagger-ui/i);
});

test('seed.sql password hash matches documented Password@123', () => {
  const bcrypt = require('bcryptjs');
  const seedSql = fs.readFileSync(path.resolve(__dirname, '../database/seed.sql'), 'utf8');
  const hashes = seedSql.match(/\$2[ab]\$\d{2}\$[./A-Za-z0-9]{53}/g) || [];
  assert.ok(hashes.length >= 3, 'Expected at least 3 bcrypt hashes in seed.sql');
  for (const hash of hashes) {
    assert.equal(bcrypt.compareSync('Password@123', hash), true);
  }
});

test('schema.sql defines all 6 required tables', () => {
  const schemaSql = fs.readFileSync(path.resolve(__dirname, '../database/schema.sql'), 'utf8');
  for (const table of ['users', 'patients', 'doctors', 'appointments', 'medical_reports', 'doctor_notes']) {
    assert.match(schemaSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
  }
});
