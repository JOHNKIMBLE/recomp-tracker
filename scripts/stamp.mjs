// Puts a content hash on the page's own assets, so a CDN can't pair a new index.html with old JS/CSS.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
export function stamp() {
  let html = readFileSync('index.html', 'utf8');
  for (const f of ['assets/style.css', 'assets/app.js']) {
    const v = createHash('sha1').update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 10);
    html = html.replace(new RegExp(`${f.replace('.', '\\.')}(\\?v=[0-9a-f]+)?`, 'g'), `${f}?v=${v}`);
  }
  writeFileSync('index.html', html);
}
if (process.argv[1]?.endsWith('stamp.mjs')) stamp();
