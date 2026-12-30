# Clinic Management API

Backend API for a clinic, built with **Node.js 20+, Express.js, MySQL and Multer**.

Patients can manage their health profile, request doctor appointments and
upload medical reports. Doctors can manage appointment requests and can access
patient information **only when they have an accepted appointment** with that patient.

## Tech stack

| Piece | Used for |
|---|---|
| Node.js 20+ / Express.js | HTTP API server |
| MySQL (mysql2/promise) | Database, connection pool |
| Multer | Medical report file uploads |
| jsonwebtoken (JWT) | Login tokens |
| bcryptjs | Password hashing |
| nodemailer | Email notifications |
| helmet / cors | Basic security headers, cross-origin access |

## Project structure

```
src/
  server.js                 entry point, starts the server
  app.js                    Express app + all routes connected
  config/db.js              MySQL connection pool
  config/initDb.js          creates DB + tables from schema.sql
  middleware/auth.js        JWT check + role check
  routes/authRoutes.js      register / login
  routes/userRoutes.js      doctor search, patient profiles
  routes/appointmentRoutes.js  request / list / accept / reject / complete
  routes/reportRoutes.js    upload / list / download / delete reports
  routes/noteRoutes.js      doctor notes
  utils/mailer.js           email sending (never throws)
  utils/validate.js         small validation helpers
schema.sql                  database schema (also the .sql export)
swagger.yaml                OpenAPI 3 documentation
postman/                    Postman collection
Dockerfile / docker-compose.yml   one-click Docker run
uploads/                    uploaded report files live here
```

## Setup (local)

Prerequisites: Node.js 20+ and a running MySQL 8 (or MariaDB) server.

```bash
git clone https://github.com/kailash1354/lattice-clinic-management-api.git
cd lattice-clinic-management-api
npm install

cp .env.example .env        # then edit .env with your MySQL details
npm run db:init             # creates the database and all tables
npm start                   # API runs on http://localhost:5000
```

Check it is alive: `GET http://localhost:5000/api/health`

## Setup (Docker, one click)

```bash
docker compose up --build
```

This starts MySQL and the API together. The tables are created automatically
from `schema.sql`, and the API is available on http://localhost:5000.

## Environment variables

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | API port | `5000` |
| `DB_HOST` / `DB_PORT` | MySQL host and port | `localhost` / `3306` |
| `DB_USER` / `DB_PASSWORD` | MySQL credentials | `root` / (empty) |
| `DB_NAME` | Database name | `clinic_management` |
| `JWT_SECRET` | Secret used to sign login tokens | (set your own) |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Email server (optional) | empty |
| `MAIL_FROM` | Sender shown on emails | `Clinic <no-reply@clinic.local>` |

Email is optional: if `SMTP_HOST` is empty, emails are logged to the console
instead of sent, and every API keeps working normally.

## API endpoints

All endpoints except register/login/health need a JWT token:
`Authorization: Bearer <token>` (returned by register and login).

| Method | Endpoint | Who | What it does |
|---|---|---|---|
| GET | `/api/health` | anyone | Health check |
| POST | `/api/auth/register` | anyone | Register as PATIENT or DOCTOR (doctors give specialization) |
| POST | `/api/auth/login` | anyone | Login, returns JWT |
| GET | `/api/doctors?specialization=Cardio` | logged in | Search doctors by specialization |
| GET | `/api/patients/me/profile` | patient | View own profile (DOB, blood group, allergies) |
| PUT | `/api/patients/me/profile` | patient | Update own profile |
| GET | `/api/patients/:patientId/profile` | doctor | View patient profile — only with ACCEPTED/COMPLETED appointment |
| POST | `/api/appointments` | patient | Request appointment (doctor, date, reason); doctor is emailed |
| GET | `/api/appointments?status=` | logged in | List my appointments, optional status filter |
| PATCH | `/api/appointments/:id/status` | doctor | ACCEPTED / REJECTED / COMPLETED (see rules below) |
| POST | `/api/appointments/:id/notes` | doctor | Add a note (accepted/completed appointments only) |
| GET | `/api/appointments/:id/notes` | patient/doctor of it | Read notes |
| POST | `/api/reports` | patient | Upload one report (title + file, PDF/JPG/PNG, max 5 MB) |
| GET | `/api/reports` | patient / authorized doctor | List reports (doctor passes `?patientId=`) |
| GET | `/api/reports/:id/download` | patient / authorized doctor | Download report file |
| DELETE | `/api/reports/:id` | patient | Delete own report and its stored file |

