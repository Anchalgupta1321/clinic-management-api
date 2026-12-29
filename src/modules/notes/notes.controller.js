const asyncHandler = require('../../utils/asyncHandler');
const {
  createDoctorNote,
  listNotesForAppointment,
  updateDoctorNote,
  deleteDoctorNote,
} = require('./notes.service');

const addNote = asyncHandler(async (req, res) => {
  const note = await createDoctorNote(req.user, req.params.appointmentId, req.body.note);
  res.status(201).json({
    success: true,
    message: 'Doctor note added successfully.',
    data: { note },
  });
});

const getAppointmentNotes = asyncHandler(async (req, res) => {
  const notes = await listNotesForAppointment(req.user, req.params.appointmentId);
  res.status(200).json({
    success: true,
    data: { notes },
  });
});

const editNote = asyncHandler(async (req, res) => {
  const note = await updateDoctorNote(req.user, req.params.noteId, req.body.note);
  res.status(200).json({
    success: true,
    message: 'Doctor note updated successfully.',
    data: { note },
  });
});

const removeNote = asyncHandler(async (req, res) => {
  const result = await deleteDoctorNote(req.user, req.params.noteId);
  res.status(200).json({
    success: true,
    message: 'Doctor note deleted successfully.',
    data: result,
  });
});

module.exports = { addNote, getAppointmentNotes, editNote, removeNote };
