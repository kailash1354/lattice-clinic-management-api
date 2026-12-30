// Email helper.
//
// Important rule from the requirements: if sending an email fails,
// it must NEVER undo a successful appointment change. So this
// function never throws - it only logs the problem.
//
// If SMTP settings are not provided in .env, the email is simply
// printed to the console, so the project runs fine without email setup.
const nodemailer = require('nodemailer');

let transporter = null;
if (process.env.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
}

async function sendEmail(to, subject, text) {
  try {
    if (!transporter) {
      console.log(`[email skipped - no SMTP configured] To: ${to} | ${subject}`);
      return;
    }
    await transporter.sendMail({
      from: process.env.MAIL_FROM || 'Clinic <no-reply@clinic.local>',
      to,
      subject,
      text,
    });
    console.log(`[email sent] To: ${to} | ${subject}`);
  } catch (err) {
    // Log only. The appointment update has already succeeded
    // and must stay successful.
    console.error(`[email failed] To: ${to} | ${subject} | ${err.message}`);
  }
}

module.exports = { sendEmail };
