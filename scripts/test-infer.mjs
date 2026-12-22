// Scores the name matcher on projects whose game a curated list already names: node scripts/test-infer.mjs [-v]
import { readFileSync } from 'node:fs';
import { makeNamer, squash } from './infer.mjs';
const P = JSON.parse(readFileSync('data/projects.json', 'utf8')).projects.filter((p) => p.kind === 'port');
const clean = (t) => t.replace(/\s*\(.*$/, '').replace(/\s+(PC Port|Recomp(iled)?|Decomp(ilation)?)$/i, '').trim();
const gold = P.filter((p) => ['adg', 'seed', 'recompendium', 'recomplauncher'].includes(p.source) && p.note && !p.games && squash(clean(p.game)) !== squash(p.project));
const uses = new Map(); for (const p of gold) { const k = squash(clean(p.game)); uses.set(k, (uses.get(k) ?? 0) + 1); }
const namer = makeNamer(gold.map((p) => clean(p.game)));
let right = 0, wrong = 0, none = 0; const bad = [];
for (const p of gold) {
  const k = squash(clean(p.game));
  // if only this project knows the title, hide it: that is the real-world case that tempts a wrong sequel
  const g = namer({ project: p.project, url: p.url, description: p.note }, { hide: uses.get(k) === 1 ? k : null });
  if (!g) none++; else if (squash(g) === k) right++; else { wrong++; bad.push(`${g}  !=  ${p.game}  | ${p.project} | ${p.note.slice(0, 110)}`); }
}
console.log(`names: ${gold.length} known; ${right} right, ${wrong} different, ${none} left alone -> ${(100 * right / (right + wrong)).toFixed(1)}% of answers right`);
if (process.argv.includes('-v')) console.log(bad.join('\n'));
if (right / (right + wrong) < 0.9) { console.error('name matcher is below 90%'); process.exit(1); }
