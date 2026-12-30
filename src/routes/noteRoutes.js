// Doctor notes on an appointment.
const express = require('express');
const pool = require('../config/db');
const { auth, onlyRole } = require('../middleware/auth');

const router = express.Router();

// POST /api/appointments/:appointmentId/notes  (doctor only)
// Only the assigned doctor, and only on an ACCEPTED or
// COMPLETED appointment, can add notes.
router.post('/:appointmentId/notes', auth, onlyRole('DOCTOR'), async (req, res) => {
  try {
    const appointmentId = Number(req.params.appointmentId);
    const { note } = req.body || {};
    if (!note) {
      return res.status(400).json({ message: 'Note text is required.' });
    }

    const [rows] = await pool.query('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
    const appointment = rows[0];
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }
    if (appointment.doctor_id !== req.user.id) {
      return res.status(403).json({ message: 'This appointment belongs to another doctor.' });
    }
    if (!['ACCEPTED', 'COMPLETED'].includes(appointment.status)) {
      return res.status(400).json({
        message: 'Notes can be added only on an accepted or completed appointment.',
      });
    }

    const [result] = await pool.query(
      `INSERT INTO doctor_notes (appointment_id, doctor_id, patient_id, note)
       VALUES (?, ?, ?, ?)`,
      [appointmentId, req.user.id, appointment.patient_id, note]
    );

    return res.status(201).json({
      message: 'Note added.',
      note: { id: result.insertId, appointmentId, doctorId: req.user.id, note },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// GET /api/appointments/:appointmentId/notes
// The patient of the appointment and its doctor can read the notes.
// Patients cannot edit or delete notes - there is simply no
// update/delete endpoint for them.
router.get('/:appointmentId/notes', auth, async (req, res) => {
  try {
    const appointmentId = Number(req.params.appointmentId);

    const [rows] = await pool.query('SELECT * FROM appointments WHERE id = ?', [appointmentId]);
    const appointment = rows[0];
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }

    const isThePatient = req.user.role === 'PATIENT' && appointment.patient_id === req.user.id;
    const isTheDoctor = req.user.role === 'DOCTOR' && appointment.doctor_id === req.user.id;
    if (!isThePatient && !isTheDoctor) {
      return res.status(403).json({ message: 'You are not allowed to read these notes.' });
    }

    const [notes] = await pool.query(
      `SELECT n.id, n.note, n.created_at, d.name AS doctor_name
       FROM doctor_notes n JOIN users d ON d.id = n.doctor_id
       WHERE n.appointment_id = ? ORDER BY n.created_at ASC`,
      [appointmentId]
    );
    return res.json({ notes });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
