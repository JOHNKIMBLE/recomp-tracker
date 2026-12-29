// Finds recomp / decomp projects that no curated list has yet, and keeps only the ones that look real.
//
//   node scripts/discover.mjs              run now
//   node scripts/discover.mjs --if-older 6 skip unless data/discovered.json is at least 6 days old
//
// Where it looks:
//   1. Repos built on a recomp toolchain (N64ModernRuntime / N64Recomp, XenonRecomp, ReXGlue) via code search.
//   2. GitHub topics: static-recompilation, recompilation, n64recomp, xenonrecomp, rexglue, decompilation.
// What it keeps (everything else is written to "rejected" with the reason, so it's never re-checked for 30 days):
//   - not archived, not an empty fork, pushed in the last 18 months
//   - 10+ stars (5+ if it has a release), 15+ commits, a real code base (has a language, > 300 KB)
//   - owner account older than 60 days (or 100+ stars)
//   - not a malware lure: no "download the .exe" repo without source, no GTA VI / spam buzzword bait
// The build reads data/discovered.json like any other source; curated lists still win on conflicts.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const OUT = 'data/discovered.json';
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) { console.error('discover: GITHUB_TOKEN is required'); process.exit(0); }
const H = { authorization: `bearer ${TOKEN}`, 'user-agent': 'recomp-tracker-discover', accept: 'application/vnd.github+json' };
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { accepted: [], rejected: {} };
const olderArg = process.argv.indexOf('--if-older');
// A search that was cut short is tried again the next day rather than the next week.
if (olderArg > 0 && prev.generated && (Date.now() - Date.parse(prev.generated)) / 864e5 < (prev.incomplete ? 1 : Number(process.argv[olderArg + 1]))) {
  console.log(`discover: last run ${prev.generated}, skipping`);
  process.exit(0);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));


// GitHub can ask for a very long wait, and the refresh run has a time limit: give up on that kind of
// search instead of sitting it out. What earlier runs accepted stays.
const SEARCH_UNTIL = Date.now() + 14 * 60e3, DETAILS_UNTIL = Date.now() + 20 * 60e3;
const limited = new Set();
let incomplete = false;
async function gh(url, tries = 6) {
  const kind = new URL(url).pathname;
  for (let i = 0; i < tries && !limited.has(kind) && Date.now() < SEARCH_UNTIL; i++) {
    const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000) });
    if (r.ok) return r.json();
    if (r.status === 403 || r.status === 429) {
      const wait = Number(r.headers.get('retry-after') ?? 0) || 65;
      console.warn(`${kind}: ${r.status}, GitHub asks for a ${wait}s wait`);
      if (wait > 120) limited.add(kind);
      else await sleep(Math.max(wait, 15) * 1000); // it often says 1s, then refuses again
      continue;
    }
    if (r.status === 422) return null;
    throw new Error(`${r.status} ${url}`);
  }
  incomplete = true;
  return null;
}

// ---------- 1. gather ----------
const found = new Map(); // owner/repo -> { via: Set }
const add = (full, via) => { const k = full.toLowerCase(); if (!found.has(k)) found.set(k, { full, via: new Set() }); found.get(k).via.add(via); };

