import { Router } from 'express';
import prisma from './db';

const router = Router();

// Get single event
router.get('/:id', async (req, res) => {
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event) return res.status(404).json({ error: 'Event not found' });
  res.json(event);
});

export default router;
