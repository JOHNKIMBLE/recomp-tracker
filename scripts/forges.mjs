// Finds projects that aren't on GitHub: GitLab, Codeberg and self-hosted servers. Also works out where
// projects went after they left GitHub.
//
//   node scripts/forges.mjs              run now
//   node scripts/forges.mjs --if-older 6 skip unless data/forges.json is at least 6 days old
//
// Where it looks:
//   1. GitLab's search and topics, and Codeberg's search (often switched off when Codeberg is busy: then
//      last week's Codeberg results are kept).
//   2. Self-hosted servers. There is no search engine for these, so it starts from links in the READMEs we
//      already read (data/forge-links.json, written by build.mjs) and lists what else is on those servers.
// What it keeps: active, real code, some sign of use, about a game port or recomp, not a mirror of
// something already listed. The rest goes to "rejected" with the reason.
// "moved" maps a repo that vanished from GitHub to its new address, only when the owner or the project's own
// website says so. A stranger's re-upload under the same name is not followed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { squash } from './infer.mjs';
import { politeGet, gitlabProjects, isClosed } from './polite.mjs';

const OUT = 'data/forges.json';
const TOKEN = process.env.GITHUB_TOKEN;
const read = (f, or) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : or);
const prev = read(OUT, { accepted: [], rejected: {}, moved: {} });
const olderArg = process.argv.indexOf('--if-older');
if (olderArg > 0 && prev.generated && (Date.now() - Date.parse(prev.generated)) / 864e5 < Number(process.argv[olderArg + 1])) {
  console.log(`forges: last run ${prev.generated}, skipping`);
  process.exit(0);
}
const days = (d) => (d ? (Date.now() - Date.parse(d)) / 864e5 : Infinity);
const get = politeGet;
const quiet = (p, or) => p.catch(() => or);
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}
const gh = (path) => get(`https://api.github.com/${path}`, { headers: TOKEN ? { authorization: `bearer ${TOKEN}` } : {} });

