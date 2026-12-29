# Clinic Management API

Backend REST API built with **Node.js 20+**, **Express.js**, **MySQL 8**, and **Multer** for the **Lattice** Junior Node.js Backend Developer selection test.

## Features

- **Authentication & RBAC** (`PATIENT` and `DOCTOR` registration with required doctor specialization, bcrypt password hashing, JWT authentication).
- **Doctor Search & Patient Profiles**
  - Case-insensitive search for doctors by specialization (`GET /api/doctors?specialization=...`).
  - Patients manage their own `date_of_birth`, `blood_group`, and `allergies`.
  - Doctors can view a patient's profile **only** if they have an `ACCEPTED` or `COMPLETED` appointment with that patient.
- **Appointment Workflow**
  - Status state machine: `REQUESTED` → `ACCEPTED` or `REJECTED`; `ACCEPTED` → `COMPLETED`.
  - Patients cannot change statuses; only the assigned doctor can.
  - Appointments can be marked `COMPLETED` **only** after the assigned doctor has added at least one note.
- **Resilient Email Notifications** (via Nodemailer)
  - Notifies the doctor on a new appointment request.
  - Notifies the patient on `ACCEPTED` or `REJECTED`.
  - Email failures are logged and returned as metadata (`emailNotification.sent: false`) and **never** roll back the appointment operation.
- **Medical Reports** (via Multer)
  - Single-file upload with required `title`.
  - Strictly validates `PDF`, `JPG/JPEG`, and `PNG` via extension, MIME type, **and** file magic bytes; max **5 MB**.
  - List, download (with path-traversal protection), and delete (removes both DB record and file from disk).
- **Doctor Notes**
  - Assigned doctors can add, edit, and delete notes for `ACCEPTED`/`COMPLETED` appointments.
  - Patients and assigned doctors can read notes. Patients receive `403 Forbidden` if they attempt to edit or delete notes.
  - Prevents deleting the only note of a `COMPLETED` appointment.
- **Documentation & Bonus**
  - Interactive Swagger UI at `/api-docs` and raw spec at `swagger.yaml`.
  - Ready-to-import Postman collection in `docs/Clinic_Management_API.postman_collection.json`.
  - One-command Docker deployment via `docker-compose.yml`.

---

## Project Structure

```text
├── database/
│   ├── schema.sql                                   # Standalone MySQL schema export
│   └── seed.sql                                     # Optional sample records
├── docs/
│   └── Clinic_Management_API.postman_collection.json
├── src/
│   ├── config/                                      # Env & MySQL pool
│   ├── middleware/                                  # JWT auth, Zod validation, Multer, error handler
│   ├── modules/                                     # auth, doctors, patients, appointments, reports, notes
│   ├── scripts/migrate.js                           # Applies database/schema.sql
│   ├── services/                                    # Email (non-blocking) & access checks
│   ├── utils/                                       # ApiError & asyncHandler
│   ├── app.js
│   └── server.js
├── tests/
│   └── api.test.js                                  # Automated API & business-rule tests
├── uploads/                                         # Stored medical reports
├── swagger.yaml                                     # OpenAPI 3.0 specification
├── Dockerfile
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Option 1: Local Setup (Node.js + MySQL)

### Prerequisites
- Node.js **20+**
- MySQL **8.0+**

### 1. Clone and install dependencies
```bash
git clone <your-repo-url>
cd Lattice-Assignemnt
npm install
```

### 2. Configure environment variables
```bash
cp .env.example .env
```
Update `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET` in `.env`.
*(Email notifications default to `EMAIL_ENABLED=false` for local testing. Set `EMAIL_ENABLED=true` and provide SMTP credentials to send real emails.)*

### 3. Set up the MySQL database
Either run the built-in migration script:
```bash
npm run migrate
```
Or import the SQL schema manually:
```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS clinic_management CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p clinic_management < database/schema.sql
```
*(Optional sample data — password for all seeded users is `Password@123`)*:
```bash
mysql -u root -p clinic_management < database/seed.sql
```

### 4. Run the server
```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

The API will be available at:
- Base URL: `http://localhost:3000`
- Health Check: `http://localhost:3000/api/health`
- Swagger UI: `http://localhost:3000/api-docs`
- Raw OpenAPI YAML: `http://localhost:3000/swagger.yaml`

---

## Option 2: One-Command Docker Setup

Requires Docker Desktop / Docker Compose.

```bash
docker compose up --build -d
```

This automatically:
1. Starts **MySQL 8.0** and initializes tables from `database/schema.sql`.
2. Builds and starts the **Node.js API** container on port `3000` with persistent volumes for MySQL data and uploaded reports.

Verify it is healthy:
```bash
curl http://localhost:3000/api/health
```

Stop containers:
```bash
docker compose down
```

---

## API Endpoints Summary

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & DB health check |
| `POST` | `/api/auth/register` | Public | Register `PATIENT` or `DOCTOR` |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `GET` | `/api/auth/me` | Authenticated | Current user info |
| `GET` | `/api/doctors?specialization=` | Public | Search doctors by specialization |
| `GET` | `/api/doctors/:doctorId` | Public | Get doctor details |
| `GET` | `/api/patients/me` | `PATIENT` | View own health profile |
| `PUT` / `PATCH` | `/api/patients/me` | `PATIENT` | Update DOB, blood group, allergies |
| `GET` | `/api/patients/:patientId` | Owner or authorized `DOCTOR` | Doctor requires `ACCEPTED`/`COMPLETED` appointment |
| `POST` | `/api/appointments` | `PATIENT` | Request appointment (emails doctor) |
| `GET` | `/api/appointments` | Authenticated | List own appointments |
| `GET` | `/api/appointments/:appointmentId` | Owner / Assigned `DOCTOR` | Get single appointment |
| `PATCH` | `/api/appointments/:appointmentId/status` | Assigned `DOCTOR` | `ACCEPTED`, `REJECTED`, or `COMPLETED` |
| `POST` | `/api/appointments/:appointmentId/notes` | Assigned `DOCTOR` | Add note (`ACCEPTED`/`COMPLETED`) |
| `GET` | `/api/appointments/:appointmentId/notes` | Owner / Assigned `DOCTOR` | Read appointment notes |
| `PUT` / `PATCH` | `/api/notes/:noteId` | Authoring `DOCTOR` | Edit note |
| `DELETE` | `/api/notes/:noteId` | Authoring `DOCTOR` | Delete note |
| `POST` | `/api/reports` | `PATIENT` | Upload 1 report (`title` + `file`, PDF/JPG/PNG, ≤5 MB) |
| `GET` | `/api/reports` | `PATIENT` / Authorized `DOCTOR` | List reports (`?patientId=` for doctor) |
| `GET` | `/api/reports/:reportId/download` | Owner / Authorized `DOCTOR` | Download report file |
| `DELETE` | `/api/reports/:reportId` | Owning `PATIENT` | Delete DB record & stored file |

---

## Running Tests

```bash
npm test
```

Uses Node's built-in test runner (`node:test`) with `supertest` and an in-memory mock DB pool to verify:
- Registration validation (doctor requires specialization, duplicate emails, bcrypt hashing)
- Login & JWT auth guards
- Doctor specialization search
- Patient profile access control (blocked before acceptance, allowed after acceptance)
- Appointment state transitions & patient status-change rejection (`403`)
- Completion gate (cannot mark `COMPLETED` without a doctor note)
- Email failure resilience (appointment creation & status updates still succeed when SMTP fails)
- Medical report upload validation (title required, PDF magic-byte check, download, delete removes file)
- Doctor notes permissions (patients cannot edit/delete; cannot delete last note of a completed appointment)
