const { z } = require('zod');
const asyncHandler = require('../../utils/asyncHandler');
const { searchDoctors, getDoctorById } = require('./doctors.service');

const searchDoctorsSchema = {
  query: z.object({
    specialization: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const doctorIdParamSchema = {
  params: z.object({
    doctorId: z.coerce.number().int().positive(),
  }),
};

const listDoctors = asyncHandler(async (req, res) => {
  const result = await searchDoctors(req.query);
  res.status(200).json({
    success: true,
    data: result,
  });
});

const getDoctor = asyncHandler(async (req, res) => {
  const doctor = await getDoctorById(req.params.doctorId);
  res.status(200).json({
    success: true,
    data: { doctor },
  });
});

module.exports = { listDoctors, getDoctor, searchDoctorsSchema, doctorIdParamSchema };
