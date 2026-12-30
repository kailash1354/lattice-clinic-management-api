// Doctor search and patient profiles.
const express = require('express');
const pool = require('../config/db');
const { auth, onlyRole } = require('../middleware/auth');
const { BLOOD_GROUPS } = require('../utils/validate');

const router = express.Router();

// GET /api/doctors?specialization=Cardiologist
// Search doctors by specialization (partial match, case-insensitive).
// Without the query param it returns all doctors.
router.get('/doctors', auth, async (req, res) => {
  try {
    const { specialization } = req.query;
    let sql = "SELECT id, name, email, specialization FROM users WHERE role = 'DOCTOR'";
    const params = [];

    if (specialization) {
      sql += ' AND specialization LIKE ?';
      params.push(`%${specialization}%`);
    }
    sql += ' ORDER BY name';

    const [doctors] = await pool.query(sql, params);
    return res.json({ doctors });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// GET /api/patients/me/profile - patient views own health profile.
router.get('/patients/me/profile', auth, onlyRole('PATIENT'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, p.date_of_birth, p.blood_group, p.allergies
       FROM users u JOIN patient_profiles p ON p.user_id = u.id
       WHERE u.id = ?`,
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Profile not found.' });
    }
    return res.json({ profile: rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// PUT /api/patients/me/profile
// Body: { dateOfBirth?, bloodGroup?, allergies? } - send only what changes.
router.put('/patients/me/profile', auth, onlyRole('PATIENT'), async (req, res) => {
  try {
    const { dateOfBirth, bloodGroup, allergies } = req.body || {};

    if (bloodGroup !== undefined && !BLOOD_GROUPS.includes(bloodGroup)) {
      return res.status(400).json({ message: `Blood group must be one of: ${BLOOD_GROUPS.join(', ')}` });
    }
    if (dateOfBirth !== undefined && Number.isNaN(Date.parse(dateOfBirth))) {
      return res.status(400).json({ message: 'Date of birth must be a valid date (YYYY-MM-DD).' });
    }

    // Read the current values first, then overwrite only the
    // fields the patient actually sent.
    const [rows] = await pool.query('SELECT * FROM patient_profiles WHERE user_id = ?', [req.user.id]);
    const current = rows[0] || {};

    await pool.query(
      `INSERT INTO patient_profiles (user_id, date_of_birth, blood_group, allergies)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE date_of_birth = VALUES(date_of_birth),
                               blood_group   = VALUES(blood_group),
                               allergies     = VALUES(allergies)`,
      [
        req.user.id,
        dateOfBirth !== undefined ? dateOfBirth : current.date_of_birth || null,
        bloodGroup !== undefined ? bloodGroup : current.blood_group || null,
        allergies !== undefined ? allergies : current.allergies || null,
      ]
    );

    const [updated] = await pool.query(
      `SELECT u.id, u.name, u.email, p.date_of_birth, p.blood_group, p.allergies
       FROM users u JOIN patient_profiles p ON p.user_id = u.id WHERE u.id = ?`,
      [req.user.id]
    );
    return res.json({ message: 'Profile updated.', profile: updated[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// GET /api/patients/:patientId/profile - doctor views a patient.
// Privacy rule: allowed ONLY if this doctor has an ACCEPTED or
// COMPLETED appointment with that patient.
router.get('/patients/:patientId/profile', auth, onlyRole('DOCTOR'), async (req, res) => {
  try {
    const patientId = Number(req.params.patientId);

    const [allowed] = await pool.query(
      `SELECT id FROM appointments
       WHERE doctor_id = ? AND patient_id = ?
         AND status IN ('ACCEPTED', 'COMPLETED')
       LIMIT 1`,
      [req.user.id, patientId]
    );
    if (allowed.length === 0) {
      return res.status(403).json({
        message: 'You can view this patient only with an accepted or completed appointment.',
      });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, p.date_of_birth, p.blood_group, p.allergies
       FROM users u LEFT JOIN patient_profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.role = 'PATIENT'`,
      [patientId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Patient not found.' });
    }
    return res.json({ profile: rows[0] });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
