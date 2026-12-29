const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const {
  createAppointmentSchema,
  listAppointmentsSchema,
  appointmentIdParamSchema,
  updateAppointmentStatusSchema,
} = require('./appointments.validation');
const {
  requestAppointment,
  listAppointments,
  getAppointment,
  changeAppointmentStatus,
} = require('./appointments.controller');
const { createNoteSchema } = require('../notes/notes.validation');
const { addNote, getAppointmentNotes } = require('../notes/notes.controller');

const router = express.Router();

router.use(authenticate);

router.post('/', authorizeRoles('PATIENT'), validate(createAppointmentSchema), requestAppointment);
router.get('/', validate(listAppointmentsSchema), listAppointments);
router.get('/:appointmentId', validate(appointmentIdParamSchema), getAppointment);
router.patch(
  '/:appointmentId/status',
  authorizeRoles('DOCTOR'),
  validate(updateAppointmentStatusSchema),
  changeAppointmentStatus
);

// Doctor notes scoped to an appointment
router.post(
  '/:appointmentId/notes',
  authorizeRoles('DOCTOR'),
  validate(createNoteSchema),
  addNote
);
router.get('/:appointmentId/notes', validate(appointmentIdParamSchema), getAppointmentNotes);

module.exports = router;
