import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Parts of the PDF library that the app never uses
const NEVER_USED = /node_modules[\\/](?:html2canvas|canvg|dompurify)/;

/**
 * Only scripts of this app can run, and they can only talk to this website and to the database.
 * The rules are in the page, because GitHub Pages has no setting for them. The development
 * server needs more rights, so they are only in the build.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'bvm-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // The page sets dark mode before the first paint with a script of its own
        const ownScripts = Array.from(
          html.matchAll(/<script>([\s\S]*?)<\/script>/g),
          // The browser counts each line end as "\n", also in a file from Windows
          ([, script]) => script!.replaceAll('\r\n', '\n'),
        );
        const hashes = ownScripts.map(
          (script) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
        );
        const rules = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`,
          // The animations write styles into the page
          "style-src 'self' 'unsafe-inline'",
          // Vite can put a small picture into the code
          "img-src 'self' data:",
          "connect-src 'self' https://firestore.googleapis.com",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ];
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: rules.join('; '),
            },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

/**
 * Writes the page and the names of the built files and club logos into
 * `dist/sw.js`. The service worker stores these files on the first visit, so
 * every page and the PDF export also work without internet.
 */
function serviceWorkerPrecache(): Plugin {
  return {
    name: 'bvm-service-worker-precache',
    apply: 'build',
    async writeBundle(options, bundle) {
      const outDir = options.dir ?? 'dist';
      const page = bundle['index.html'];
      if (page?.type !== 'asset') this.error('sw.js: no index.html in the build.');
      const files = Object.values(bundle)
        .filter((item) => item !== page && !item.fileName.endsWith('.map'))
        .filter(
          (item) =>
            item.type === 'asset' ||
            !item.moduleIds.some((id) => NEVER_USED.test(id)),
        )
        .map((item) => `./${item.fileName}`)
        .sort();
      const logos = (await readdir(path.join(outDir, 'logos')))
        .map((name) => `./logos/${name}`)
        .sort();

      const swPath = path.join(outDir, 'sw.js');
      let source = await readFile(swPath, 'utf8');
      const fill = (placeholder: string, value: string) => {
        if (!source.includes(placeholder)) {
          this.error(`sw.js: placeholder ${placeholder} not found.`);
        }
        source = source.replace(placeholder, () => value);
      };
      const toList = (names: string[]) =>
        names.map((name) => JSON.stringify(name)).join(', ');
      fill('/* __BUILD_ASSETS__ */', toList(files));
      fill('/* __CLUB_LOGOS__ */', toList(logos));
      fill("'__PAGE_HTML__'", JSON.stringify(String(page.source)));
      // The ID comes from the whole content, so two different builds never share a cache
      const buildId = createHash('sha256').update(source).digest('hex');
      fill('__BUILD_ID__', buildId.slice(0, 10));
      await writeFile(swPath, source);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy(), serviceWorkerPrecache()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router-dom/') ||
            id.includes('node_modules/react-router/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('node_modules/motion/') ||
            id.includes('node_modules/framer-motion/')
          ) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/zod/')) {
            return 'vendor-zod';
          }
          return undefined;
        },
      },
    },
  },
});