Full request/response documentation: **`swagger.yaml`** (OpenAPI 3).
Ready-to-import requests: **`postman/Clinic-Management-API.postman_collection.json`**.

### Appointment status rules

```
REQUESTED --(doctor accepts)--> ACCEPTED --(doctor completes, notes required)--> COMPLETED
REQUESTED --(doctor rejects)--> REJECTED
```

- Only the assigned doctor can change a status. Patients cannot change statuses.
- An appointment can be marked COMPLETED only after the doctor has added notes.
- Emails: new request -> doctor, acceptance -> patient, rejection -> patient.
  Email sending is fire-and-forget: a failed email is only logged and never
  undoes a successful status update.

## Database design

Five tables (see `schema.sql` for the full definition):

- **users** — patients and doctors in one table, separated by `role`.
  Doctors store `specialization`; patients leave it NULL.
- **patient_profiles** — one row per patient (date of birth, blood group,
  allergies). Kept separate from `users` because only patients have a health
  profile; a profile row is created automatically at registration.
- **appointments** — links one patient and one doctor, with date, reason and
  status (`REQUESTED / ACCEPTED / REJECTED / COMPLETED`).
- **medical_reports** — report metadata; the file itself is stored in
  `uploads/` under a unique generated name.
- **doctor_notes** — notes linked to an appointment, doctor and patient.

All relationships use foreign keys with `ON DELETE CASCADE`, and the columns
used in searches (role+specialization, patient/doctor ids, status) are indexed.

### Design decisions worth noting

- **Privacy first:** a doctor can read a patient's profile, reports and notes
  only through an ACCEPTED or COMPLETED appointment with that patient.
  Report *deletion* is owner-patient only; authorized doctors get read-only
  access to reports (list + download).
- **Passwords** are stored only as bcrypt hashes, never in plain text.
- **Login errors** use one generic message ("Invalid email or password") so
  registered emails cannot be guessed.
- **Upload safety:** file type is checked by MIME type, size is capped at
  5 MB, and stored filenames are generated, so user filenames can never
  clash or escape the uploads folder.
- **Simple validation by hand** instead of a validation library, to keep the
  code easy to read and explain.

## How each requirement is met

| Requirement | Where |
|---|---|
| Register as PATIENT/DOCTOR, doctors give specialization | `POST /api/auth/register` |
| Verify credentials and authenticate | `POST /api/auth/login` + JWT middleware |
| Search doctors by specialization | `GET /api/doctors?specialization=` |
| Patient view/update DOB, blood group, allergies | `GET/PUT /api/patients/me/profile` |
| Doctor views patient only with accepted/completed appointment | `GET /api/patients/:id/profile` (403 otherwise) |
| Patient requests appointment with date + reason | `POST /api/appointments` |
| List authenticated user's appointments | `GET /api/appointments` |
| Doctor accepts/rejects REQUESTED, completes ACCEPTED | `PATCH /api/appointments/:id/status` |
| Patients cannot change statuses | role middleware returns 403 |
| Email on new request / acceptance / rejection | `utils/mailer.js`, called from appointment routes |
| Email failure must not undo status update | mailer never throws; status saved first |
| Upload one report with title, PDF/JPG/PNG, max 5 MB | `POST /api/reports` (Multer limits + filter) |
| List / download / delete reports (+ stored file) | `GET /api/reports`, `GET /api/reports/:id/download`, `DELETE /api/reports/:id` |
| Authorized doctor adds notes; patient + doctor read them | `POST/GET /api/appointments/:id/notes` |
| Patients cannot edit/delete doctor notes | no update/delete note endpoints exist |
| Complete only after doctor notes | checked in status route (400 without notes) |
| Git repo, schema, README, .env.example, API docs | this repo, `schema.sql`, `swagger.yaml`, Postman collection |
| Optional: Docker one-click | `docker compose up --build` |

## Author

Kailash Aghav — Full-Stack Developer
Portfolio: https://kailashaghav.vercel.app
