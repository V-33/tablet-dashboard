// Rewrites sw.js (offline copy for browsers) and update.json (the list the Android app checks). Run after any change: npm run sw
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root));
const list = ['css', 'fonts', 'icons', 'js'].flatMap((d) => readdirSync(new URL(d, root)).map((f) => `${d}/${f}`)).filter((f) => !f.endsWith('LICENSE'));
const files = ['index.html', 'manifest.webmanifest', 'vendor/pdf/pdf.min.mjs', 'vendor/pdf/pdf.worker.min.mjs', ...list].sort();
const hash = createHash('sha256'); files.forEach((f) => hash.update(f).update(read(f)));
writeFileSync(new URL('sw.js', root), read('tools/sw.template.js').toString().replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files])));

const extra = ['wasm', 'standard_fonts'].flatMap((d) => readdirSync(new URL(`vendor/pdf/${d}`, root)).filter((f) => !f.startsWith('LICENSE')).map((f) => `vendor/pdf/${d}/${f}`));
const sums = Object.fromEntries([...files, ...extra].sort().map((f) => [f, createHash('sha256').update(read(f)).digest('hex')]));
const old = existsSync(new URL('update.json', root)) ? JSON.parse(read('update.json')) : { build: 0, files: {} };
if (JSON.stringify(old.files) !== JSON.stringify(sums)) writeFileSync(new URL('update.json', root), `${JSON.stringify({ build: old.build + 1, shell: 1, files: sums }, null, 1)}\n`);
