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
import { Pool } from 'pg';

dotenv.config();

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
        scriptSrcElem: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
      },
    },
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));

// Serve static public assets
const PUBLIC_DIR = path.join(__dirname);
app.use(express.static(PUBLIC_DIR));

// Base session config
const sessionConfig: session.SessionOptions = {
  name: 'wrc_session',
  secret: process.env.SESSION_SECRET || 'replace_me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production', // true on Render
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60, // 1 hour
  },
};

if (process.env.NODE_ENV !== 'test') {
  const PgStore = connectPgSimple(session);

  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.warn('DATABASE_URL is not set. Falling back to MemoryStore for sessions.');
  } else {
    try {
      /**
       * Important:
       * - DATABASE_URL can include "?sslmode=require" for Prisma.
       * - For node-postgres, we prefer an explicit ssl object.
       *   If you see conflicts, you can strip sslmode from DATABASE_URL for the pool
       *   and rely on ssl: { rejectUnauthorized: false } here.[web:36]
       */
      const pool = new Pool({
        connectionString: databaseUrl,
        ssl: {
          // On Render / many managed Postgres providers, this avoids cert issues.
          // If you have CA certs, replace with { ca: fs.readFileSync('path/to/ca.pem') } etc.[web:36]
          rejectUnauthorized: false,
        },
        // Optional: tune pool if needed
        max: 10,
        idleTimeoutMillis: 30000,
      });

      sessionConfig.store = new PgStore({
        pool,
        schemaName: 'public',
        tableName: 'session',
        createTableIfMissing: true,
        pruneSessionInterval: 60,
      });

      console.log('PostgreSQL session store initialized with SSL.');
    } catch (err) {
      console.error('Failed to initialize PostgreSQL session store, falling back to MemoryStore:', err);
      // Leave sessionConfig.store undefined -> express-session uses in-memory store
    }
  }
}

// Required when behind Render’s proxy so secure cookies & IPs work correctly.[web:32]
app.set('trust proxy', 1);

app.use(session(sessionConfig));

// Basic rate limiter for login endpoints
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
});

app.use('/api/admin', loginLimiter);

// CSRF protection middleware
const csrfProtection =
  process.env.NODE_ENV === 'test'
    ? (_req: express.Request, _res: express.Response, next: express.NextFunction) => next()
    : csrf({ cookie: false });

app.use(csrfProtection);

// CSRF token endpoint for frontend
app.get('/api/csrf-token', csrfProtection, (req, res) => {
  try {
    const token = req.csrfToken();
    res.json({ csrfToken: token });
  } catch (e) {
    console.error('Failed to generate CSRF token:', e);
    res.status(500).json({ error: 'Failed to generate CSRF token' });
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

// robots.txt
app.get('/robots.txt', (req, res) => {
  const lines = [
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${req.protocol}://${req.get('host')}/sitemap.xml`,
  ];
  res.type('text/plain').send(lines.join('\n'));
});

// sitemap.xml
app.get('/sitemap.xml', async (req, res) => {
  try {
    const base = `${req.protocol}://${req.get('host')}`;
    const staticPages = ['/', '/about', '/events', '/gallery', '/shop', '/team', '/contact'];

    const events = await prisma.event.findMany({
      where: { isActive: true },
      select: { id: true, updatedAt: true },
    });

    const urls: { url: string; lastmod: string }[] = staticPages.map(p => ({
      url: base + p,
      lastmod: new Date().toISOString(),
    }));

    events.forEach(ev => {
      urls.push({
        url: `${base}/events/${ev.id}`,
        lastmod: ev.updatedAt ? ev.updatedAt.toISOString() : new Date().toISOString(),
      });
    });

    const xml: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ];
    urls.forEach(u => {
      xml.push('<url>');
      xml.push(`<loc>${u.url}</loc>`);
      xml.push(`<lastmod>${u.lastmod}</lastmod>`);
      xml.push('</url>');
    });
    xml.push('</urlset>');

    res.type('application/xml').send(xml.join('\n'));
  } catch (err) {
    console.error('Error generating sitemap:', err);
    res.status(500).send('Error generating sitemap');
  }
});

// Pass-through for API paths
app.use((req, res, next) => {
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

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error', err && (err as any).stack ? (err as any).stack : err);

  if (req.path.startsWith('/api')) {
    return res.status(500).json({ error: 'Internal server error' });
  }

  const p500 