const asyncHandler = require('../../utils/asyncHandler');
const { getPatientById, updatePatientProfile, getPatientProfileForActor } = require('./patients.service');

const getMyProfile = asyncHandler(async (req, res) => {
  const patient = await getPatientById(req.user.patientId);
  res.status(200).json({
    success: true,
    data: { patient },
  });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const patient = await updatePatientProfile(req.user.patientId, req.body);
  res.status(200).json({
    success: true,
    message: 'Patient profile updated successfully.',
    data: { patient },
  });
});

const getPatientProfile = asyncHandler(async (req, res) => {
  const patient = await getPatientProfileForActor(req.user, req.params.patientId);
  res.status(200).json({
    success: true,
    data: { patient },
  });
});

module.exports = { getMyProfile, updateMyProfile, getPatientProfile };
