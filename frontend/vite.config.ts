import { connect } from 'node:net';
import { createLogger, defineConfig, loadEnv, type HtmlTagDescriptor, type Logger, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const API_PORT = 8000;

/** Public, indexable routes. Everything under /app is private and kept out of search engines. */
const PUBLIC_ROUTES = ['/', '/register', '/login', '/privacy', '/terms'];

/**
 * Search and social metadata. robots.txt is always emitted; the sitemap, canonical URL and absolute
 * Open Graph URLs need the public origin, so they are produced only when VITE_SITE_URL is set.
 */
function siteMeta(siteUrl: string | undefined): Plugin {
  const origin = siteUrl?.trim().replace(/\/+$/, '') || undefined;
  return {
    name: 'partlink-site-meta',
    transformIndexHtml() {
      const image = `${origin ?? ''}/brand/og-image.png`;
      const tags: HtmlTagDescriptor[] = [
        { tag: 'meta', attrs: { property: 'og:image', content: image }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'twitter:image', content: image }, injectTo: 'head' },
      ];
      if (origin) {
        tags.push(
          { tag: 'link', attrs: { rel: 'canonical', href: `${origin}/` }, injectTo: 'head' },
          { tag: 'meta', attrs: { property: 'og:url', content: `${origin}/` }, injectTo: 'head' },
        );
      }
      return tags;
    },
    generateBundle() {
      const robots = ['User-agent: *', 'Allow: /', 'Disallow: /app/', 'Disallow: /api/', 'Disallow: /uploads/'];
      if (origin) robots.push('', `Sitemap: ${origin}/sitemap.xml`);
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
      if (origin) {
        const urls = PUBLIC_ROUTES.map((r) => `  <url><loc>${origin}${r}</loc></url>`).join('\n');
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
        });
      }
    },
  };
}

/** True when something accepts connections on the API port. */
function apiIsUp(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port: API_PORT, host: 'localhost' });
    socket.setTimeout(500);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForApi(ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await apiIsUp()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/**
 * Development only: while the backend is starting, API requests wait for it (up to 30 s)
 * instead of failing at once. The backend itself is started separately with `npm run dev` in backend/.
 */
function devApi(): Plugin {
  return {
    name: 'partlink-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (!req.url || !/^\/(api|uploads)(\/|\?|$)/.test(req.url)) return next();
        void apiIsUp()
          .then((up) => (up ? true : waitForApi(30_000)))
          .finally(() => next());
      });
    },
  };
}

/** Replaces Vite's stack trace for an unreachable API with one short, rate-limited warning. */
function devLogger(): Logger {
  const logger = createLogger();
  const error = logger.error.bind(logger);
  let lastWarned = 0;
  logger.error = (msg, options) => {
    if (msg.includes('http proxy error') && msg.includes('ECONNREFUSED')) {
      if (Date.now() - lastWarned > 10_000) {
        lastWarned = Date.now();
        logger.warn(`API not reachable on :${API_PORT}. Check the backend output above.`, { timestamp: true });
      }
      return;
    }
    error(msg, options);
  };
  return logger;
}

/** In development, answer with a clear 503 instead of a raw socket error when the API is not running. */
const apiProxy: ProxyOptions = {
  target: `http://localhost:${API_PORT}`,
  changeOrigin: false,
  configure(proxy) {
    proxy.on('error', (_err, _req, res) => {
      if (!('writeHead' in res) || res.headersSent) return;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: { code: 'API_UNAVAILABLE', message: 'The PARTLINK API is not running on port 8000. Start it with "npm run dev" in backend/.' },
        }),
      );
    });
  },
};

// In development the API runs on :8000; proxying keeps cookies first-party (same origin).
export default defineConfig(({ mode }) => ({
  customLogger: devLogger(),
  plugins: [react(), devApi(), siteMeta(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL)],
  server: {
    port: 5173,
    proxy: {
      '/api': apiProxy,
      '/uploads': apiProxy,
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/leaflet')) return 'leaflet';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react';
          return undefined;
        },
      },
    },
  },
}));
