import prisma from './db';

export async function logAdminAction(adminEmail: string | undefined, action: string, ip?: string) {
  try {
    await prisma.auditLog.create({ data: { adminEmail, action, ipAddress: ip } });
  } catch (e) {
    console.error('Failed to write audit log', e);
  }
}
