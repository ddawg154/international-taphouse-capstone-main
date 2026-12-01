// Builds the website into dist/.
//
//   npm run build            one-off production build
//   npm run dev              rebuild on save + local server on http://localhost:5173
//                            that forwards /api to the backend (API_PROXY, default
//                            http://localhost:3000)
//
// Build-time settings (environment variables):
//   API_BASE     where the API lives, e.g. https://itap-api.onrender.com
//                (empty = same site, the default)
//   TRIVIA_URL   fallback address of the trivia app if the API can't say
//                (default http://localhost:5050)

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');
const watch = process.argv.includes('--watch');

// The Drink Finder quiz stays a single page in the repo root; the site serves
// a copy of it at /quiz.html so there is only one version to edit.
const QUIZ_SOURCE = path.resolve(here, '../Drink Finder Quiz');

function copyStatic() {
  fs.mkdirSync(dist, { recursive: true });
  // ?v=<build time> gives the code a new address on every build, so browsers
  // load the new version instead of a copy they saved earlier.
  const v = Date.now().toString(36);
  const html = fs
    .readFileSync(path.join(here, 'index.html'), 'utf8')
    .replace('/assets/app.css"', `/assets/app.css?v=${v}"`)
    .replace('/assets/app.js"', `/assets/app.js?v=${v}"`);
  fs.writeFileSync(path.join(dist, 'index.html'), html);
  fs.cpSync(path.join(here, 'public'), dist, { recursive: true });
  if (fs.existsSync(QUIZ_SOURCE)) fs.copyFileSync(QUIZ_SOURCE, path.join(dist, 'quiz.html'));
}

const options = {
  entryPoints: { app: path.join(here, 'src/main.jsx') },
  bundle: true,
  outdir: path.join(dist, 'assets'),
  format: 'esm',
  target: ['es2020', 'chrome90', 'firefox90', 'safari15'],
  jsx: 'automatic',
  loader: { '.js': 'jsx' },
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  define: {
    'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production'),
    __API_BASE__: JSON.stringify((process.env.API_BASE ?? '').replace(/\/+$/, '')),
    __TRIVIA_URL__: JSON.stringify((process.env.TRIVIA_URL ?? 'http://localhost:5050').replace(/\/+$/, '')),
  },
  logLevel: 'info',
};

fs.rmSync(dist, { recursive: true, force: true });
copyStatic();

if (!watch) {
  await esbuild.build(options);
} else {
  const ctx = await esbuild.context({
    ...options,
    plugins: [{ name: 'copy-static', setup: (b) => b.onEnd(copyStatic) }],
  });
  await ctx.watch();

  const target = new URL(process.env.API_PROXY ?? 'http://localhost:3000');
  const port = Number(process.env.PORT ?? 5173);
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

  http
    .createServer((req, res) => {
      if (req.url.startsWith('/api/')) {
        const proxied = http.request(
          { hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } },
          (up) => {
            res.writeHead(up.statusCode, up.headers);
            up.pipe(res);
          },
        );
        proxied.on('error', () => {
          res.writeHead(502, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: { code: 'api_unreachable', message: `The API at ${target.origin} is not running` } }));
        });
        return req.pipe(proxied);
      }
      const clean = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = path.join(dist, clean);
      if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');
      res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    })
    .listen(port, () => console.log(`Website on http://localhost:${port} (API: ${target.origin})`));
}
