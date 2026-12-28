import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

// Content-Security-Policy (production build only; the dev server needs inline scripts).
// It limits where the page may send data, so even a bug could not send an API key to an unknown server.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob: https://kalkandam.in https://*.kalkandam.in",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data: https://generativelanguage.googleapis.com https://api.groq.com https://openrouter.ai https://kalkandam.in https://*.kalkandam.in https://raw.githubusercontent.com https://api.github.com https://cdn.jsdelivr.net https://tessdata.projectnaptha.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-src 'none'",
].join('; ');
const cspPlugin = () => ({
  name: 'msx-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />`),
});

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

// base './' keeps every asset URL relative, so the same build works on Vercel,
// from a sub-path, and later inside a desktop (Electron/Tauri) shell.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __REPO__: JSON.stringify(process.env.GITHUB_REPOSITORY ?? ''),
    __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  plugins: [react(), tailwindcss(), cspPlugin()],
  build: { chunkSizeWarningLimit: 1200 },
});
