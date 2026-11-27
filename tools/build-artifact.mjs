// Bundles the app into one self-contained HTML file (used for the Claude artifact preview).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const res = await build({
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, write: false, outdir: 'out',
  format: 'iife', target: 'es2020', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'css' },
});
const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = res.outputFiles.find((f) => f.path.endsWith('.css')).text;
const html = readFileSync('index.html', 'utf8')
  .replace('<script type="module" src="/src/main.tsx"></script>', '')
  .replace('</head>', `<style>${css}</style></head>`)
  .replace('</body>', `<script>${js.replace(/<\/script/gi, '<\\/script')}</script></body>`);
mkdirSync('dist-artifact', { recursive: true });
writeFileSync('dist-artifact/index.html', html);
console.log('wrote dist-artifact/index.html', (html.length / 1024).toFixed(0) + ' KB');
