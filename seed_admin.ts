import dotenv from 'dotenv';
import prisma from './db';
import { hashPassword } from './utils_hash';

dotenv.config();

async function main(){
  const email = process.env.ADMIN_SEED_EMAIL;
  const password = process.env.ADMIN_SEED_PASSWORD;
  if (!email || !password) {
    console.error('Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD in .env');
    process.exit(1);
  }

  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.log('Admin already exists:', email);
    process.exit(0);
  }

  const passHash = await hashPassword(password);
  const admin = await prisma.admin.create({ data: { email, passwordHash: passHash, role: 'admin' } });
  console.log('Created admin:', admin.email);
}

main().catch(e => { console.error(e); process.exit(1); });
