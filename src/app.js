// Builds the Express app and connects all route files.
// Kept separate from server.js so the app can be tested
// without actually opening a network port.
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const reportRoutes = require('./routes/reportRoutes');
const noteRoutes = require('./routes/noteRoutes');

const app = express();

app.use(helmet());              // basic security headers
app.use(cors());                // allow frontend apps to call this API
app.use(express.json());        // read JSON request bodies

// Simple health check - useful to confirm the server is alive.
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Clinic Management API' });
});

app.use('/api/auth', authRoutes);
app.use('/api', userRoutes);                       // /api/doctors, /api/patients/...
app.use('/api/appointments', appointmentRoutes);
app.use('/api/appointments', noteRoutes);          // /api/appointments/:id/notes
app.use('/api/reports', reportRoutes);

// Anything else is a 404.
app.use((req, res) => res.status(404).json({ message: 'Route not found.' }));

module.exports = app;
