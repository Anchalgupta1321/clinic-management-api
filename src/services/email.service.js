const nodemailer = require('nodemailer');
const { env } = require('../config/env');

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  if (!env.email.enabled || !env.email.host) {
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    host: env.email.host,
    port: env.email.port,
    secure: env.email.secure,
    auth: env.email.user
      ? {
          user: env.email.user,
          pass: env.email.pass,
        }
      : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 5000,
  });

  return cachedTransporter;
}

/**
 * Sends an email notification safely.
 * Never throws: returns { sent: boolean, error?: string, skipped?: boolean }
 * so email delivery failures never undo appointment operations.
 */
async function sendEmailSafely({ to, subject, text, html }) {
  try {
    const transporter = getTransporter();
    if (!transporter) {
      if (!env.isTest) {
        console.log(`[EMAIL:SKIPPED] To: ${to} | Subject: ${subject}`);
      }
      return { sent: false, skipped: true, reason: 'Email transport is disabled or not configured.' };
    }

    const info = await transporter.sendMail({
      from: env.email.from,
      to,
      subject,
      text,
      html,
    });

    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[EMAIL:FAILED] To: ${to} | Subject: ${subject} | Error: ${err.message}`);
    return { sent: false, error: err.message };
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendNewAppointmentEmail({ doctorEmail, doctorName, patientName, appointmentDate, reason, appointmentId }) {
  const formattedDate = new Date(appointmentDate).toUTCString();
  return sendEmailSafely({
    to: doctorEmail,
    subject: `New Appointment Request (#${appointmentId})`,
    text: `Hello Dr. ${doctorName},\n\nYou have a new appointment request from ${patientName}.\nDate: ${formattedDate}\nReason: ${reason}\n\nPlease log in to accept or reject this request.`,
    html: `<p>Hello Dr. ${escapeHtml(doctorName)},</p><p>You have a new appointment request from <strong>${escapeHtml(patientName)}</strong>.</p><ul><li><strong>Appointment ID:</strong> #${escapeHtml(appointmentId)}</li><li><strong>Date:</strong> ${escapeHtml(formattedDate)}</li><li><strong>Reason:</strong> ${escapeHtml(reason)}</li></ul><p>Please log in to accept or reject this request.</p>`,
  });
}

async function sendAppointmentAcceptedEmail({ patientEmail, patientName, doctorName, specialization, appointmentDate, appointmentId }) {
  const formattedDate = new Date(appointmentDate).toUTCString();
  return sendEmailSafely({
    to: patientEmail,
    subject: `Appointment Accepted (#${appointmentId})`,
    text: `Hello ${patientName},\n\nYour appointment (#${appointmentId}) with Dr. ${doctorName} (${specialization}) on ${formattedDate} has been ACCEPTED.\n\nRegards,\nClinic Management Team`,
    html: `<p>Hello ${escapeHtml(patientName)},</p><p>Your appointment (<strong>#${escapeHtml(appointmentId)}</strong>) with <strong>Dr. ${escapeHtml(doctorName)}</strong> (${escapeHtml(specialization)}) scheduled for <strong>${escapeHtml(formattedDate)}</strong> has been <span style="color:green;font-weight:bold;">ACCEPTED</span>.</p>`,
  });
}

async function sendAppointmentRejectedEmail({ patientEmail, patientName, doctorName, specialization, appointmentDate, appointmentId }) {
  const formattedDate = new Date(appointmentDate).toUTCString();
  return sendEmailSafely({
    to: patientEmail,
    subject: `Appointment Rejected (#${appointmentId})`,
    text: `Hello ${patientName},\n\nWe regret to inform you that your appointment (#${appointmentId}) with Dr. ${doctorName} (${specialization}) scheduled for ${formattedDate} has been REJECTED.\n\nYou may request a different time slot or another doctor.`,
    html: `<p>Hello ${escapeHtml(patientName)},</p><p>Your appointment (<strong>#${escapeHtml(appointmentId)}</strong>) with <strong>Dr. ${escapeHtml(doctorName)}</strong> (${escapeHtml(specialization)}) scheduled for <strong>${escapeHtml(formattedDate)}</strong> has been <span style="color:red;font-weight:bold;">REJECTED</span>.</p><p>You may request another time slot or doctor.</p>`,
  });
}

module.exports = {
  sendEmailSafely,
  sendNewAppointmentEmail,
  sendAppointmentAcceptedEmail,
  sendAppointmentRejectedEmail,
};
