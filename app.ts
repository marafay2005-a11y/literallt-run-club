import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import csrf from 'csurf';
import rateLimit from 'express-rate-limit';
import prisma from './db';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config();

const app = express();

app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        scriptSrcElem: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'"],
      },
    },
  }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));

// Serve static public assets
const PUBLIC_DIR = path.join(__dirname);
app.use(express.static(PUBLIC_DIR));

// Session store
const sessionConfig: any = {
  name: 'wrc_session',
  secret: process.env.SESSION_SECRET || 'replace_me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 1000 * 60 * 60 // 1 hour - custom inactivity implemented separately
  }
};

if (process.env.NODE_ENV !== 'test') {
  const PgStore = connectPgSimple(session as any);
  sessionConfig.store = new PgStore({
    conString: process.env.DATABASE_URL,
    schemaName: 'public',
    tableName: 'session',
    pruneSessionInterval: 60,
    ...(process.env.DATABASE_URL?.includes('sslmode=') && {
      conObject: {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
      }
    })
  });
}

app.set('trust proxy', 1);

app.use(session(sessionConfig));

// Basic rate limiter for login endpoints (further per-IP failed login logic will be implemented in the route)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.'
});

app.use('/api/admin', loginLimiter);

// CSRF protection middleware (attach to stateful routes)
const csrfProtection = process.env.NODE_ENV === 'test'
  ? (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
  : csrf({ cookie: false });
app.use(csrfProtection);

// Expose CSRF token endpoint for frontend to fetch and include with mutating requests
app.get('/api/csrf-token', (req, res) => {
  try {
    const token = req.csrfToken ? req.csrfToken() : null;
    res.json({ csrfToken: token });
  } catch (e) {
    // If csrf middleware is not attached yet (e.g., for public GETs), generate a token by temporarily calling middleware
    csrf({ cookie: false })(req as any, res as any, () => {
      const token = (req as any).csrfToken ? (req as any).csrfToken() : null;
      res.json({ csrfToken: token });
    });
  }
});

// Routes
import adminAuthRouter from './routes_adminAuth';
import eventsRouter from './routes_events';
import publicRouter from './routes_public';
import adminProtectedRouter from './admin_routes';

// Mount API routes
app.use('/api/admin', adminAuthRouter);
app.use('/api/admin/protected', adminProtectedRouter);
app.use('/api/events', eventsRouter);
app.use('/api/public', publicRouter);

app.get('/_health', (req, res) => res.json({ ok: true }));

// robots.txt - allow all by default unless env blocks
app.get('/robots.txt', (req, res) => {
  const lines = [
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${req.protocol}://${req.get('host')}/sitemap.xml`
  ];
  res.type('text/plain').send(lines.join('\n'));
});

// sitemap.xml - dynamic include of main pages and events
app.get('/sitemap.xml', async (req, res) => {
  try {
    const base = `${req.protocol}://${req.get('host')}`;
    const staticPages = ['/', '/about', '/events', '/gallery', '/shop', '/team', '/contact'];
    const events = await prisma.event.findMany({ where: { isActive: true }, select: { id: true, updatedAt: true } });
    const urls = staticPages.map(p => ({ url: base + p, lastmod: new Date().toISOString() }));
    events.forEach(ev => urls.push({ url: `${base}/events/${ev.id}`, lastmod: (ev as any).updatedAt ? (ev as any).updatedAt.toISOString() : new Date().toISOString() }));
    const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'];
    urls.forEach(u => { xml.push('<url>'); xml.push(`<loc>${u.url}</loc>`); xml.push(`<lastmod>${u.lastmod}</lastmod>`); xml.push('</url>'); });
    xml.push('</urlset>');
    res.type('application/xml').send(xml.join('\n'));
  } catch (err) {
    res.status(500).send('Error generating sitemap');
  }
});

// Serve branded 404 and 500 pages from public if present
app.use((req, res, next) => {
  // If the request is for API routes, pass through; otherwise fallthrough to 404 handler later
  if (req.path.startsWith('/api')) return next();
  next();
});

// 404 handler for non-API requests
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  const p404 = path.join(PUBLIC_DIR, '404.html');
  if (fs.existsSync(p404)) return res.status(404).sendFile(p404);
  res.status(404).send('<h1>404 Not Found</h1><p>Page not found</p>');
});

// Global error handler (render 500 page for non-API requests)
app.use((err: any, req: any, res: any, next: any) => {
  console.error('Unhandled error', err && err.stack ? err.stack : err);
  if (req.path.startsWith('/api')) return res.status(500).json({ error: 'Internal server error' });
  const p500 = path.join(PUBLIC_DIR, '500.html');
  if (fs.existsSync(p500)) return res.status(500).sendFile(p500);
  res.status(500).send('<h1>500 Internal Server Error</h1><p>Something went wrong</p>');
});

export default app;