const CODE_QUERIES = [
  ['N64Recomp', 'N64ModernRuntime in:file filename:.gitmodules'],
  ['N64Recomp', 'N64Recomp in:file filename:.gitmodules'],
  ['XenonRecomp', 'XenonRecomp in:file filename:.gitmodules'],
  ['XenonRecomp', 'XenonRecomp in:file filename:CMakeLists.txt'],
  ['ReXGlue', 'rexglue in:file filename:CMakeLists.txt'],
  ['ReXGlue', 'rexglue in:file filename:.gitmodules'],
  ['ReXGlue', 'rexglue in:file filename:vcpkg.json'],
  ['PS2Recomp', 'PS2Recomp in:file filename:.gitmodules'],
];
for (const [via, q] of CODE_QUERIES) {
  let n = 0;
  for (let page = 1; page <= 10; page++) {
    const j = await gh(`https://api.github.com/search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`).catch((e) => { console.warn('code search:', e.message); return null; });
    if (!j?.items?.length) break;
    for (const it of j.items) { add(it.repository.full_name, via); n++; }
    await sleep(10000); // code search allows 10 requests a minute, fewer in practice for the Action's token
    if (j.items.length < 100) break;
  }
  console.log(`code  ${q}: ${n}`);
}
const TOPICS = ['static-recompilation', 'recompilation', 'n64recomp', 'xenonrecomp', 'rexglue', 'ps2recomp', 'decompilation', 'recomp', 'source-port', 'reimplementation', 'native-port'];
for (const t of TOPICS) {
  let n = 0;
  for (let page = 1; page <= 10; page++) {
    const j = await gh(`https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:${t} stars:>=5`)}&sort=updated&per_page=100&page=${page}`).catch(() => null);
    if (!j?.items?.length) break;
    for (const it of j.items) { add(it.full_name, `topic:${t}`); n++; }
    await sleep(2200);
    if (j.items.length < 100) break;
  }
  console.log(`topic ${t}: ${n}`);
}
// The toolchains themselves aren't projects.
for (const k of ['rexglue/rexglue-sdk', 'n64recomp/n64recomp', 'n64recomp/n64modernruntime', 'hedge-dev/xenonrecomp', 'rexglue/rexglue', 'ran-j/ps2recomp']) found.delete(k);

// ---------- 2. details, 50 repos per GraphQL query ----------
const FORCE = process.argv.includes('--recheck');
const recheck = (k) => FORCE || (() => { const r = prev.rejected?.[k]; return !r || (Date.now() - Date.parse(r.checked)) / 864e5 > 30; })();
const todo = [...found.values()].filter((f) => recheck(f.full.toLowerCase()));
const FIELDS = `nameWithOwner url description homepageUrl stargazerCount forkCount isFork isArchived isTemplate createdAt pushedAt diskUsage
  primaryLanguage { name } repositoryTopics(first: 15) { nodes { topic { name } } }
  owner { login ... on User { createdAt } ... on Organization { createdAt } }
  parent { nameWithOwner stargazerCount pushedAt }
  defaultBranchRef { target { ... on Commit { history { totalCount } } } }
  releases(first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { totalCount nodes { releaseAssets(first: 20) { nodes { name downloadCount } } } }`;
const info = new Map();
for (let i = 0; i < todo.length; i += 50) {
  if (Date.now() > DETAILS_UNTIL) { incomplete = true; break; }
  const chunk = todo.slice(i, i + 50);
  const q = `query { ${chunk.map((f, j) => { const [o, n] = f.full.split('/'); return `r${j}: repository(owner: ${JSON.stringify(o)}, name: ${JSON.stringify(n)}) { ${FIELDS} }`; }).join('\n')} }`;
  try {
    const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers: H, body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(60000) });
    const j = await r.json();
    chunk.forEach((f, j2) => { const d = j.data?.[`r${j2}`]; if (d) info.set(f.full.toLowerCase(), d); });
  } catch (e) { console.warn('graphql:', e.message); }
}

// ---------- 3. judge ----------
const days = (d) => (d ? (Date.now() - Date.parse(d)) / 864e5 : Infinity);
const BAIT = /\b(free download|download now|cracked?|keygen|unlocked|no survey|100% working|full game free|leak(ed)? build download)\b/i;
const GTA6 = /\b(gta ?(vi|6)|grand theft auto (vi|6)|leonida|vice city 2026)\b/i;
const GAMEISH = /\b(game|n64|nintendo|gamecube|wii|switch|ps[1-5]|playstation|xbox|sega|saturn|dreamcast|genesis|snes|nes|gba|nds|3ds|psp|vita|arcade|dos|zelda|mario|pokemon|sonic|banjo|halo|recomp)/i;
function judge(d, via) {
  const why = [];
  const stars = d.stargazerCount, commits = d.defaultBranchRef?.target?.history?.totalCount ?? 0, rel = d.releases?.totalCount ?? 0;
  const assets = d.releases?.nodes?.[0]?.releaseAssets?.nodes ?? [];
  const text = `${d.nameWithOwner} ${d.description ?? ''} ${(d.repositoryTopics?.nodes ?? []).map((t) => t?.topic?.name).join(' ')}`;
  if (/^nostalgia_?realm\//i.test(d.nameWithOwner)) why.push("includes the original game's files"); // hands out whole games, no copy needed
  if (d.isArchived) why.push('archived');
  if (d.isTemplate) why.push('template');
  if (days(d.pushedAt) > 365) why.push('no push in 12 months');
  if (stars < 10) why.push(`${stars} stars`);
  if (commits < 15) why.push(`${commits} commits`);
  if (!d.primaryLanguage || d.diskUsage < 300) why.push('no real code base');
  if (days(d.owner?.createdAt) < 60 && stars < 100) why.push('owner account under 60 days');
  if (days(d.createdAt) < 14 && stars < 50) why.push('repo under 2 weeks old');
  if (d.isFork && (stars < 25 || (d.parent && stars < d.parent.stargazerCount * 0.1 && rel === 0))) why.push(`fork of ${d.parent?.nameWithOwner ?? '?'} with nothing of its own`);
  if (BAIT.test(text)) why.push('download-bait wording');
  if (GTA6.test(text) && (days(d.owner?.createdAt) < 365 || stars < 100 || commits < 50)) why.push('GTA VI repo from a new/small account (malware-lure pattern)');
  if (assets.length && assets.every((a) => /\.(exe|scr|bat|cmd|msi)$|\.(zip|rar|7z)$/i.test(a.name)) && (!d.primaryLanguage || d.diskUsage < 300)) why.push('release is a bare executable with no source');
  if (assets.some((a) => /password|pass(word)?[-_ ]?is/i.test(a.name))) why.push('password-protected release');
  const viaTopicOnly = [...via].every((v) => v.startsWith('topic:'));
  if (viaTopicOnly && !(GAMEISH.test(text) && /recomp|decomp|disassembl|port\b|reverse[- ]engineer|reimplement|rebuild|native pc/i.test(`${d.description ?? ''} ${d.nameWithOwner}`))) why.push('not a game recomp/decomp');
  if (/^awesome|\bcurated\b|\blist of\b/i.test(`${d.nameWithOwner.split('/')[1]} ${d.description ?? ''}`)) why.push('a list, not a project');
  return why;
}

const accepted = [], rejected = { ...(prev.rejected ?? {}) };
const kept = new Map((prev.accepted ?? []).map((a) => [a.url.toLowerCase().replace('https://github.com/', ''), a]));
for (const f of todo) {
  const k = f.full.toLowerCase(), d = info.get(k);
  if (!d) continue;
  const why = judge(d, f.via);
  if (why.length) { rejected[k] = { why: why.join('; '), checked: new Date().toISOString() }; kept.delete(k); continue; }
  delete rejected[k];
  const topics = (d.repositoryTopics?.nodes ?? []).map((t) => t?.topic?.name).filter(Boolean);
  const via = [...f.via];
  const toolchain = via.find((v) => !v.startsWith('topic:'));
  const desc = d.description ?? '';
  const kind = /\bemulator\b/i.test(desc) && !/recomp|port\b/i.test(desc) ? 'emulator'
    : /\b(sdk|toolkit|toolchain|framework|library|runtime|recompiler|decompiler|disassembler|ghidra|ida plugin|plugin for|cli tool|mod (loader|manager)|launcher)\b/i.test(desc) && !/\b(port|recomp(ilation|iled)? of|decomp(ilation)? of)\b/i.test(desc) ? 'tool' : 'port';
  kept.set(k, {
    url: d.url, name: d.nameWithOwner.split('/')[1], description: d.description ?? '', homepage: d.homepageUrl || null, topics,
    method: toolchain || /recomp/i.test(topics.join(' ')) ? 'Static recompilation' : /decomp/i.test(topics.join(' ')) ? 'Decompilation' : 'Port',
    toolchain: toolchain ?? null, stars: d.stargazerCount, via, kind,
  });
}
for (const a of kept.values()) accepted.push(a);
accepted.sort((a, b) => b.stars - a.stars);
writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), ...(incomplete && { incomplete }), accepted, rejected: Object.fromEntries(Object.entries(rejected).sort()) }, null, 1) + '\n');
const reasons = {};
for (const f of todo) { const r = rejected[f.full.toLowerCase()]; if (r) for (const w of r.why.split('; ')) { const key = w.replace(/^\d+ /, 'N ').replace(/fork of .*/, 'empty fork'); reasons[key] = (reasons[key] ?? 0) + 1; } }
console.log(`discover: ${found.size} repos found, ${todo.length} checked, ${accepted.length} accepted`);
console.log('rejected because:', JSON.stringify(reasons));
if (incomplete) console.log('discover: the search was cut short; it runs again tomorrow');