// ---------- what we already list ----------
const isGitlab = (host) => /^gitlab\./.test(host);
const keyOf = (u) => { try { const x = new URL(u); const p = x.pathname.split('/-/')[0].split('/').filter(Boolean); return `${x.hostname}/${(isGitlab(x.hostname) ? p : p.slice(0, 2)).join('/')}`.toLowerCase().replace(/\.git$/, ''); } catch { return null; } };
const listed = read('data/projects.json', { projects: [] }).projects.filter((p) => p.url);
const tail = (k) => squash(k.split('/').pop()), ownerOf = (k) => squash(k.split('/')[1]);
const have = new Map(listed.map((p) => [keyOf(p.url), p]));
const titles = [...new Set(listed.filter((p) => p.kind === 'port').map((p) => squash(p.game.replace(/\s*\(.*$/, ''))))].filter((t) => t.length >= 7);

function distance(a, b) { // Levenshtein, as a 0..1 similarity
  if (a === b) return 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}
const words = (t) => new Set(String(t ?? '').toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
const overlap = (a, b) => { const x = words(a), y = words(b); if (x.size < 4 || y.size < 4) return 0; return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size); };

// ---------- 1. gather ----------
const found = new Map(); // key -> { host, api: raw answer, linkedFrom }
const note = (host, r) => {
  const url = r.html_url ?? r.webUrl, k = keyOf(url);
  if (!k) return;
  if (!found.has(k)) found.set(k, { k, host, r, linkedFrom: null });
};
const TERMS = ['recomp', 'recompiled', 'recompilation', 'decomp', 'decompilation', 'decompiled', 'rexglue', 'n64recomp', 'reverse engineered', 'source port', 'pc port', 'native port', 'reimplementation', 'engine recreation'];
const TOPICS = ['decompilation', 'recompilation', 'static-recompilation', 'recomp', 'decomp', 'source-port', 'pc-port', 'game-engine-recreation'];
// Most-starred first: one page a term is enough, what's below it has no stars and no following.
for (const q of [...TERMS.map((t) => `search: ${JSON.stringify(t)}, sort: "stars_desc"`), ...TOPICS.map((t) => `topics: [${JSON.stringify(t)}], sort: "stars_desc"`)]) {
  (await quiet(gitlabProjects('gitlab.com', `${q}, first: 100`), { nodes: [] })).nodes.forEach((r) => note('gitlab.com', r));
}
console.log(`gitlab.com: ${found.size} repos`);

let codebergDown = false;
for (const t of TERMS.slice(0, 7)) {
  try { (await get(`https://codeberg.org/api/v1/repos/search?q=${encodeURIComponent(t)}&topic=false&limit=50`)).data.forEach((r) => note('codeberg.org', r)); }
  catch { codebergDown = true; break; }
}

// Servers set up to re-host repos taken down from GitHub, mostly around the leaked GTA VI build.
const NOT_HERE = /(^|\.)(gtahub\.st|larpcity\.xyz)$/;
// Accounts whose repos hand out the original game's own files, so no copy of the game is needed.
const HANDS_OUT_GAMES = /^(gitlab|github)\.com\/(nostalgia_?realm)\//;
const links = Object.fromEntries(Object.entries(read('data/forge-links.json', {})).filter(([k]) => !NOT_HERE.test(k.split('/')[0]) && !/\/user\/login$/.test(k)));
const servers = new Map();
for (const k of [...Object.keys(links), ...have.keys()]) {
  const host = k.split('/')[0];
  if (NOT_HERE.test(host) || /^(github\.com|gitlab\.com|codeberg\.org|gitlab\.(gnome|freedesktop|winehq|xiph|com).*)$/.test(host) || (!links[k] && !/^(git|gitea|forgejo|forge|code)\./.test(host))) continue;
  servers.set(host, []);
}
for (const k of Object.keys(links)) if (servers.has(k.split('/')[0])) servers.get(k.split('/')[0]).push(k);
await pool([...servers.keys()], 8, async (host) => {
  if (isGitlab(host)) {
    for (const t of ['recomp', 'decomp', 'port']) (await quiet(gitlabProjects(host, `search: "${t}", sort: "stars_desc", first: 50`), { nodes: [] })).nodes.forEach((r) => note(host, r));
    return;
  }
  const all = await quiet(get(`https://${host}/api/v1/repos/search?limit=50&sort=updated&order=desc`), null); // Gitea or Forgejo
  if (!all?.data) return;
  all.data.forEach((r) => note(host, r));
  if (all.data.length === 50) for (const t of ['recomp', 'decomp', 'port']) (await quiet(get(`https://${host}/api/v1/repos/search?limit=50&q=${t}`), { data: [] })).data.forEach((r) => note(host, r));
  console.log(`${host}: ${all.data.length}${all.data.length === 50 ? '+' : ''} repos`);
});
// Repos our own projects link to, asked for one by one.
{
  const ask = Object.keys(links).filter((k) => !found.has(k)), onGitlab = new Map();
  for (const k of ask.filter((x) => isGitlab(x.split('/')[0]))) { const [h, ...path] = k.split('/'); onGitlab.set(h, [...(onGitlab.get(h) ?? []), path.join('/')]); }
  for (const [h, paths] of onGitlab) for (let i = 0; i < paths.length; i += 50) {
    (await quiet(gitlabProjects(h, `fullPaths: ${JSON.stringify(paths.slice(i, i + 50))}, first: 50`), { nodes: [] })).nodes.forEach((r) => note(h, r));
  }
  await pool(ask.filter((x) => !isGitlab(x.split('/')[0])), 6, async (k) => {
    const [h, ...path] = k.split('/');
    const r = await quiet(get(`https://${h}/api/v1/repos/${path.slice(0, 2).join('/')}`), null);
    if (r?.html_url) note(h, r);
  });
}
for (const [k, from] of Object.entries(links)) if (found.has(k)) found.get(k).linkedFrom = from;

// ---------- 2. judge ----------
const BAIT = /\b(free download|download now|cracked?|keygen|unlocked|unlocker|no survey|full game free|warez|repacks?|\d[\d,]+\+ games|game store|steam manifests?|luatools)\b/i;
const GTA6 = /\b(gta ?(vi|6)|grand theft auto (vi|6)|leonida|vice city 2026)\b/i;
const PORTISH = /recomp|\bdecomp(?!os|ress)|disassembl|\b(source|native|pc|vita|switch|android|linux) ?port\b|\bport(ed)? (of|to)\b|reverse[- ]engineer|re-?implement|engine (clone|recreation|remake)/i;
const GAMEISH = /\b(games?|n64|nintendo|gamecube|wii|ps[1-5]|playstation|xbox|sega|saturn|dreamcast|genesis|mega ?drive|snes|nes|gba|nds|3ds|psp|ps ?vita|arcade|dos game|rexglue)\b/i;
const facts = (f) => ({ // one shape for both APIs
  url: f.r.html_url ?? f.r.webUrl, name: f.r.name, description: f.r.description ?? '', stars: f.r.stars_count ?? f.r.starCount ?? 0, topics: f.r.topics ?? [],
  created: f.r.created_at ?? f.r.createdAt, active: f.r.lastActivityAt ?? f.r.updated_at, archived: !!f.r.archived, mirror: !!f.r.mirror, empty: !!f.r.empty || f.r.repository?.empty === true,
  fork: f.r.fork ? f.r.parent?.html_url ?? 'another repo' : null, homepage: f.r.website || null,
  languages: f.r.languages?.map?.((l) => l.name), releases: f.r.releases?.count, // GitLab only
});
// GitLab doesn't say what a repo was forked from, so of several with the same name the most starred one is the project.
const lead = new Map();
for (const f of found.values()) if (isGitlab(f.host)) { const t = tail(f.k), s = f.r.starCount ?? 0; if (!lead.has(t) || s > lead.get(t).s) lead.set(t, { k: f.k, s }); }
function first(f, d) { // checks that need no further requests
  const text = `${f.k} ${d.name} ${d.description} ${d.topics.join(' ')}`, why = [];
  if (HANDS_OUT_GAMES.test(f.k)) why.push("includes the original game's files");
  if (/deletion_scheduled/.test(f.k)) why.push('being deleted');
  if (d.archived) why.push('archived');
  if (d.empty) why.push('empty');
  if (d.mirror) why.push('a mirror');
  if (d.fork && d.stars < 15) why.push('fork with nothing of its own');
  const top = lead.get(tail(f.k));
  if (isGitlab(f.host) && top.k !== f.k && top.s > d.stars) why.push(`copy of ${top.k}`);
  if (d.languages && !d.languages.length) why.push('no code in it');
  if (d.releases === 0 && d.stars < 3 && !f.linkedFrom) why.push(`${d.stars} stars and no release`);
  if (d.releases > 0 && d.releases < 3 && !d.stars && !f.linkedFrom) why.push(`0 stars and only ${d.releases} release${d.releases > 1 ? 's' : ''}`);
  if (days(d.active) > 365) why.push('no activity in 12 months');
  if (days(d.created) < 14 && d.stars < 20) why.push('under 2 weeks old');
  if (BAIT.test(text)) why.push('download-bait wording');
  if (GTA6.test(text) && d.stars < 100) why.push('GTA VI repo without a following (malware-lure pattern)');
  if (!PORTISH.test(text) || !(GAMEISH.test(text) || /source port/i.test(text) || titles.some((t) => squash(`${d.name} ${d.description}`).includes(t)))) why.push('not a game port or recomp');
  if (/\b(decompiler|disassembler|dockerfile|tutorial|course|homework|thesis|firmware|malware|converting|file formats?)\b/i.test(text)) why.push('not a game port or recomp');
  // The same project under another address: near-identical name plus the same owner or the same description.
  const t = tail(f.k);
  for (const [k, p] of have) {
    if (k === f.k) continue;
    if (distance(t, tail(k)) < 0.75) continue;
    if (f.linkedFrom === p.id && p.repoState !== 'missing') { why.push(`same project as ${k}, which links to it`); break; }
    if (p.repoState !== 'missing' && (distance(ownerOf(f.k), ownerOf(k)) >= 0.75 || overlap(d.description, p.note) >= 0.7)) { why.push(`same project as ${k}`); break; }
  }
  return why;
}
async function second(f, d) { // checks that cost a few requests each
  const [host, ...path] = f.k.split('/'), why = [];
  const gl = isGitlab(host), base = gl ? `https://${host}/api/v4/projects/${encodeURIComponent(path.join('/'))}` : `https://${host}/api/v1/repos/${path.join('/')}`;
  const or404 = (p, or) => p.catch((e) => { if ([403, 404, 409].includes(e.status)) return or; throw e; }); // anything else: undecided, not "no"
  const rels = d.releases ?? (await or404(get(`${base}/releases?limit=5`), [])).length;
  if (!(d.stars >= 3 || rels || f.linkedFrom)) return [`${d.stars} stars and no release`];
  const commits = await or404(get(gl ? `${base}/repository/commits?per_page=60` : `${base}/commits?limit=50&stat=false&files=false`), []);
  if (commits.length < 15) return [`${commits.length} commits`];
  if (!d.stars && rels < 3 && !f.linkedFrom) return [`0 stars and only ${rels} release${rels === 1 ? '' : 's'}`];
  if (d.stars < 3 && !rels && commits.length < 40) return [`${d.stars} stars and no release`];
  const langs = d.languages ?? Object.keys(await or404(get(`${base}/languages`), {}));
  if (!langs.length) why.push('no code in it');
  const onGithub = await quiet(gh(`repos/${path.slice(-2).join('/')}`), null);
  if (onGithub && !onGithub.archived && days(onGithub.pushed_at) <= days(d.active) + 30) why.push('a copy of the same repo on GitHub');
  d.language = langs[0] ?? null; d.releases = rels;
  return why;
}
const CONSOLES = [
  ['Xbox 360', /xbox ?360|x360|\bxbla\b|rexglue/i], ['Xbox Series', /xbox series/i], ['Xbox', /\b(original )?xbox\b/i], ['Wii U', /wii ?u\b/i], ['Wii', /\bwii\b/i], ['GameCube', /game ?cube|\bgc\b|\bngc\b/i],
  ['N64', /\bn64\b|nintendo 64/i], ['3DS', /\b3ds\b/i], ['DS', /\bn?ds\b|nintendo ds/i], ['GBA', /\bgba\b|game ?boy advance/i], ['Game Boy', /\bgbc?\b|game ?boy/i], ['SNES', /\bsnes\b|super nintendo|super famicom/i],
  ['NES', /\bnes\b|famicom/i], ['Switch', /\bswitch\b/i], ['PS Vita', /for (ps ?|playstation )?vita/i], ['PSP', /\bpsp\b/i], ['PS5', /\bps5\b/i], ['PS4', /\bps4\b/i], ['PS3', /\bps3\b|playstation 3/i], ['PS2', /\bps2\b|playstation 2/i],
  ['PS1', /\bps1\b|\bpsx\b|playstation\b/i], ['Dreamcast', /dreamcast/i], ['Saturn', /saturn/i], ['Genesis', /\bgenesis\b|mega ?drive/i], ['Mobile', /android|\bios\b/i], ['Arcade', /arcade/i], ['DOS', /\bdos\b/i], ['PC', /\bsdl2?\b|windows game|\b(19|20)\d\d\)/i],
];
const accepted = new Map(), rejected = {};
for (const a of prev.accepted) { const h = new URL(a.url).hostname; if (isClosed(h) || (h === 'codeberg.org' && codebergDown)) accepted.set(keyOf(a.url), a); }
const maybe = [];
let undecided = 0;
for (const f of found.values()) {
  if (have.has(f.k) && !prev.accepted.some((a) => keyOf(a.url) === f.k)) continue; // a curated list has it
  const d = facts(f), why = first(f, d);
  if (!why.length) maybe.push([f, d]); else if (!why.includes('not a game port or recomp')) rejected[f.k] = why.join('; ');
}
const checked = prev.checked ?? {}, nowChecked = {};
await pool(maybe, 5, async ([f, d]) => {
  if (checked[f.k] && days(checked[f.k].on) < 30 && d.stars <= checked[f.k].stars + 2) { rejected[f.k] = checked[f.k].why; nowChecked[f.k] = checked[f.k]; return; }
  let why;
  try { why = await second(f, d); } catch (e) { // couldn't check it this time: keep last week's answer
    undecided++;
    const was = prev.accepted.find((a) => keyOf(a.url) === f.k);
    if (was) accepted.set(f.k, was);
    return;
  }
  if (why.length) { rejected[f.k] = why.join('; '); nowChecked[f.k] = { why: rejected[f.k], stars: d.stars, on: new Date().toISOString().slice(0, 10) }; return; }
  const text = `${d.name} ${d.description} ${d.topics.join(' ')}`;
  accepted.set(f.k, {
    url: d.url, name: d.name, description: d.description.replace(/\s+/g, ' ').trim(), homepage: d.homepage, topics: d.topics, stars: d.stars, language: d.language, releases: d.releases, linkedFrom: f.linkedFrom ?? undefined,
    console: CONSOLES.find(([, re]) => re.test(text))?.[0], method: /recomp/i.test(text) ? 'Static recompilation' : /decomp|disassembl/i.test(text) ? 'Decompilation' : /re-?implement|engine/i.test(text) ? 'Engine reimplementation' : 'Native port',
  });
});

