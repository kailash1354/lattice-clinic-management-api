-- ============================================================
-- Clinic Management System - database schema (MySQL 8 / MariaDB)
-- Run this file once, or simply run:  npm run db:init
-- ============================================================

CREATE DATABASE IF NOT EXISTS clinic_management
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE clinic_management;

-- One table for both patients and doctors.
-- "role" tells us which one a user is. Doctors also store a
-- specialization (for example "Cardiologist"); patients leave it NULL.
CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100)  NOT NULL,
  email          VARCHAR(150)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255)  NOT NULL,
  role           ENUM('PATIENT', 'DOCTOR') NOT NULL,
  specialization VARCHAR(100)  NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role_specialization (role, specialization)
) ENGINE=InnoDB;

-- Health profile of a patient, kept in its own table because only
-- patients have one (doctors do not need blood group / allergies).
-- One profile row per patient, created automatically at registration.
CREATE TABLE IF NOT EXISTS patient_profiles (
  user_id       INT UNSIGNED PRIMARY KEY,
  date_of_birth DATE         NULL,
  blood_group   VARCHAR(5)   NULL,
  allergies     TEXT         NULL,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_profile_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- An appointment always connects exactly one patient and one doctor.
-- Status flow: REQUESTED -> ACCEPTED -> COMPLETED
--              REQUESTED -> REJECTED
CREATE TABLE IF NOT EXISTS appointments (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id       INT UNSIGNED NOT NULL,
  doctor_id        INT UNSIGNED NOT NULL,
  appointment_date DATETIME     NOT NULL,
  reason           VARCHAR(500) NOT NULL,
  status           ENUM('REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED')
                   NOT NULL DEFAULT 'REQUESTED',
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_appt_doctor FOREIGN KEY (doctor_id)
    REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_appt_patient (patient_id),
  INDEX idx_appt_doctor  (doctor_id),
  INDEX idx_appt_status  (status)
) ENGINE=InnoDB;

-- Medical report files uploaded by a patient.
-- The file itself lives in the /uploads folder on disk;
-- this table only stores its details and where to find it.
CREATE TABLE IF NOT EXISTS medical_reports (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_id    INT UNSIGNED NOT NULL,
  title         VARCHAR(200) NOT NULL,
  stored_name   VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(100) NOT NULL,
  file_size     INT UNSIGNED NOT NULL,
  uploaded_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_report_patient FOREIGN KEY (patient_id)
    REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_report_patient (patient_id)
) ENGINE=InnoDB;

-- Notes written by a doctor about a patient, linked to an appointment.
-- An appointment can be marked COMPLETED only when at least one
-- note exists for it.
CREATE TABLE IF NOT EXISTS doctor_notes (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  appointment_id INT UNSIGNED NOT NULL,
  doctor_id      INT UNSIGNED NOT NULL,
  patient_id     INT UNSIGNED NOT NULL,
  note           TEXT         NOT NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_note_appointment FOREIGN KEY (appointment_id)
    REFERENCES appointments(id) ON DELETE CASCADE,
  CONSTRAINT fk_note_doctor FOREIGN KEY (doctor_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_note_patient FOREIGN KEY (patient_id)
    REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_note_appointment (appointment_id),
  INDEX idx_note_patient     (patient_id)
) ENGINE=InnoDB;
