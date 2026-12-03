const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');

// Two ways to send email:
//  1) SMTP (e.g. a Gmail app password) — works locally and on most servers.
//  2) Brevo's HTTPS API (set BREVO_API_KEY) — for hosts that block SMTP ports,
//     as many free hosting plans do. Brevo's free plan allows 300 emails a day.
let transporter = null;

function usesBrevo() {
  return !!process.env.BREVO_API_KEY;
}

function isConfigured() {
  return (
    usesBrevo() || !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  );
}

function getTransporter() {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

const LOGO_PATH = path.join(
  __dirname,
  '..',
  '..',
  'frontend',
  'assets',
  'images',
  'brand',
  'logo.png'
);

// "Apna Ghar <me@example.com>" -> { name, email }
function fromAddress() {
  const raw = process.env.MAIL_FROM || `Apna Ghar <${process.env.SMTP_USER || ''}>`;
  const m = raw.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return m
    ? { name: m[1].trim() || 'Apna Ghar', email: m[2].trim() }
    : { name: 'Apna Ghar', email: raw.trim() };
}

function logoTag(src) {
  return src
    ? `<img src="${src}" alt="Apna Ghar Real Estate" width="120" style="display:block;height:auto;" />`
    : '<div style="font-size:20px;font-weight:800;letter-spacing:2px;color:#1A1A1A;">APNA GHAR</div>';
}

// Public URL of the logo, used when the email can't carry an attached image.
function hostedLogo() {
  const base = (process.env.APP_URL || '').replace(/\/$/, '');
  return /^https:\/\//.test(base) ? `${base}/assets/images/brand/logo.png` : '';
}

// Sends one email. `html` may contain {{LOGO}}, which becomes the logo image.
async function deliver({ to, toName, subject, text, html }) {
  if (usesBrevo()) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: fromAddress(),
        to: [toName ? { email: to, name: String(toName) } : { email: to }],
        subject,
        textContent: text,
        htmlContent: html.replace('{{LOGO}}', logoTag(hostedLogo())),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Email API error ${res.status}: ${body.slice(0, 200)}`);
    }
    return;
  }

  const withLogoFile = fs.existsSync(LOGO_PATH);
  await getTransporter().sendMail({
    from: process.env.MAIL_FROM || `Apna Ghar <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html: html.replace('{{LOGO}}', logoTag(withLogoFile ? 'cid:apnaghar-logo' : '')),
    attachments: withLogoFile ? [{ filename: 'logo.png', path: LOGO_PATH, cid: 'apnaghar-logo' }] : [],
  });
}

function otpHtml(name, otp, minutes, purpose) {
  const intro =
    purpose === 'reset'
      ? 'We received a request to reset your Apna Ghar password. Use this code to set a new password:'
      : 'Use this code to verify your email and finish creating your Apna Ghar account:';
  const safeName = String(name || 'there').replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#F4F2EE;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #E8E5DF;">
        <tr><td align="center" style="padding:26px 24px 8px;">
          {{LOGO}}
        </td></tr>
        <tr><td style="padding:12px 32px 4px;color:#1A1A1A;font-size:15px;line-height:1.6;">
          <p style="margin:0 0 10px;">Hi ${safeName},</p>
          <p style="margin:0 0 18px;">${intro}</p>
        </td></tr>
        <tr><td align="center" style="padding:0 32px 10px;">
          <div style="display:inline-block;background:#FBF4E6;border:1px dashed #B7791F;border-radius:8px;padding:14px 28px;font-size:32px;font-weight:800;letter-spacing:10px;color:#8f5f18;">${otp}</div>
        </td></tr>
        <tr><td style="padding:10px 32px 26px;color:#6B7280;font-size:13px;line-height:1.6;">
          <p style="margin:0 0 6px;">This code expires in ${minutes} minutes. Never share it with anyone.</p>
          <p style="margin:0;">If you didn't request this, you can safely ignore this email.</p>
        </td></tr>
        <tr><td align="center" style="background:#252525;color:#9A9690;font-size:12px;padding:14px;">Apna Ghar Sindh &middot; Real Estate in Thatta, Makli &amp; Gharo</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

async function sendOtpEmail(to, name, otp, minutes, purpose = 'register') {
  if (!isConfigured()) {
    if (process.env.OTP_DEV_CONSOLE === 'true') {
      console.log(`[DEV ONLY] Email OTP for ${to}: ${otp}`);
      return { dev: true };
    }
    const err = new Error(
      'Email service is not configured on the server (set SMTP_HOST, SMTP_USER and SMTP_PASS, or BREVO_API_KEY).'
    );
    err.code = 'MAIL_NOT_CONFIGURED';
    throw err;
  }

  await deliver({
    to,
    toName: name,
    subject:
      purpose === 'reset'
        ? `${otp} is your Apna Ghar password reset code`
        : `${otp} is your Apna Ghar verification code`,
    text: `Hi ${name || 'there'},\n\nYour Apna Ghar ${purpose === 'reset' ? 'password reset' : 'verification'} code is ${otp}.\nIt expires in ${minutes} minutes. Never share it with anyone.\n\nIf you didn't request this, ignore this email.`,
    html: otpHtml(name, otp, minutes, purpose),
  });
  return { dev: false };
}

// Simple branded notice email (plan approved/rejected/expiring...).
// Silently skipped when email is not configured.
async function sendNoticeEmail(to, name, subject, lines) {
  if (!isConfigured() || !to) return { skipped: true };
  const esc = (t) => String(t || '').replace(/[<>&"]/g, '');
  const body = (lines || []).map((l) => `<p style="margin:0 0 12px;">${esc(l)}</p>`).join('');
  const appUrl = process.env.APP_URL || 'http://localhost:5000';
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F4F2EE;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px;"><tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:10px;overflow:hidden;border:1px solid #E8E5DF;">
      <tr><td align="center" style="padding:26px 24px 8px;">{{LOGO}}</td></tr>
      <tr><td style="padding:12px 32px 8px;color:#1A1A1A;font-size:15px;line-height:1.6;">
        <p style="margin:0 0 10px;">Hi ${esc(name) || 'there'},</p>
        <p style="margin:0 0 14px;font-weight:700;">${esc(subject)}</p>${body}
      </td></tr>
      <tr><td align="center" style="padding:6px 32px 26px;">
        <a href="${esc(appUrl)}/agent-panel.html#subscription" style="display:inline-block;background:#B7791F;color:#fff;text-decoration:none;font-weight:700;padding:10px 22px;border-radius:6px;font-size:14px;">Open My Plan</a>
      </td></tr>
      <tr><td align="center" style="background:#252525;color:#9A9690;font-size:12px;padding:14px;">Apna Ghar Sindh &middot; Real Estate in Thatta, Makli &amp; Gharo</td></tr>
    </table></td></tr></table></body></html>`;
  await deliver({
    to,
    toName: name,
    subject: `${subject} — Apna Ghar`,
    text: `Hi ${name || 'there'},\n\n${subject}\n\n${(lines || []).join('\n')}\n\n${appUrl}/agent-panel.html`,
    html,
  });
  return { skipped: false };
}

module.exports = { sendOtpEmail, sendNoticeEmail, isConfigured };
