const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const { noteIdParamSchema, updateNoteSchema } = require('./notes.validation');
const { editNote, removeNote } = require('./notes.controller');

const router = express.Router();

router.use(authenticate);

// Explicit role guard so patients clearly receive 403 Forbidden
router.put('/:noteId', authorizeRoles('DOCTOR'), validate(updateNoteSchema), editNote);
router.patch('/:noteId', authorizeRoles('DOCTOR'), validate(updateNoteSchema), editNote);
router.delete('/:noteId', authorizeRoles('DOCTOR'), validate(noteIdParamSchema), removeNote);

module.exports = router;
