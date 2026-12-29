const asyncHandler = require('../../utils/asyncHandler');
const {
  createAppointment,
  listAppointmentsForActor,
  getAppointmentForActor,
  updateAppointmentStatus,
} = require('./appointments.service');

const requestAppointment = asyncHandler(async (req, res) => {
  const result = await createAppointment(req.user, req.body);
  res.status(201).json({
    success: true,
    message: 'Appointment requested successfully.',
    data: result,
  });
});

const listAppointments = asyncHandler(async (req, res) => {
  const result = await listAppointmentsForActor(req.user, req.query);
  res.status(200).json({
    success: true,
    data: result,
  });
});

const getAppointment = asyncHandler(async (req, res) => {
  const appointment = await getAppointmentForActor(req.user, req.params.appointmentId);
  res.status(200).json({
    success: true,
    data: { appointment },
  });
});

const changeAppointmentStatus = asyncHandler(async (req, res) => {
  const result = await updateAppointmentStatus(
    req.user,
    req.params.appointmentId,
    req.body.status
  );
  res.status(200).json({
    success: true,
    message: `Appointment status updated to ${req.body.status}.`,
    data: result,
  });
});

module.exports = {
  requestAppointment,
  listAppointments,
  getAppointment,
  changeAppointmentStatus,
};
