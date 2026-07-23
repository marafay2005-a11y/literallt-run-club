import { Router } from 'express';
import prisma from './db';
import sessionTimeout from './middleware_sessionTimeout';
import { logAdminAction } from './auditService';
import multer from 'multer';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import AWS from 'aws-sdk';
import path from 'path';
import fs from 'fs';

const router = Router();

// Middleware to require admin session
router.use((req, res, next) => {
  const user = (req.session as any)?.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
});

router.use(sessionTimeout);

// Create event
router.post('/events', async (req, res) => {
  const { title, description, datetime, imageUrl, totalSlots, enableCountdown } = req.body;
  const e = await prisma.event.create({ data: { title, description, datetime: new Date(datetime), imageUrl, totalSlots: Number(totalSlots || 0), enableCountdown: !!enableCountdown } });
  await logAdminAction((req.session as any).user.email, `CREATE_EVENT ${e.id}`, req.ip);
  res.json({ ok: true, event: e });
});

// Update event
router.patch('/events/:id', async (req, res) => {
  const id = req.params.id;
  const payload = req.body;
  const e = await prisma.event.update({ where: { id }, data: payload });
  await logAdminAction((req.session as any).user.email, `UPDATE_EVENT ${id}`, req.ip);
  res.json({ ok: true, event: e });
});

// Delete event (require password re-auth)
router.delete('/events/:id', async (req, res) => {
  const id = req.params.id;
  const { password } = req.body;
  const user = (req.session as any).user;
  if (!password) return res.status(400).json({ error: 'Password required for destructive actions' });
  const admin = await prisma.admin.findUnique({ where: { email: user.email } });
  if (!admin) return res.status(401).json({ error: 'Unauthorized' });
  const ok = await (await import('argon2')).verify(admin.passwordHash, password);
  if (!ok) return res.status(401).json({ error: 'Re-authentication failed' });

  await prisma.event.delete({ where: { id } });
  await logAdminAction((req.session as any).user.email, `DELETE_EVENT ${id}`, req.ip);
  res.json({ ok: true });
});

