const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

async function sendMail({ to, subject, html }) {
  if (!process.env.SMTP_PASS || process.env.SMTP_PASS === 'votre_mot_de_passe_application') {
    console.log(`[mailer] Email non envoyé (SMTP non configuré) → ${to} : ${subject}`);
    return;
  }
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || 'Teranga Immo <noreply@teranga.sn>',
      to,
      subject,
      html,
    });
    console.log(`[mailer] Email envoyé → ${to}`);
  } catch (err) {
    console.error('[mailer] Erreur envoi email :', err.message);
  }
}

module.exports = { sendMail };
