const { z } = require('zod');
const { BLOOD_GROUPS } = require('../auth/auth.validation');

const updatePatientProfileSchema = {
  body: z
    .object({
      date_of_birth: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'date_of_birth must be in YYYY-MM-DD format.')
        .refine((val) => {
          const parsed = new Date(`${val}T00:00:00Z`);
          return !Number.isNaN(parsed.getTime()) && parsed <= new Date();
        }, 'date_of_birth must be a valid date in the past.')
        .nullable()
        .optional(),
      blood_group: z.enum(BLOOD_GROUPS).nullable().optional(),
      allergies: z.string().trim().max(2000).nullable().optional(),
    })
    .refine(
      (data) =>
        data.date_of_birth !== undefined ||
        data.blood_group !== undefined ||
        data.allergies !== undefined,
      { message: 'Provide at least one field to update: date_of_birth, blood_group, or allergies.' }
    ),
};

const patientIdParamSchema = {
  params: z.object({
    patientId: z.coerce.number().int().positive(),
  }),
};

module.exports = { updatePatientProfileSchema, patientIdParamSchema };
