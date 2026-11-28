// Bundles the app into one self-contained HTML file (used for the Claude artifact preview).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Pull the (public) Supabase values out of .env so the standalone can still SYNC
// via the anon key — without enabling the Google sign-in button (OAuth is blocked
// at school). Sign-in stays off (VITE_SUPABASE_* blanked); sync uses VITE_SYNC_*.
const envVal = (name) => {
  try {
    return readFileSync('.env', 'utf8').match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
  } catch {
    return '';
  }
};
const SYNC_URL = envVal('VITE_SUPABASE_URL');
const SYNC_KEY = envVal('VITE_SUPABASE_ANON_KEY');

const res = await build({
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, write: false, outdir: 'out',
  format: 'iife', target: 'es2020', jsx: 'automatic',
  // Local-only build: no sign-in UI (blank VITE_SUPABASE_*), but keep cross-device
  // sync working by handing the same values to sync.ts as VITE_SYNC_*.
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': '""',
    'import.meta.env.VITE_SYNC_URL': JSON.stringify(SYNC_URL),
    'import.meta.env.VITE_SYNC_KEY': JSON.stringify(SYNC_KEY),
  },
  loader: { '.css': 'css' },
});
const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = res.outputFiles.find((f) => f.path.endsWith('.css')).text;
// Use function replacements so `$`-sequences in the minified CSS/JS (e.g. "$&",
// "$1") aren't interpreted as String.replace special patterns.
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('index.html', 'utf8')
  .replace('<script type="module" src="/src/main.tsx"></script>', '')
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace('</body>', () => `<script>${safeJs}</script></body>`);
mkdirSync('dist-artifact', { recursive: true });
writeFileSync('dist-artifact/index.html', html);
console.log('wrote dist-artifact/index.html', (html.length / 1024).toFixed(0) + ' KB');
