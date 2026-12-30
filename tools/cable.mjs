// Live reload over the USB cable: the tablet shows the files in this folder and reloads when one is saved.
// Plug in, allow USB debugging, run "npm run cable", then turn on Settings > App > Cable testing on the tablet.
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url)), port = +process.env.PORT || 8123, SHOWN = ['index.html', 'manifest.webmanifest', 'css', 'fonts', 'icons', 'js', 'vendor'];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const newest = (p) => { const s = statSync(p); return s.isDirectory() ? Math.max(0, ...readdirSync(p).map((f) => newest(join(p, f)))) : s.mtimeMs; };
createServer((q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).split(sep).filter(Boolean).join(sep) || 'index.html';
  try {
    if (path === '__changed') return r.end(String(Math.max(...SHOWN.map((f) => newest(join(root, f))))));
    if (!SHOWN.includes(path.split(sep)[0])) throw 0;
    const data = readFileSync(join(root, path)); r.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream'); r.setHeader('Cache-Control', 'no-store'); r.end(data);
  } catch { r.statusCode = 404; r.end(); }
}).listen(port, '127.0.0.1', () => {
  const a = spawnSync('adb', ['reverse', 'tcp:8123', `tcp:${port}`], { encoding: 'utf8' });
  console.log(a.error ? 'adb was not found. Install Android platform-tools first.' : a.status ? `The tablet is not connected: ${a.stderr.trim()}` : 'The tablet can see this folder. Save a file and it reloads.');
});
