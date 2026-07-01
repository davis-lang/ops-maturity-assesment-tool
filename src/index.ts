import { Hono } from 'hono';
import { serveStatic } from 'hono/cloudflare-workers';
import type { Env } from './types';
import publicRoutes from './public';
import adminRoutes from './admin';
// @ts-ignore — injected by wrangler at build time
import manifest from '__STATIC_CONTENT_MANIFEST';

type HonoEnv = { Bindings: Env };

const app = new Hono<HonoEnv>();

// Static assets
app.get('/assets/*', serveStatic({ root: './', manifest }));

// Assessment routes
app.route('/', publicRoutes);

// Admin routes
app.route('/admin', adminRoutes);

// Root — redirect to assessment
app.get('/', (c) => c.redirect('/assess'));

app.notFound((c) => c.text('Not found', 404));
app.onError((err, c) => {
  console.error(err);
  return c.text('Internal server error', 500);
});

export default app;
