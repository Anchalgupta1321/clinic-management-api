const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const { updatePatientProfileSchema, patientIdParamSchema } = require('./patients.validation');
const { getMyProfile, updateMyProfile, getPatientProfile } = require('./patients.controller');

const router = express.Router();

router.use(authenticate);

router.get('/me', authorizeRoles('PATIENT'), getMyProfile);
router.put('/me', authorizeRoles('PATIENT'), validate(updatePatientProfileSchema), updateMyProfile);
router.patch('/me', authorizeRoles('PATIENT'), validate(updatePatientProfileSchema), updateMyProfile);
router.get('/:patientId', validate(patientIdParamSchema), getPatientProfile);

module.exports = router;
