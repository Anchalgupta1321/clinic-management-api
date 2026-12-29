const app = require('./app');
const { env, validateEnv } = require('./config/env');
const { pool, checkDatabaseConnection } = require('./config/db');
const { ensureUploadDir } = require('./middleware/upload');

let server;

async function startServer() {
  validateEnv();
  ensureUploadDir();

  try {
    await checkDatabaseConnection();
    console.log(`Connected to MySQL database "${env.db.database}" at ${env.db.host}:${env.db.port}.`);
  } catch (err) {
    console.error('Warning: Unable to connect to MySQL on startup:', err.message);
    if (env.nodeEnv === 'production') {
      process.exit(1);
    }
  }

  server = app.listen(env.port, () => {
    console.log(`Clinic Management API running on http://localhost:${env.port}`);
    console.log(`Swagger UI available at http://localhost:${env.port}/api-docs`);
  });
}

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      try {
        await pool.end();
        console.log('MySQL pool closed.');
      } catch (err) {
        console.error('Error closing MySQL pool:', err.message);
      }
      process.exit(0);
    });
  } else {
    await pool.end();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
