import { Request, Response, NextFunction } from 'express';

// Middleware to expire session after 30 minutes of inactivity
export default function sessionTimeoutMiddleware(req: Request, res: Response, next: NextFunction){
  try {
    const session = (req as any).session;
    if (!session || !session.user) return next();

    const last = session.lastActivity || Date.now();
    const idleLimit = 30 * 60 * 1000; // 30 minutes
    if (Date.now() - last > idleLimit) {
      // destroy session
      session.destroy((err: any) => {
        // ignore error
      });
      return res.status(440).json({ error: 'Session expired due to inactivity' });
    }

    // update lastActivity
    session.lastActivity = Date.now();
    next();
  } catch (e) {
    next();
  }
}
