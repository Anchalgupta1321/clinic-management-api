const { z } = require('zod');

const APPOINTMENT_STATUSES = ['REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED'];

const createAppointmentSchema = {
  body: z.object({
    doctor_id: z.coerce.number().int().positive('A valid doctor_id is required.'),
    appointment_date: z
      .string()
      .refine((val) => {
        const parsed = new Date(val);
        return !Number.isNaN(parsed.getTime());
      }, 'appointment_date must be a valid ISO date/time string.')
      .refine((val) => new Date(val).getTime() > Date.now(), 'appointment_date must be in the future.'),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters.').max(2000),
  }),
};

const listAppointmentsSchema = {
  query: z.object({
    status: z.enum(APPOINTMENT_STATUSES).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const appointmentIdParamSchema = {
  params: z.object({
    appointmentId: z.coerce.number().int().positive(),
  }),
};

const updateAppointmentStatusSchema = {
  params: z.object({
    appointmentId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    status: z.enum(['ACCEPTED', 'REJECTED', 'COMPLETED']),
  }),
};

module.exports = {
  APPOINTMENT_STATUSES,
  createAppointmentSchema,
  listAppointmentsSchema,
  appointmentIdParamSchema,
  updateAppointmentStatusSchema,
};
