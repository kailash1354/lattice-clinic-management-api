// Register and login.
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { isValidEmail } = require('../utils/validate');

const router = express.Router();

// Make a login token that carries the user's id and role.
function makeToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/register
// Body: { name, email, password, role: "PATIENT" | "DOCTOR", specialization? }
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role, specialization } = req.body || {};

    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: 'Name, email, password and role are required.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }
    if (!['PATIENT', 'DOCTOR'].includes(role)) {
      return res.status(400).json({ message: 'Role must be PATIENT or DOCTOR.' });
    }
    // Doctors must tell us their specialization, patients must not need one.
    if (role === 'DOCTOR' && !specialization) {
      return res.status(400).json({ message: 'Doctors must provide a specialization.' });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    // Never store the plain password - only its bcrypt hash.
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role, specialization) VALUES (?, ?, ?, ?, ?)',
      [name, email, passwordHash, role, role === 'DOCTOR' ? specialization : null]
    );
    const userId = result.insertId;

    // Every patient gets an empty health profile row right away,
    // so profile updates later are simple UPDATE queries.
    if (role === 'PATIENT') {
      await pool.query('INSERT INTO patient_profiles (user_id) VALUES (?)', [userId]);
    }

    const user = { id: userId, name, email, role, specialization: specialization || null };
    return res.status(201).json({
      message: 'Registered successfully.',
      token: makeToken(user),
      user,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// POST /api/auth/login
// Body: { email, password }
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];

    // Same message for "no such user" and "wrong password",
    // so attackers cannot guess which emails are registered.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const safeUser = {
      id: user.id, name: user.name, email: user.email,
      role: user.role, specialization: user.specialization,
    };
    return res.json({ message: 'Logged in successfully.', token: makeToken(safeUser), user: safeUser });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
