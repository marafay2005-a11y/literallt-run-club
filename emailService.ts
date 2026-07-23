import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: false,
  auth: process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    : undefined
});

export async function sendMail(opts: { to: string; subject: string; html?: string; text?: string }) {
  if (!process.env.SMTP_HOST) {
    console.log('SMTP not configured - email would be:', opts);
    return;
  }
  await transport.sendMail({ from: process.env.SMTP_FROM || 'hello@wahrunclub.pk', ...opts });
}
