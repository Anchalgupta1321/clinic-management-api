const express = require('express');
const validate = require('../../middleware/validate');
const { listDoctors, getDoctor, searchDoctorsSchema, doctorIdParamSchema } = require('./doctors.controller');

const router = express.Router();

router.get('/', validate(searchDoctorsSchema), listDoctors);
router.get('/:doctorId', validate(doctorIdParamSchema), getDoctor);

module.exports = router;
