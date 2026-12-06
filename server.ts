import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function loadFirebaseProjectId(): string | null {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return parsed.projectId;
    }
    return null;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();

// Lightweight sliding-window rate limiter for API routes
const rateHits = new Map<string, { count: number; resetAt: number }>();
function apiRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateHits.get(key);
  if (!entry || now > entry.resetAt) {
    rateHits.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > 120) {
    res.status(429).json({ error: 'Rate limit exceeded. Please retry in a minute.' });
    return;
  }
  next();
}

export async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Baseline Security Headers (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use('/api', apiRateLimit);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'meridian-crm',
      dataMode: process.env.CRM_DATA_MODE === 'firebase' ? 'firebase' : 'demo',
      firebaseConfigured: Boolean(firebaseProjectId),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/integrations/status', (_req, res) => {
    res.json({
      gmail_oauth: Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID),
      google_calendar: Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID),
      microsoft_outlook: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_TENANT_ID),
      resend_smtp: Boolean(process.env.EMAIL_PROVIDER_API_KEY && process.env.EMAIL_FROM_ADDRESS),
      stripe_billing: Boolean(process.env.STRIPE_SECRET_KEY),
      algolia_search: Boolean(process.env.SEARCH_PROVIDER_APP_ID),
    });
  });

  app.post('/api/auth/verify', async (req, res) => {
    if (!firebaseProjectId) {
      res.status(503).json({ error: 'Firebase project is not configured on this server.' });
      return;
    }
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      res.status(401).json({ error: 'Missing Authorization Bearer token.' });
      return;
    }
    try {
      const adminApp = getApps().length
        ? getApp()
        : initializeApp({ projectId: firebaseProjectId });
      const decoded = await getAuth(adminApp).verifyIdToken(token);
      res.json({
        valid: true,
        uid: decoded.uid,
        email: decoded.email ?? null,
        emailVerified: Boolean(decoded.email_verified),
      });
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  createServer().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Meridian CRM server listening on http://localhost:${PORT}`);
    });
  });
}
