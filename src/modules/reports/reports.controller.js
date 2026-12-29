const asyncHandler = require('../../utils/asyncHandler');
const {
  createMedicalReport,
  listMedicalReportsForActor,
  getReportForDownload,
  deleteMedicalReport,
} = require('./reports.service');

const uploadPatientReport = asyncHandler(async (req, res) => {
  const report = await createMedicalReport(req.user, {
    title: req.body?.title,
    file: req.file,
  });
  res.status(201).json({
    success: true,
    message: 'Medical report uploaded successfully.',
    data: { report },
  });
});

const listReports = asyncHandler(async (req, res) => {
  const reports = await listMedicalReportsForActor(req.user, req.query);
  res.status(200).json({
    success: true,
    data: { reports },
  });
});

const downloadReport = asyncHandler(async (req, res) => {
  const { filePath, downloadName, mimeType } = await getReportForDownload(
    req.user,
    req.params.reportId
  );
  res.setHeader('Content-Type', mimeType);
  res.download(filePath, downloadName);
});

const removeReport = asyncHandler(async (req, res) => {
  const result = await deleteMedicalReport(req.user, req.params.reportId);
  res.status(200).json({
    success: true,
    message: 'Medical report and stored file deleted successfully.',
    data: result,
  });
});

module.exports = {
  uploadPatientReport,
  listReports,
  downloadReport,
  removeReport,
};
