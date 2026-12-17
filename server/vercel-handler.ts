import type { IncomingMessage, ServerResponse } from 'node:http';
import firebaseConfig from '../firebase-applet-config.json';
import { app } from './app.ts';

// Embed Firebase public config into serverless runtime global cache so cold starts never depend on cwd lookup
const globalCache = globalThis as typeof globalThis & {
  __vmFirebaseConfig?: Record<string, unknown>;
};
globalCache.__vmFirebaseConfig ??= firebaseConfig;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    if (rewrittenPath) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
    } else if (parsed.pathname.startsWith('/api/auth/callback/')) {
      const targetPath = parsed.pathname.replace(/^\/api/, '');
      req.url = `${targetPath}${parsed.search}`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
