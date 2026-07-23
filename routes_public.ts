import { Router } from 'express';
import prisma from './db';
import { sendMail } from './emailService';

const router = Router();

router.get('/settings', async (req, res) => {
  const s = await prisma.setting.findUnique({ where: { id: 1 } });
  res.json(s || { email: null, phone: null });
});

// Merchandise listing (public)
router.get('/merchandise', async (req, res) => {
  const items = await prisma.merchandise.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(items);
});

// Create order (public checkout)
router.post('/orders', async (req, res) => {
  const { name, email, phone, shippingAddr, merchId, paymentMethod } = req.body;
  if (!name || !email || !phone || !merchId || !paymentMethod) return res.status(400).json({ error: 'Missing required fields' });

  const merch = await prisma.merchandise.findUnique({ where: { id: merchId } });
  if (!merch) return res.status(404).json({ error: 'Merchandise not found' });
  if (merch.stockVolume <= 0) return res.status(400).json({ error: 'Out of stock' });

  // Payment stubs: COD -> CONFIRMED and decrement stock; Others -> PENDING
  const pm = (paymentMethod || '').toUpperCase();
  const status = (pm === 'COD') ? 'CONFIRMED' : 'PENDING';

  // Transaction: create order and if CONFIRMED, decrement stock
  const order = await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({ data: { name, email, phone, shippingAddr, merchId, paymentMethod: pm as any, status: status as any } });
    if (status === 'CONFIRMED') {
      await tx.merchandise.update({ where: { id: merchId }, data: { stockVolume: { decrement: 1 } } });
    }
    return o;
  });

  // Send confirmation emails
  try {
    await sendMail({ to: email, subject: `Order received — ${merch.name}`, html: `<p>Thanks ${name}, your order for ${merch.name} is ${order.status}.</p>` });
    const s = await prisma.setting.findUnique({ where: { id: 1 } });
    const adminEmail = s?.email || process.env.ADMIN_SEED_EMAIL;
    if (adminEmail) await sendMail({ to: adminEmail, subject: 'New Order Received', html: `<p>Order ${order.id} for ${merch.name} (${order.paymentMethod}) — status: ${order.status}</p>` });
  } catch (e) { console.error('Order email error', e); }

  res.json({ ok: true, order });
});

router.post('/membership', async (req, res) => {
  const { name, email, whatsappNumber } = req.body;
  if (!whatsappNumber) return res.status(400).json({ error: 'WhatsApp number is required' });

  const m = await prisma.membership.create({ data: { name, email, whatsappNumber, paymentStatus: 'PENDING' } });

  // Send thank-you email to user
  try {
    if (email) {
      await sendMail({
        to: email,
        subject: 'Wah Run Club — Membership Application Received',
        html: `<p>Hi ${name},</p><p>Thanks for applying to join Wah Run Club. We received your details and will notify you once your membership is approved.</p>`
      });
    }

    // Notify admin
    const s = await prisma.setting.findUnique({ where: { id: 1 } });
    const adminEmail = s?.email || process.env.ADMIN_SEED_EMAIL;
    if (adminEmail) {
      await sendMail({
        to: adminEmail,
        subject: 'New Membership Application',
        html: `<p>New membership application received:</p><ul><li>Name: ${name}</li><li>Email: ${email}</li><li>WhatsApp: ${whatsappNumber}</li></ul>`
      });
    }
  } catch (e) {
    console.error('Membership email error', e);
  }

  res.json({ ok: true, membership: m });
});

// List events (public)
router.get('/events', async (req, res) => {
  try {
    const events = await prisma.event.findMany({ orderBy: { datetime: 'asc' } });
    res.status(200).json(events);
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Failed to fetch events', e);
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Register for an event (public)
router.post('/events/register', async (req, res) => {
  try {
    const { name, email, phone, eventId } = req.body;

    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) return res.status(404).json({ error: 'Event not found' });
    if (event.registeredSlots >= event.totalSlots) return res.status(400).json({ error: 'Event Full' });

    // Generate registration number
    const regNum = `WRC-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000) + 1000}`;

    const registration = await prisma.eventRegistration.create({
      data: {
        name,
        email,
        phone,
        eventId,
        registrationNumber: regNum
      }
    });

    await prisma.event.update({ where: { id: eventId }, data: { registeredSlots: { increment: 1 } } });

    // Send confirmation email
    try {
      await sendMail({
        to: email,
        subject: `Wah Run Club — Registration Confirmed (${event.title})`,
        html: `<p>Hi ${name},</p><p>Thanks for registering for <strong>${event.title}</strong>. Your registration number is <strong>${regNum}</strong>.</p><p>See you at the event!</p>`
      });
    } catch (e) {
      console.error('Failed to send confirmation email', e);
    }

    res.status(200).json({ ok: true, registration });
  } catch (e) {
    console.error('Failed to register for event', e);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