// Export registrations CSV/XLSX
import ExcelJS from 'exceljs';
router.get('/events/:id/export', async (req, res) => {
  const id = req.params.id;
  const regs = await prisma.eventRegistration.findMany({ where: { eventId: id } });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Registrations');
  sheet.columns = [
    { header: 'Registration ID', key: 'registrationNumber', width: 30 },
    { header: 'Name', key: 'name', width: 30 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Phone', key: 'phone', width: 20 },
    { header: 'Created At', key: 'createdAt', width: 25 }
  ];
  regs.forEach(r => sheet.addRow({ registrationNumber: r.registrationNumber, name: r.name, email: r.email, phone: r.phone, createdAt: r.createdAt }));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=registrations-${id}.xlsx`);
  await workbook.xlsx.write(res);
  res.end();
  await logAdminAction((req.session as any).user.email, `EXPORT_REGISTRATIONS ${id}`, req.ip);
});

// Settings update (email/phone)
router.patch('/settings', async (req, res) => {
  const { email, phone } = req.body;
  const s = await prisma.setting.upsert({ where: { id: 1 }, update: { email, phone }, create: { id: 1, email, phone } });
  await logAdminAction((req.session as any).user.email, `UPDATE_SETTINGS`, req.ip);
  res.json({ ok: true, settings: s });
});

// Merchandise CRUD
router.get('/merchandise', async (req, res) => {
  const items = await prisma.merchandise.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(items);
});
router.post('/merchandise', async (req, res) => {
  const { name, description, price, stockVolume, imageUrl } = req.body;
  const m = await prisma.merchandise.create({ data: { name, description, price: Number(price), stockVolume: Number(stockVolume), imageUrl } });
  await logAdminAction((req.session as any).user.email, `CREATE_MERCH ${m.id}`, req.ip);
  res.json({ ok: true, merch: m });
});
router.patch('/merchandise/:id', async (req, res) => {
  const id = req.params.id;
  const m = await prisma.merchandise.update({ where: { id }, data: req.body });
  await logAdminAction((req.session as any).user.email, `UPDATE_MERCH ${id}`, req.ip);
  res.json({ ok: true, merch: m });
});
router.delete('/merchandise/:id', async (req, res) => {
  const id = req.params.id;
  await prisma.merchandise.delete({ where: { id } });
  await logAdminAction((req.session as any).user.email, `DELETE_MERCH ${id}`, req.ip);
  res.json({ ok: true });
});

// Orders management
router.get('/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    include: { merchandise: { select: { name: true, price: true, imageUrl: true } } }
  });
  res.json(orders);
});
router.patch('/orders/:id/status', async (req, res) => {
  const id = req.params.id;
  const { status } = req.body;
  // Validate status
  if (!['PENDING','CONFIRMED','SHIPPED','DELIVERED','CANCELLED'].includes(status)) return res.status(400).json({ error: 'Invalid status' });

  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.order.update({ where: { id }, data: { status } as any });
    // If moving to CONFIRMED, decrement stock (idempotent check)
    if (status === 'CONFIRMED' && order.status !== 'CONFIRMED') {
      await tx.merchandise.update({ where: { id: order.merchId }, data: { stockVolume: { decrement: 1 } } });
    }
    return u;
  });

  await logAdminAction((req.session as any).user.email, `UPDATE_ORDER_STATUS ${id} -> ${status}`, req.ip);
  res.json({ ok: true, order: updated });
});

// Gallery CRUD
router.get('/gallery', async (req, res) => { const items = await prisma.galleryItem.findMany({ orderBy: { order: 'asc' } }); res.json(items); });
router.post('/gallery', async (req, res) => { const { title, imageUrl, caption, order } = req.body; const g = await prisma.galleryItem.create({ data: { title, imageUrl, caption, order: Number(order || 0) } }); await logAdminAction((req.session as any).user.email, `CREATE_GALLERY ${g.id}`, req.ip); res.json({ ok: true, item: g }); });
router.patch('/gallery/:id', async (req, res) => { const id=req.params.id; const g = await prisma.galleryItem.update({ where:{id}, data:req.body }); await logAdminAction((req.session as any).user.email, `UPDATE_GALLERY ${id}`, req.ip); res.json({ ok:true, item:g }); });
router.delete('/gallery/:id', async (req, res) => { const id=req.params.id; await prisma.galleryItem.delete({ where:{id} }); await logAdminAction((req.session as any).user.email, `DELETE_GALLERY ${id}`, req.ip); res.json({ ok:true }); });

// Timeline CRUD
router.get('/timeline', async (req, res) => { const items = await prisma.timelineEntry.findMany({ orderBy: { order: 'asc' } }); res.json(items); });
router.post('/timeline', async (req, res) => { const { title, body, date, order } = req.body; const t = await prisma.timelineEntry.create({ data: { title, body, date: new Date(date), order: Number(order || 0) } }); await logAdminAction((req.session as any).user.email, `CREATE_TIMELINE ${t.id}`, req.ip); res.json({ ok: true, item: t }); });
router.patch('/timeline/:id', async (req, res) => { const id=req.params.id; const t = await prisma.timelineEntry.update({ where:{id}, data:req.body }); await logAdminAction((req.session as any).user.email, `UPDATE_TIMELINE ${id}`, req.ip); res.json({ ok:true, item:t }); });
router.delete('/timeline/:id', async (req, res) => { const id=req.params.id; await prisma.timelineEntry.delete({ where:{id} }); await logAdminAction((req.session as any).user.email, `DELETE_TIMELINE ${id}`, req.ip); res.json({ ok:true }); });

// Team members CRUD
router.get('/team', async (req, res) => { const items = await prisma.teamMember.findMany({ orderBy: { order: 'asc' } }); res.json(items); });
router.post('/team', async (req, res) => {
  const { name, role, bio, avatarUrl, order, socialLinks } = req.body;
  const tm = await prisma.teamMember.create({ data: { name, role, bio, avatarUrl, order: Number(order || 0), socialLinks: socialLinks ?? undefined } as any });
  await logAdminAction((req.session as any).user.email, `CREATE_TEAM ${tm.id}`, req.ip);
  res.json({ ok: true, item: tm });
});
router.patch('/team/:id', async (req, res) => {
  const id = req.params.id;
  const { name, role, bio, avatarUrl, order, socialLinks } = req.body;
  const data: any = {};
  if (name !== undefined) data.name = name;
  if (role !== undefined) data.role = role;
  if (bio !== undefined) data.bio = bio;
  if (avatarUrl !== undefined) data.avatarUrl = avatarUrl;
  if (order !== undefined) data.order = Number(order || 0);
  if (socialLinks !== undefined) data.socialLinks = socialLinks;
  const tm = await prisma.teamMember.update({ where: { id }, data });
  await logAdminAction((req.session as any).user.email, `UPDATE_TEAM ${id}`, req.ip);
  res.json({ ok: true, item: tm });
});
router.delete('/team/:id', async (req, res) => {
  const id = req.params.id;
  const { password } = req.body;
  const user = (req.session as any).user;
  if (!password) return res.status(400).json({ error: 'Password required for destructive actions' });
  const admin = await prisma.admin.findUnique({ where: { email: user.email } });
  if (!admin) return res.status(401).json({ error: 'Unauthorized' });
  const ok = await (await import('argon2')).verify(admin.passwordHash, password);
  if (!ok) return res.status(401).json({ error: 'Re-authentication failed' });

  await prisma.teamMember.delete({ where: { id } });
  await logAdminAction((req.session as any).user.email, `DELETE_TEAM ${id}`, req.ip);
  res.json({ ok: true });
});

// Announcements CRUD
router.get('/announcements', async (req, res) => { const items = await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' } }); res.json(items); });
router.post('/announcements', async (req, res) => { const { title, body, isActive } = req.body; const a = await prisma.announcement.create({ data: { title, body, isActive: !!isActive } }); await logAdminAction((req.session as any).user.email, `CREATE_ANNOUNCEMENT ${a.id}`, req.ip); res.json({ ok: true, item: a }); });
router.patch('/announcements/:id', async (req, res) => { const id=req.params.id; const a = await prisma.announcement.update({ where:{id}, data:req.body }); await logAdminAction((req.session as any).user.email, `UPDATE_ANNOUNCEMENT ${id}`, req.ip); res.json({ ok:true, item:a }); });
router.delete('/announcements/:id', async (req, res) => { const id=req.params.id; await prisma.announcement.delete({ where:{id} }); await logAdminAction((req.session as any).user.email, `DELETE_ANNOUNCEMENT ${id}`, req.ip); res.json({ ok:true }); });

// File upload endpoint (images only). Uses sharp to generate responsive sizes and WebP/AVIF; stores to S3 if configured or local /public/uploads

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }); // 5MB limit

// Helper to upload buffer to S3 or local disk
const s3Configured = !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_S3_BUCKET);
let s3: AWS.S3 | null = null;
if (s3Configured) {
  s3 = new AWS.S3({ region: process.env.AWS_REGION || 'us-east-1' });
}

router.post('/uploads', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const mime = req.file.mimetype || '';
    if (!mime.startsWith('image/')) return res.status(400).json({ error: 'Invalid file type' });

    const id = uuidv4();
    const sizes = [320, 640, 1200];
    const baseName = `${id}`;
    const uploads: any = {};
    const bucket = process.env.AWS_S3_BUCKET;
    const basePath = process.env.UPLOADS_BASE_PATH || `uploads`;

    for (const w of sizes) {
      const resized = await sharp(req.file.buffer).resize({ width: w }).webp({ quality: 80 }).toBuffer();
      const filename = `${baseName}-w${w}.webp`;
      if (s3 && bucket) {
        const key = `${basePath}/${filename}`;
        await s3.upload({ Bucket: bucket, Key: key, Body: resized, ContentType: 'image/webp', ACL: 'public-read' }).promise();
        uploads[`w${w}`] = `${process.env.AWS_CLOUDFRONT_URL || `https://${bucket}.s3.amazonaws.com`}/${key}`;
      } else {
        // write to local public uploads
        const outDir = path.join(__dirname, 'public', basePath);
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        const outPath = path.join(outDir, filename);
        fs.writeFileSync(outPath, resized);
        uploads[`w${w}`] = `/public/${basePath}/${filename}`.replace(/\\/g, '/');
      }
    }

    // also store original resized to 1200 as fallback
    const originalUrl = uploads['w1200'];

    const result = { id: baseName, urls: uploads, original: originalUrl };
    await logAdminAction((req.session as any).user.email, `UPLOAD_IMAGE ${result.id}`, req.ip);
    res.json({ ok: true, upload: result });
  } catch (err) {
    console.error('upload error', err);
    res.status(500).json({ error: 'Upload failed' });
  }
});

// Memberships management
router.get('/memberships', async (req, res) => {
  const items = await prisma.membership.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(items);
});
router.patch('/memberships/:id', async (req, res) => {
  const id = req.params.id;
  const { approvalStatus, paymentStatus } = req.body;
  const m = await prisma.membership.update({ where: { id }, data: { approvalStatus: approvalStatus || undefined, paymentStatus: paymentStatus || undefined } });
  await logAdminAction((req.session as any).user.email, `UPDATE_MEMBERSHIP ${id} -> ${m.approvalStatus}`, req.ip);
  res.json({ ok: true, membership: m });
});

// Audit logs view
router.get('/audit-logs', async (req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 500 });
  res.json(logs);
});

export default router;
