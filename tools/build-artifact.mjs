// Bundles the app into one self-contained HTML file (used for the Claude artifact preview).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const res = await build({
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, write: false, outdir: 'out',
  format: 'iife', target: 'es2020', jsx: 'automatic',
  // Local-only build: blank the backend keys so there's no sign-in, just local
  // storage + save codes. (Also silences esbuild's import.meta-in-iife warning.)
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': '""',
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
