const { z } = require('zod');

const createNoteSchema = {
  params: z.object({
    appointmentId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    note: z.string().trim().min(1, 'Note content is required.').max(5000),
  }),
};

const noteIdParamSchema = {
  params: z.object({
    noteId: z.coerce.number().int().positive(),
  }),
};

const updateNoteSchema = {
  params: z.object({
    noteId: z.coerce.number().int().positive(),
  }),
  body: z.object({
    note: z.string().trim().min(1, 'Note content is required.').max(5000),
  }),
};

module.exports = { createNoteSchema, noteIdParamSchema, updateNoteSchema };
