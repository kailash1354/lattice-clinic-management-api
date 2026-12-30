// Medical reports: patient uploads, lists, downloads, deletes.
// A doctor with an accepted/completed appointment can also list
// and download that patient's reports (read-only).
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pool = require('../config/db');
const { auth, onlyRole } = require('../middleware/auth');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '../../uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Multer = the library that receives uploaded files.
// Rules: PDF / JPG / JPEG / PNG only, maximum 5 MB, one file.
const ALLOWED_TYPES = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      // Unique stored name so two "report.pdf" uploads never clash.
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `${unique}${ALLOWED_TYPES[file.mimetype]}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_TYPES[file.mimetype]) {
      return cb(new Error('Only PDF, JPG, JPEG and PNG files are allowed.'));
    }
    cb(null, true);
  },
});

// Can this user read this patient's reports?
// Yes if they ARE the patient, or a doctor with an
// accepted/completed appointment with the patient.
async function canReadReports(user, patientId) {
  if (user.role === 'PATIENT') return user.id === patientId;
  const [rows] = await pool.query(
    `SELECT id FROM appointments
     WHERE doctor_id = ? AND patient_id = ?
       AND status IN ('ACCEPTED', 'COMPLETED') LIMIT 1`,
    [user.id, patientId]
  );
  return rows.length > 0;
}

// POST /api/reports  (patient only)
// Form-data: title (text) + report (file)
router.post('/', auth, onlyRole('PATIENT'), (req, res) => {
  upload.single('report')(req, res, async (err) => {
    if (err) {
      // Covers wrong file type and file bigger than 5 MB.
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'File is too large. Maximum size is 5 MB.'
        : err.message;
      return res.status(400).json({ message });
    }
    try {
      const { title } = req.body || {};
      if (!title) {
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(400).json({ message: 'A title for the report is required.' });
      }
      if (!req.file) {
        return res.status(400).json({ message: 'Please attach the report file (field name: report).' });
      }

      const [result] = await pool.query(
        `INSERT INTO medical_reports
           (patient_id, title, stored_name, original_name, mime_type, file_size)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.user.id, title, req.file.filename, req.file.originalname,
         req.file.mimetype, req.file.size]
      );

      return res.status(201).json({
        message: 'Report uploaded.',
        report: {
          id: result.insertId, title,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype, fileSize: req.file.size,
        },
      });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ message: 'Something went wrong. Please try again.' });
    }
  });
});

// GET /api/reports?patientId=123
// Patient: lists own reports (patientId optional).
// Doctor: must pass patientId, needs accepted/completed appointment.
router.get('/', auth, async (req, res) => {
  try {
    const patientId = req.user.role === 'PATIENT'
      ? req.user.id
      : Number(req.query.patientId);

    if (!patientId) {
      return res.status(400).json({ message: 'Please provide patientId.' });
    }
    if (!(await canReadReports(req.user, patientId))) {
      return res.status(403).json({ message: 'You are not allowed to view these reports.' });
    }

    const [reports] = await pool.query(
      `SELECT id, title, original_name, mime_type, file_size, uploaded_at
       FROM medical_reports WHERE patient_id = ? ORDER BY uploaded_at DESC`,
      [patientId]
    );
    return res.json({ reports });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// GET /api/reports/:id/download
router.get('/:id/download', auth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM medical_reports WHERE id = ?', [req.params.id]);
    const report = rows[0];
    if (!report) {
      return res.status(404).json({ message: 'Report not found.' });
    }
    if (!(await canReadReports(req.user, report.patient_id))) {
      return res.status(403).json({ message: 'You are not allowed to download this report.' });
    }

    const filePath = path.join(UPLOAD_DIR, report.stored_name);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Report file is missing on the server.' });
    }
    // Sends the file as a download with its original name.
    return res.download(filePath, report.original_name);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

// DELETE /api/reports/:id  (owner patient only)
// Deletes both the database row and the stored file.
router.delete('/:id', auth, onlyRole('PATIENT'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM medical_reports WHERE id = ?', [req.params.id]);
    const report = rows[0];
    if (!report) {
      return res.status(404).json({ message: 'Report not found.' });
    }
    if (report.patient_id !== req.user.id) {
      return res.status(403).json({ message: 'You can delete only your own reports.' });
    }

    await pool.query('DELETE FROM medical_reports WHERE id = ?', [req.params.id]);
    fs.unlink(path.join(UPLOAD_DIR, report.stored_name), () => {}); // ignore if already gone
    return res.json({ message: 'Report deleted.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
});

module.exports = router;
