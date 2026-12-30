// Rewrites sw.js so that every change to the app gets a new offline copy. Run: npm run sw
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const list = ['css', 'fonts', 'icons', 'js'].flatMap((d) => readdirSync(new URL(d, root)).map((f) => `${d}/${f}`)).filter((f) => !f.endsWith('LICENSE'));
const files = ['index.html', 'manifest.webmanifest', 'vendor/pdf/pdf.min.mjs', 'vendor/pdf/pdf.worker.min.mjs', ...list].sort();
const hash = createHash('sha256'); files.forEach((f) => hash.update(f).update(readFileSync(new URL(f, root))));
const t = readFileSync(new URL('tools/sw.template.js', root), 'utf8');
writeFileSync(new URL('sw.js', root), t.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files])));
