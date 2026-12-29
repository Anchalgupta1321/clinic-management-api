const { z } = require('zod');

const reportIdParamSchema = {
  params: z.object({
    reportId: z.coerce.number().int().positive(),
  }),
};

const listReportsSchema = {
  query: z.object({
    patientId: z.coerce.number().int().positive().optional(),
  }),
};

module.exports = { reportIdParamSchema, listReportsSchema };
