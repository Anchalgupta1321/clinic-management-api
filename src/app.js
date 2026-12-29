const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');

const { env } = require('./config/env');
const { checkDatabaseConnection } = require('./config/db');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./modules/auth/auth.routes');
const doctorsRoutes = require('./modules/doctors/doctors.routes');
const patientsRoutes = require('./modules/patients/patients.routes');
const appointmentsRoutes = require('./modules/appointments/appointments.routes');
const reportsRoutes = require('./modules/reports/reports.routes');
const notesRoutes = require('./modules/notes/notes.routes');

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((o) => o.trim()),
  })
);
if (!env.isTest) {
  app.use(morgan('dev'));
}
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Swagger / OpenAPI Documentation
const swaggerPath = path.resolve(__dirname, '../swagger.yaml');
if (fs.existsSync(swaggerPath)) {
  const swaggerDocument = YAML.parse(fs.readFileSync(swaggerPath, 'utf8'));
  app.use(
    '/api-docs',
    (_req, res, next) => {
      res.removeHeader('Content-Security-Policy');
      next();
    },
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument)
  );
  app.get('/swagger.yaml', (_req, res) => {
    res.type('text/yaml').sendFile(swaggerPath);
  });
}

// Root welcome route
app.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    name: 'Clinic Management API',
    version: '1.0.0',
    docs: '/api-docs',
    health: '/api/health',
  });
});

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await checkDatabaseConnection();
    res.status(200).json({
      success: true,
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      success: false,
      status: 'degraded',
      database: 'disconnected',
      error: env.nodeEnv === 'production' ? 'Database unavailable' : err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// Feature routes
app.use('/api/auth', authRoutes);
app.use('/api/doctors', doctorsRoutes);
app.use('/api/patients', patientsRoutes);
app.use('/api/appointments', appointmentsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/notes', notesRoutes);

// 404 & global error handling
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
