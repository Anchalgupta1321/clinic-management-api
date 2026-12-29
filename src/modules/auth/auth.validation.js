const { z } = require('zod');

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const registerSchema = {
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
      email: z.string().trim().toLowerCase().email('Valid email address is required.').max(255),
      password: z
        .string()
        .min(8, 'Password must be at least 8 characters long.')
        .max(128),
      role: z.enum(['PATIENT', 'DOCTOR']),
      specialization: z.string().trim().min(2).max(120).optional(),
      date_of_birth: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'date_of_birth must be in YYYY-MM-DD format.')
        .optional(),
      blood_group: z.enum(BLOOD_GROUPS).optional(),
      allergies: z.string().trim().max(2000).optional(),
    })
    .superRefine((data, ctx) => {
      if (data.role === 'DOCTOR' && (!data.specialization || data.specialization.trim().length < 2)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['specialization'],
          message: 'Specialization is required when registering as a DOCTOR.',
        });
      }
    }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().toLowerCase().email('Valid email address is required.'),
    password: z.string().min(1, 'Password is required.'),
  }),
};

module.exports = { registerSchema, loginSchema, BLOOD_GROUPS };