// ---------- 3. where did the missing ones go? ----------
const moved = {};
const left = listed.filter((p) => p.repoState === 'missing' && /^https:\/\/github\.com\//.test(p.url)), onLab = new Map();
for (let i = 0; i < left.length; i += 50) {
  const paths = left.slice(i, i + 50).map((p) => keyOf(p.url).replace('github.com/', ''));
  (await quiet(gitlabProjects('gitlab.com', `fullPaths: ${JSON.stringify(paths)}, first: 50`), { nodes: [] })).nodes.forEach((r) => onLab.set(r.fullPath.toLowerCase(), r));
}
await pool(left, 5, async (p) => {
  const k = keyOf(p.url), [, owner, name] = k.split('/');
  const go = (url, why) => { if (!moved[k] && keyOf(url) !== k) moved[k] = { url, why }; };
  // Only the extras in a name may differ: "Foo-recomp" can become "FooRecompiled", but "TimeSplitters-X" is another project.
  const core = (n) => squash(n).replace(/(static)?(recomp(iled|ilation)?|decomp(ilation)?|port|native|project|release|source|src)/g, '');
  const alike = (n) => core(n).length > 2 && core(n) === core(name);
  // The same owner on GitHub, under a new repo name.
  const own = await quiet(gh(`users/${owner}/repos?per_page=100&sort=pushed`), []);
  const again = own.find((r) => !r.archived && !r.fork && alike(r.name));
  if (again) return go(again.html_url, 'renamed by its owner');
  // The project's own website links to it.
  if (p.homepage && !/github\.com/.test(p.homepage)) {
    const html = await quiet(get(p.homepage, { text: true, headers: { accept: 'text/html' } }), '');
    for (const m of html.matchAll(/https:\/\/((?:github\.com|gitlab\.com|codeberg\.org|(?:git|gitea|forgejo|forge|code)\.[a-z0-9.-]+)\/[\w.-]+\/[\w.-]+)/gi)) {
      const url = m[0].replace(/\.git$|[.]+$/, '');
      if (!alike(url.split('/').pop()) || keyOf(url) === k) continue;
      const [h, ...rest] = keyOf(url).split('/');
      const ok = await quiet(h === 'github.com' ? gh(`repos/${rest.join('/')}`) : get(isGitlab(h) ? `https://${h}/api/v4/projects/${encodeURIComponent(rest.join('/'))}` : `https://${h}/api/v1/repos/${rest.join('/')}`), null);
      if (ok) return go(url, "linked from the project's website");
    }
  }
  // The same owner and name on another host.
  const lab = onLab.get(`${owner}/${name}`);
  if (lab && !lab.repository?.empty && days(lab.createdAt) > 14) return go(lab.webUrl, 'same owner and name on GitLab');
  const berg = await quiet(get(`https://codeberg.org/api/v1/repos/${owner}/${name}`), null);
  if (berg?.html_url && !berg.empty && days(berg.created_at) > 14) return go(berg.html_url, 'same owner and name on Codeberg');
});
// An address that worked before stays, unless the old one is back.
for (const [k, v] of Object.entries(prev.moved ?? {})) if (!moved[k] && !(have.get(k) && have.get(k).repoState === 'ok')) moved[k] = v;

const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), accepted: [...accepted.values()].sort((a, b) => (a.url < b.url ? -1 : 1)), moved: sorted(moved), checked: sorted(nowChecked), rejected: sorted(rejected) }, null, 1) + '\n');
console.log(`forges: ${found.size} repos found on ${new Set([...found.values()].map((f) => f.host)).size} sites, ${maybe.length} looked at closely, ${accepted.size} accepted, ${Object.keys(rejected).length} rejected, ${Object.keys(moved).length} moved projects, ${undecided} not reachable`);
