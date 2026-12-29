const express = require('express');
const { authenticate, authorizeRoles } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const { uploadReport, verifyUploadedFileSignature } = require('../../middleware/upload');
const { reportIdParamSchema, listReportsSchema } = require('./reports.validation');
const {
  uploadPatientReport,
  listReports,
  downloadReport,
  removeReport,
} = require('./reports.controller');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  authorizeRoles('PATIENT'),
  uploadReport,
  verifyUploadedFileSignature,
  uploadPatientReport
);
router.get('/', validate(listReportsSchema), listReports);
router.get('/:reportId/download', validate(reportIdParamSchema), downloadReport);
router.delete('/:reportId', authorizeRoles('PATIENT'), validate(reportIdParamSchema), removeReport);

module.exports = router;
