import { Router } from 'express';
import prisma from './db';
import argon2 from 'argon2';
import rateLimit from 'express-rate-limit';
import { logAdminAction } from './auditService';

const router = Router();

// Basic in-memory failed-login tracker for rate limiting per IP (for demo).
const failedLogins: Record<string, { count: number; firstFailedAt: number }> = {};

const failLimit = 5;
const failWindow = 15 * 60 * 1000; // 15 minutes

function recordFailed(ip: string) {
  const now = Date.now();
  if (!failedLogins[ip]) failedLogins[ip] = { count: 0, firstFailedAt: now };
  failedLogins[ip].count += 1;
}

function isBlocked(ip: string) {
  const rec = failedLogins[ip];
  if (!rec) return false;
  if (Date.now() - rec.firstFailedAt > failWindow) {
    delete failedLogins[ip];
    return false;
  }
  return rec.count >= failLimit;
}

// Login route with TOTP support
import speakeasy from 'speakeasy';
import qrcode from 'qrcode';

// Login route
router.post('/login', async (req, res) => {
  const ip = req.ip;
  if (isBlocked(ip)) return res.status(429).json({ error: 'Too many failed login attempts. Try later.' });

  const { email, password, totp } = req.body;
  const admin = await prisma.admin.findUnique({ where: { email } });
  if (!admin) {
    recordFailed(ip);
    await logAdminAction(email, 'FAILED_LOGIN: no such user', ip);
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  try {
    const ok = await argon2.verify(admin.passwordHash, password);
    if (!ok) {
      recordFailed(ip);
      await logAdminAction(email, 'FAILED_LOGIN: bad password', ip);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // If admin has TOTP configured, require totp
    if (admin.totpSecret) {
      if (!totp) {
        await logAdminAction(email, 'FAILED_LOGIN: totp missing', ip);
        return res.status(401).json({ error: 'TOTP code required' });
      }
      const verified = speakeasy.totp.verify({ secret: admin.totpSecret, encoding: 'base32', token: totp, window: 1 });
      if (!verified) {
        recordFailed(ip);
        await logAdminAction(email, 'FAILED_LOGIN: bad totp', ip);
        return res.status(401).json({ error: 'Invalid TOTP' });
      }
    }

    // Regenerate session for rotation
    req.session.regenerate((err) => {
      if (err) {
        console.error('session regen error', err);
      }
      // attach minimal session info
      (req.session as any).user = { id: admin.id, email: admin.email, role: admin.role };
      (req.session as any).lastActivity = Date.now();

      // reset failed login counter for this IP on success
      try { delete failedLogins[ip]; } catch(e){}

      logAdminAction(admin.email, 'LOGIN_SUCCESS', ip);

      res.json({ ok: true });
    });
  } catch (e) {
    recordFailed(ip);
    await logAdminAction(email, 'FAILED_LOGIN: error', ip);
    return res.status(500).json({ error: 'Internal error' });
  }
});

// TOTP setup: create secret and return QR data (requires authenticated admin session)
router.post('/totp/setup', async (req, res) => {
  const sessionUser = (req.session as any)?.user;
  if (!sessionUser) return res.status(401).json({ error: 'Login required to setup TOTP' });
  const email = sessionUser.email;
  const admin = await prisma.admin.findUnique({ where: { email } });
  if (!admin) return res.status(404).json({ error: 'Admin not found' });

  // Create a temporary secret and store in session for verification
  const secret = speakeasy.generateSecret({ name: `Wah Run Club (${email})` });
  (req.session as any).totpSetup = { secret: secret.base32 };
  const otpauth = secret.otpauth_url;
  const qr = await qrcode.toDataURL(otpauth);
  res.json({ ok: true, qr, secret: secret.base32 });
});

// TOTP enable: verify code and persist secret to admin record (requires authenticated session)
router.post('/totp/enable', async (req, res) => {
  const sessionUser = (req.session as any)?.user;
  if (!sessionUser) return res.status(401).json({ error: 'Login required to enable TOTP' });
  const email = sessionUser.email;
  const { token } = req.body;
  const setup = (req.session as any)?.totpSetup;
  if (!setup || !setup.secret) return res.status(400).json({ error: 'No TOTP setup in progress' });
  const verified = speakeasy.totp.verify({ secret: setup.secret, encoding: 'base32', token, window: 1 });
  if (!verified) return res.status(400).json({ error: 'Invalid token' });
  await prisma.admin.update({ where: { email }, data: { totpSecret: setup.secret } });
  delete (req.session as any).totpSetup;
  await logAdminAction(email, 'TOTP_ENABLED', req.ip);
  res.json({ ok: true });
});

// Logout
router.post('/logout', (req, res) => {
  const u = (req.session as any)?.user?.email;
  req.session.destroy((err) => {
    if (err) console.error(err);
    logAdminAction(u, 'LOGOUT', req.ip).catch(() => {});
    res.clearCookie('wrc_session');
    res.json({ ok: true });
  });
});

// Session check: return current user info if authenticated
router.get('/session', (req, res) => {
  const user = (req.session as any)?.user;
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  res.json({ email: user.email, role: user.role, id: user.id });
});

export default router;
