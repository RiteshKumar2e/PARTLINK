import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createLogger, defineConfig, loadEnv, type HtmlTagDescriptor, type Logger, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const API_PORT = 8000;
const BACKEND_DIR = fileURLToPath(new URL('../backend', import.meta.url));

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

// Kept on globalThis so a Vite config reload does not start a second backend.
const holder = ((globalThis as typeof globalThis & { __partlinkApi?: { child?: ChildProcess } }).__partlinkApi ??= {});

function stopBackend(): void {
  const child = holder.child;
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else process.kill(-child.pid, 'SIGTERM');
}

function startBackend(logger: Logger): void {
  if (holder.child && holder.child.exitCode === null) return;
  logger.info(`  ➜  API:     starting the backend on http://localhost:${API_PORT}/`);
  const child = spawn('npm', ['run', 'dev'], {
    cwd: BACKEND_DIR,
    shell: true,
    stdio: ['ignore', 'inherit', 'inherit'],
    detached: process.platform !== 'win32',
  });
  holder.child = child;
  child.once('exit', () => {
    if (holder.child === child) holder.child = undefined;
  });
  process.once('exit', stopBackend);
}

/**
 * Development only: `npm run dev` here also starts the backend when nothing is listening on the API
 * port, and API requests wait (up to 30 s) while the backend boots or restarts instead of failing.
 * A backend you start yourself in another terminal is detected and left alone.
 */
function devApi(): Plugin {
  return {
    name: 'partlink-dev-api',
    apply: 'serve',
    configureServer(server) {
      const ready = apiIsUp().then((up) => {
        if (!up) startBackend(server.config.logger);
      });
      server.middlewares.use((req, _res, next) => {
        if (!req.url || !/^\/(api|uploads)(\/|\?|$)/.test(req.url)) return next();
        void ready
          .then(async () => {
            if (!(await apiIsUp())) await waitForApi(30_000);
          })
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
