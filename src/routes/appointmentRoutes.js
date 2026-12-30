// Appointments: patient requests, doctor decides.
const express = require('express');
const pool = require('../config/db');
const { auth, onlyRole } = require('../middleware/auth');
const { sendEmail } = require('../utils/mailer');

const router = express.Router();

// POST /api/appointments  (patient only)
// Body: { doctorId, appointmentDate, reason }
router.post('/', auth, onlyRole('PATIENT'), async (req, res) => {
  try {
    const { doctorId, appointmentDate, reason } = req.body || {};

    if (!doctorId || !appointmentDate || !reason) {
      return res.status(400).json({ message: 'Doctor, appointment date and reason are required.' });
    }
    const date = new Date(appointmentDate);
    if (Number.isNaN(date.getTime())) {
      return res.status(400).json({ message: 'Appointment date is not a valid date.' });
    }
    if (date <= new Date()) {
      return res.status(400).json({ message: 'Appointment date must be in the future.' });
    }

    // Make sure the chosen doctor really exists and is a doctor.
    const [doctors] = await pool.query(
      "SELECT id, name, email FROM users WHERE id = ? AND role = 'DOCTOR'",
      [doctorId]
    );
    if (doctors.length === 0) {
      return res.status(404).json({ message: 'Doctor not found.' });
    }
    const doctor = doctors[0];

    const [result] = await pool.query(
      `INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason, status)
       VALUES (?, ?, ?, ?, 'REQUESTED')`,
      [req.user.id, doctorId, date, reason]
    );

    // Notify the doctor. Fire-and-forget: sendEmail never throws,
    // and we do not wait for it before answering the patient.
    sendEmail(
      doctor.email,
      'New appointment request',
      `Hello Dr. ${doctor.name},\n\n${req.user.name} has requested an appointment ` +
      `on ${date.toLocaleString()}.\nReason: ${reason}\n\nPlease login to accept or reject it.`
    );

    return res.status(201).json({
      message: 'Appointment requested. The doctor has been notified.',
      appointment: {
        id: result.insertId,
        patientId: req.user.id,
        doctorId: Number(doctorId),
        appointmentDate: date.toISOString(),
        reason,
        status: 'REQUESTED',
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// GET /api/appointments
// Lists the logged-in user's appointments - a patient sees theirs,
// a doctor sees the ones requested from them.
// Optional filter: ?status=REQUESTED (or ACCEPTED / REJECTED / COMPLETED)
router.get('/', auth, async (req, res) => {
  try {
    const { status } = req.query;
    const column = req.user.role === 'DOCTOR' ? 'a.doctor_id' : 'a.patient_id';

    let sql = `
      SELECT a.id, a.appointment_date, a.reason, a.status, a.created_at,
             p.id AS patient_id, p.name AS patient_name,
             d.id AS doctor_id, d.name AS doctor_name, d.specialization
      FROM appointments a
      JOIN users p ON p.id = a.patient_id
      JOIN users d ON d.id = a.doctor_id
      WHERE ${column} = ?`;
    const params = [req.user.id];

    if (status) {
      if (!['REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status filter.' });
      }
      sql += ' AND a.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY a.appointment_date ASC';

    const [appointments] = await pool.query(sql, params);
    return res.json({ appointments });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// PATCH /api/appointments/:id/status  (doctor only)
// Body: { status: "ACCEPTED" | "REJECTED" | "COMPLETED" }
// Rules:
//  - Only the assigned doctor can change the status.
//  - REQUESTED can become ACCEPTED or REJECTED.
//  - ACCEPTED can become COMPLETED, but only after the doctor
//    has added at least one note for this appointment.
//  - Patients can never change a status (blocked by onlyRole).
router.patch('/:id/status', auth, onlyRole('DOCTOR'), async (req, res) => {
  try {
    const appointmentId = Number(req.params.id);
    const { status } = req.body || {};

    if (!['ACCEPTED', 'REJECTED', 'COMPLETED'].includes(status)) {
      return res.status(400).json({ message: 'Status must be ACCEPTED, REJECTED or COMPLETED.' });
    }

    const [rows] = await pool.query(
      `SELECT a.*, p.name AS patient_name, p.email AS patient_email
       FROM appointments a JOIN users p ON p.id = a.patient_id
       WHERE a.id = ?`,
      [appointmentId]
    );
    const appointment = rows[0];
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' });
    }
    if (appointment.doctor_id !== req.user.id) {
      return res.status(403).json({ message: 'This appointment belongs to another doctor.' });
    }

    // Check the status change is a legal next step.
    const legalNext = {
      REQUESTED: ['ACCEPTED', 'REJECTED'],
      ACCEPTED: ['COMPLETED'],
      REJECTED: [],
      COMPLETED: [],
    };
    if (!legalNext[appointment.status].includes(status)) {
      return res.status(400).json({
        message: `A ${appointment.status} appointment cannot become ${status}.`,
      });
    }

    // Completing needs doctor notes first.
    if (status === 'COMPLETED') {
      const [notes] = await pool.query(
        'SELECT id FROM doctor_notes WHERE appointment_id = ? LIMIT 1',
        [appointmentId]
      );
      if (notes.length === 0) {
        return res.status(400).json({
          message: 'Add your doctor notes before marking this appointment completed.',
        });
      }
    }

    await pool.query('UPDATE appointments SET status = ? WHERE id = ?', [status, appointmentId]);

    // Email the patient about acceptance / rejection.
    // The status is already saved; an email failure changes nothing.
    if (status === 'ACCEPTED' || status === 'REJECTED') {
      sendEmail(
        appointment.patient_email,
        `Appointment ${status.toLowerCase()}`,
        `Hello ${appointment.patient_name},\n\nYour appointment with Dr. ${req.user.name} ` +
        `on ${new Date(appointment.appointment_date).toLocaleString()} has been ${status.toLowerCase()}.`
      );
    }

    return res.json({ message: `Appointment ${status.toLowerCase()}.`, appointmentId, status });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
