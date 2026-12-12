import { defineConfig, loadEnv, type HtmlTagDescriptor, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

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

/** In development, answer with a clear 503 instead of a raw socket error when the API is not running. */
const apiProxy: ProxyOptions = {
  target: 'http://localhost:4000',
  changeOrigin: false,
  configure(proxy) {
    proxy.on('error', (_err, _req, res) => {
      if (!('writeHead' in res) || res.headersSent) return;
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: { code: 'API_UNAVAILABLE', message: 'The PARTLINK API is not running on port 4000. Start it with "npm run dev" in backend/.' },
        }),
      );
    });
  },
};

// In development the API runs on :4000; proxying keeps cookies first-party (same origin).
export default defineConfig(({ mode }) => ({
  plugins: [react(), siteMeta(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL)],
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
