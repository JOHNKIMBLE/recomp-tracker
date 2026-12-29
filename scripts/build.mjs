#!/usr/bin/env node
// Builds data/projects.json: the catalog of recompilation projects plus each one's latest
// version and release date.
//
//   catalog  = community list (CC BY 4.0, wangxiaoxiang5599/recompiled-games-list)
//            + awesome-decomp-games (CC0, SubmitGame): static recomps, plus decomps/source ports with a release
//            + Recompendium (CC BY-SA 4.0 data, nio03/unricopie): recomps, ports, decomps, tools, mods,
//              plus each one's requirements ("what you need") text
//            + RecompLauncher's public catalog (recomplauncher.com/pc-catalog.json): only which repos it
//              lists, for which game and console; we fetch everything else ourselves
//            + data/extras.json, emulators.json, tools.json (projects we add ourselves)
//            + data/overrides.json (per-id fixes: homepage, docs, releaseRepo, hidden...)
//   releases = GitHub GraphQL (batched), Gitea/Forgejo and GitLab REST for off-GitHub hosts.
//
// Needs GITHUB_TOKEN (Actions provides one; locally: GITHUB_TOKEN=$(gh auth token) node scripts/build.mjs).
// SEED_FILE / ADG_FILE = local copies of the two lists instead of downloading them.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { LISTS, parseAgd, parseRea, parseGta6, parseRuna, parseAdobe, parseDiego, parseViceBoard, parsePortwatch, parseClones, parseRemakes } from './lists.mjs';
import { stamp } from './stamp.mjs';
import { gameKey, splitCombo, rankGames, writePages } from './games.mjs';
import { SLIM, writeIndex } from './output.mjs';
import { makeNamer, squash, guessStage, osFromReadme, runsOnConsole, readmeFacts, gameCopies, runsAsServer, osFromFiles } from './infer.mjs';
import { politeGet, gitlabProjects } from './polite.mjs';
import { movedNotice, takedown } from './notices.mjs';
import { readmeIntro, readmeNeeds, readmeTech, readmeShots, readmeVideo, readmeDocs, releaseFiles } from './extract.mjs';
import { mkdtempSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SEED_URL = 'https://raw.githubusercontent.com/wangxiaoxiang5599/recompiled-games-list/main/data/recompiled-games.json';
const ADG_RAW = 'https://raw.githubusercontent.com/SubmitGame/awesome-decomp-games/main/';
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error('GITHUB_TOKEN is required');
const UA = { 'user-agent': 'recomp-tracker-build' };

const safeHttps = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

const isGitlab = (host) => /^gitlab\.|^(invent\.kde\.org|salsa\.debian\.org|framagit\.org|gitgud\.io)$/i.test(host);
const looksLikeForge = (host) => isGitlab(host) || /^(git|gitea|forgejo|forge|code|src)\.|^(codeberg\.org|gitea\.com|notabug\.org)$/i.test(host);
async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Object.assign(new Error(`${url}: HTTP ${res.status}`), { status: res.status });
  return res.json();
}

// ---------- the last good copy of every source ----------
// A source that doesn't load, or comes back mostly empty, would take all its projects off the site until the
// next good run. Each one's rows are kept in data/source-cache.json and stand in when that happens.
const SOURCE_CACHE = 'data/source-cache.json';
const sourceCache = existsSync(SOURCE_CACHE) ? readJson(SOURCE_CACHE) : {};
async function lastGood(name, load) {
  const last = sourceCache[name];
  let rows = null, why = '';
  try { rows = await load(); } catch (e) { why = e.message; }
  const n = rows?.length ?? 0;
  // a much shorter list is treated as broken for two weeks, then believed
  const short = !n || (last && n < last.rows.length * 0.6 && Date.now() - Date.parse(last.at) < 14 * 86400000);
  if (!short) { sourceCache[name] = { at: new Date().toISOString(), rows: structuredClone(rows) }; return rows; }
  if (!last) { console.log(`::warning::${name}: ${why || 'nothing came back'}, and there is no earlier copy`); return rows ?? []; }
  console.log(`::warning::${name}: ${why || `only ${n} entries came back`}; using the copy from ${last.at.slice(0, 10)} (${last.rows.length} entries)`);
  return structuredClone(last.rows);
}

// ---------- catalog ----------
const seed = await lastGood('seed list', async () => {
  const s = process.env.SEED_FILE ? readJson(process.env.SEED_FILE) : await getJson(SEED_URL);
  if (!Array.isArray(s) || s.length < 50) throw new Error('looks wrong');
  return s;
});
if (seed.length < 50) throw new Error('seed list looks wrong; refusing to overwrite');
const extras = [...readJson('data/extras.json'), ...readJson('data/emulators.json'), ...readJson('data/tools.json')];
const overrides = readJson('data/overrides.json');

// awesome-decomp-games: bigger, auto-refreshed, CC0. We take every static recomp, and decomps /
// source ports only once they've shipped a release (playable, not just a reverse-engineering effort).
const PLATFORM = { 'og xbox': 'Xbox', 'switch2': 'Switch', 'Switch 2': 'Switch', 'ami': 'Amiga', '': 'Other', 'Multi': 'Other', 'Game Boy Color': 'Game Boy' };
const METHOD = { 'static-recomp': 'Static recompilation', decompilation: 'Decompilation', 'source-port': 'Source port', tool: 'Tool / launcher' };
const STAGE_BY_PLAY = { 5: 'Working', 4: 'Beta', 3: 'Early', 2: 'Early', 1: 'Unconfirmed' };
const ytThumb = (v) => { const id = String(v ?? '').match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1]; return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null; };
function fromAdg(g) {
  const shot = g.screenshot ? (/^https?:/.test(g.screenshot) ? g.screenshot : ADG_RAW + g.screenshot.replace(/^\/+/, '')) : null;
  return {
    id: `adg-${g.id}`,
    game: g.title,
    console: PLATFORM[g.platform] ?? g.platform,
    project: g.repo?.split('/')[1] ?? g.title,
    url: g.url,
    homepage: g.homepage && !/github\.com\//i.test(g.homepage) ? g.homepage : undefined,
    method: METHOD[g.type],
    stage: g.link_ok === false ? 'Offline' : STAGE_BY_PLAY[g.ratings?.playability] ?? 'Unconfirmed',
    platforms: [],
    note: g.note || g.description || '',
    ai: !!g.ai_flag,
    adgArt: shot ?? g.og_image ?? g.thumb_src ?? ytThumb(g.video) ?? null,
    video: g.video ?? null,
    kind: g.type === 'tool' ? 'tool' : 'port',
  };
}
const adg = await lastGood('awesome-decomp-games', async () => {
  const body = process.env.ADG_FILE ? readJson(process.env.ADG_FILE) : await getJson(ADG_RAW + 'data/games.json');
  if (!Array.isArray(body?.games) || body.games.length < 500) throw new Error('looks wrong');
  return body.games
    .filter((g) => g.url && !/godotengine\//i.test(g.url) && (g.type === 'static-recomp' || g.type === 'tool' || ((g.type === 'decompilation' || g.type === 'source-port') && g.release && !g.inactive)))
    .map(fromAdg);
});
if (adg.length < 200) throw new Error('awesome-decomp-games list looks wrong; refusing to overwrite');

// ---------- Recompendium (YAML files; sparse git clone of src/data) ----------
// Console codes shared by Recompendium and RecompLauncher.
const CODE = {
  x360: 'Xbox 360', xbox: 'Xbox', xboxone: 'Xbox One', ps1: 'PS1', ps2: 'PS2', ps3: 'PS3', ps4: 'PS4', ps5: 'PS5', psp: 'PSP', vita: 'PS Vita',
  n64: 'N64', snes: 'SNES', nes: 'NES', gamecube: 'GameCube', gc: 'GameCube', wii: 'Wii', wiiu: 'Wii U', switch: 'Switch', switch2: 'Switch',
  gba: 'GBA', gb: 'Game Boy', gbc: 'Game Boy', nds: 'DS', ds: 'DS', '3ds': '3DS', virtualboy: 'Virtual Boy',
  megadrive: 'Genesis', genesis: 'Genesis', megacd: 'Sega CD/32X', '32x': 'Sega CD/32X', saturn: 'Saturn', dreamcast: 'Dreamcast', dc: 'Dreamcast',
  sms: 'Master System/Game Gear', gamegear: 'Master System/Game Gear', gg: 'Master System/Game Gear',
  pc: 'PC', dos: 'DOS', mac: 'Mac', macos: 'Mac', amiga: 'Amiga', pc98: 'PC-98/PC-88', arcade: 'Arcade', neogeo: 'Arcade', mobile: 'Mobile',
};
const consoleOf = (c) => CODE[String(c ?? '').toLowerCase()] ?? 'Other';
function miniYaml(text) {
  // Enough YAML for these files: top-level scalars, [inline, lists], "- item" lists and one level of
  // nested scalars (desc.en, requirements.en). Deeper structures (links) are skipped.
  const out = {}; let top = null;
  const val = (v) => {
    v = v.trim();
    if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v.slice(1, -1); } }
    if (v.startsWith('[')) return v.slice(1, -1).split(',').map((x) => val(x)).filter(Boolean);
    if (v === 'true' || v === 'false') return v === 'true';
    return v.replace(/^'|'$/g, '');
  };
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    let m;
    if ((m = line.match(/^([A-Za-z]\w*):\s*(.*)$/))) { top = m[1]; out[top] = m[2].trim() === '' ? null : val(m[2]); continue; }
    if (!top) continue;
    if ((m = line.match(/^ {2}([A-Za-z]\w*):\s*(.+)$/))) { if (out[top] === null || typeof out[top] === 'object' && !Array.isArray(out[top])) (out[top] ??= {})[m[1]] = val(m[2]); continue; }
    if ((m = line.match(/^ {0,2}-\s+([^:]+)$/))) { if (out[top] === null || Array.isArray(out[top])) (out[top] ??= []).push(val(m[1])); }
  }
  return out;
}
const RCP_STATUS = { fully: 'Working', stable: 'Working', playable: 'Working', usable: 'Working', beta: 'Beta', experimental: 'Early' };
const RCP_METHOD = { recomps: 'Static recompilation', decomps: 'Decompilation' };
const RCP_CATEGORY = { 'decomp-port': 'Decompilation', 'fan-remake': 'Fan remake', 'native-layer': 'Compatibility layer', 'source-port': 'Source port', 'game-engine': 'Engine reimplementation' };
const RCP_KIND = { recompiler: 'Recompiler', launcher: 'Launcher / hub', library: 'Runtime / framework', manager: 'Mod manager', editor: 'Editor', mod: 'Mod' };
const RCP_GAME_NAMES = [];
function loadRecompendium() {
  try {
    let dir = process.env.RCP_DIR;
    if (!dir) {
      dir = join(mkdtempSync(join(tmpdir(), 'rcp-')), 'r');
      execFileSync('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/nio03/unricopie.git', dir], { stdio: 'ignore' });
      execFileSync('git', ['-C', dir, 'sparse-checkout', 'set', 'src/data'], { stdio: 'ignore' });
    }
    const games = {};
    const rows = [];
    // game titles (games.yaml: "slug:\n  name: ...") help name projects that only give their own name
    let slugNow = null;
    for (const line of readFileSync(join(dir, 'src/data/games.yaml'), 'utf8').split(/\r?\n/)) {
      const k = line.match(/^([\w-]+):\s*$/); if (k) { slugNow = k[1]; continue; }
      const n = line.match(/^ {2}name:\s*(.+)$/); if (n && slugNow) RCP_GAME_NAMES.push(String(n[1]).trim().replace(/^"|"$/g, ''));
    }
    for (const sub of ['recomps', 'ports', 'decomps', 'tools', 'mods']) {
      for (const f of readdirSync(join(dir, 'src/data', sub)).filter((f) => f.endsWith('.yaml'))) {
        const y = miniYaml(readFileSync(join(dir, 'src/data', sub, f), 'utf8'));
        const url = y.repoUrl ?? (y.repo ? `https://github.com/${y.repo}` : y.homepage);
        if (!y.name || !url) continue;
        const tool = sub === 'tools' || sub === 'mods';
        const consoles = (y.consoles ?? [y.console]).filter(Boolean);
        const gameName = typeof y.game === 'object' && y.game ? y.game.en : null;
        rows.push({
          id: `rcp-${sub}-${f.replace(/\.yaml$/, '')}`,
          rcpPage: `https://recompendium.com/en/${sub.replace(/s$/, '')}/${f.replace(/\.yaml$/, '')}/`,
          game: tool ? y.name : gameName ?? y.name,
          project: y.repo?.split('/')[1] ?? y.name,
          console: consoles.length > 1 ? 'Multi' : consoleOf(consoles[0]),
          url,
          homepage: y.homepage && y.homepage !== url ? y.homepage : undefined,
          method: tool ? RCP_KIND[y.kind] ?? (sub === 'mods' ? 'Mod' : 'Tool / framework') : RCP_CATEGORY[y.category] ?? RCP_METHOD[sub] ?? 'Source port',
          stage: y.takedown ? 'Taken down' : RCP_STATUS[y.status] ?? 'Unconfirmed',
          abandoned: !!y.abandoned,
          platforms: [],
          note: y.desc?.en ?? '',
          needs: y.requirements?.en ?? null,
          ai: (y.tags ?? []).includes('ai-assisted'),
          gameKeys: y.games ?? [],
          kind: tool ? 'tool' : 'port',
        });
      }
    }
    return rows;
  } catch (e) {
    console.warn(`recompendium skipped: ${e.message}`);
    return [];
  }
}
const rcp = await lastGood('Recompendium', loadRecompendium);
{
  const names = await lastGood('Recompendium game names', () => RCP_GAME_NAMES);
  if (!RCP_GAME_NAMES.length) RCP_GAME_NAMES.push(...names);
}

// ---------- RecompLauncher's catalog: which repos it ships, nothing more ----------
const RL_HOST = { github: 'github.com', gitlab: 'gitlab.com', codeberg: 'codeberg.org' };
async function loadRecompLauncher() {
  try {
    const body = process.env.RL_FILE ? readJson(process.env.RL_FILE) : await getJson('https://recomplauncher.com/pc-catalog.json');
    return body.apps.filter((a) => a.repo && /^[\w.-]+(\/[\w.-]+)+$/.test(a.repo) && (!a.host || RL_HOST[a.host])).map((a) => ({
      id: `rl-${a.id}`,
      game: a.game || a.name,
      project: a.name,
      console: consoleOf(a.origin),
      url: `https://${RL_HOST[a.host] ?? 'github.com'}/${a.repo}`,
      method: /recomp/i.test(`${a.name} ${a.repo}`) ? 'Static recompilation' : 'Native port',
      stage: 'Unconfirmed',
      platforms: (a.systems ?? []).map((x) => ({ windows: 'Windows', linux: 'Linux', macos: 'macOS', android: 'Android', ios: 'iOS' })[x] ?? x),
      note: '',
      kind: 'port',
      inLauncher: true,
    }));
  } catch (e) {
    console.warn(`recomplauncher skipped: ${e.message}`);
    return [];
  }
}
const rl = await lastGood('RecompLauncher', loadRecompLauncher);

// ---------- the Markdown lists (see lists.mjs) ----------
async function readme(repo) {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/readme`, { headers: { ...UA, accept: 'application/vnd.github.raw', ...(TOKEN ? { authorization: `bearer ${TOKEN}` } : {}) } });
    return r.ok ? await r.text() : '';
  } catch { return ''; }
}
async function json(url, headers = {}) {
  try {
    const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
const viceBoard = await lastGood('ViceLauncher board', async () => parseViceBoard(await json('https://api.github.com/repos/LuckyHead11/ViceLauncher/contents/board/ports.json', { accept: 'application/vnd.github.raw', ...(TOKEN ? { authorization: `bearer ${TOKEN}` } : {}) })));
// the repo's copy lags the site
const portwatch = await lastGood('PortWatch VI', async () => parsePortwatch(await json('https://portwatch-vi.xyz/data/tracker.json')));
// osgameclones keeps one YAML file per letter.
const clones = await lastGood('osgameclones', async () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'osgc-')), 'r');
  execFileSync('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/opengaming/osgameclones.git', dir], { stdio: 'ignore' });
  execFileSync('git', ['-C', dir, 'sparse-checkout', 'set', 'games'], { stdio: 'ignore' });
  return parseClones(readdirSync(join(dir, 'games')).filter((f) => f.endsWith('.yaml')).map((f) => readFileSync(join(dir, 'games', f), 'utf8')));
});
console.log(`GTA VI boards: ViceLauncher ${viceBoard.length}, PortWatch ${portwatch.length}`);
const md = Object.fromEntries(await Promise.all(Object.entries(LISTS).map(async ([k, repo]) => [k, await readme(repo)])));
const parsers = { agd: parseAgd, rea: (t) => parseRea(t, consoleOf), gta6: parseGta6, runa: parseRuna, adobe: parseAdobe, diego: parseDiego, remakes: (t) => parseRemakes(t, consoleOf) };
const parsed = {};
for (const [k, parse] of Object.entries(parsers)) parsed[k] = await lastGood(LISTS[k], () => (md[k] ? parse(md[k]) : []));
const listRows = [
  ...parsed.agd.map((r) => ({ ...r, source: 'agd' })),
  ...parsed.rea.map((r) => ({ ...r, source: 'rea' })),
  ...parsed.gta6.map((r) => ({ ...r, source: 'gta6' })),
  ...viceBoard.map((r) => ({ ...r, source: 'viceboard' })),
  ...portwatch.map((r) => ({ ...r, source: 'portwatch' })),
  ...parsed.runa.map((r) => ({ ...r, source: 'runa' })),
  ...parsed.adobe.map((r) => ({ ...r, source: 'adobe' })),
  ...parsed.diego.map((r) => ({ ...r, source: 'oss' })),
];
writeFileSync(SOURCE_CACHE, JSON.stringify(sourceCache) + '\n');
// Repos found by scripts/discover.mjs (toolchain users + topic tags) that passed its quality checks.
const TOOLCHAIN_CONSOLE = { N64Recomp: 'N64', XenonRecomp: 'Xbox 360', ReXGlue: 'Xbox 360', PS2Recomp: 'PS2' };
// Tools and helpers that showed up in the same searches: splitters, installers, stores, libraries.
const discKind = (d) => {
  const t = `${d.name} ${d.description}`;
  if (/\bemulator\b/i.test(t) && !/recomp|\bport\b/i.test(t)) return 'emulator';
  if (/\b(tool|toolkit|toolchain|sdk|framework|library|runtime for|recompiler|decompiler|disassembler|splitter|installer|launcher|app store|homebrew store|desktop app|mod (loader|manager)|turn windows|set up fan-made|compilers?)\b/i.test(t)
    && !/\b(decompilation|disassembly|recompilation|port) of (?!sead)/i.test(t)) return 'tool';
  return d.kind ?? 'port';
};
const discovered = existsSync('data/discovered.json') ? readJson('data/discovered.json').accepted ?? [] : [];
for (const d of discovered) {
  const fromTopic = d.topics.map((t) => consoleOf(t.replace(/-/g, ''))).find((c) => c !== 'Other')
    ?? (d.topics.some((t) => /xbox-?360|x360/.test(t)) ? 'Xbox 360' : d.topics.some((t) => /gamecube/.test(t)) ? 'GameCube' : null);
  listRows.push({
    id: `disc-${d.url.split('/').slice(-2).join('-').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, game: d.name, project: d.name, url: d.url,
    homepage: d.homepage ?? undefined, console: TOOLCHAIN_CONSOLE[d.toolchain] ?? fromTopic ?? 'Other', method: d.method,
    stage: 'Unconfirmed', platforms: [], note: d.description, kind: discKind(d), source: 'discover',
  });
}
console.log(`lists: ${Object.keys(LISTS).filter((k) => k !== 'remakes').map((k) => `${k} ${listRows.filter((r) => r.id.startsWith({ agd: 'agd', rea: 'rea', gta6: 'gta6', runa: 'runa', adobe: 'adobe', diego: 'oss' }[k] + '-')).length}`).join(', ')}, remakes ${parsed.remakes.length}, osgameclones ${clones.length}, discovered ${discovered.length}`);

// Same thing for GitLab, Codeberg and self-hosted servers: see forges.mjs.
const forges = existsSync('data/forges.json') ? readJson('data/forges.json') : { accepted: [], moved: {} };
for (const d of forges.accepted ?? []) {
  listRows.push({
    id: `forge-${d.url.replace(/^https:\/\//, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}`, game: d.name, project: d.name, url: d.url,
    homepage: d.homepage ?? undefined, console: d.console ?? 'Other', method: d.method, stage: 'Unconfirmed', platforms: [], note: d.description,
    kind: discKind(d), source: 'forge',
  });
}

// The two remake lists go last, so every other source wins for a project they share.
listRows.push(...parsed.remakes.map((r) => ({ ...r, source: 'remakes' })), ...clones.map((r) => ({ ...r, source: 'clones' })));

// One row per repo: the curated seed wins, awesome-decomp-games fills gaps (art, video, AI flag).
const repoKey = (u) => { try { const x = new URL(u); return (x.hostname + '/' + (isGitlab(x.hostname) ? x.pathname.split('/-/')[0].split('/').filter(Boolean) : x.pathname.split('/').filter(Boolean).slice(0, 2)).join('/')).toLowerCase().replace(/\.git$/, ''); } catch { return null; } };
const byId = new Map();
const byRepo = new Map();
const put = (r) => { byId.set(r.id, r); const k = repoKey(r.url); if (k) byRepo.set(k, r.id); };
for (const r of seed) put({ ...r, source: 'seed' });
for (const r of adg) {
  const hit = byRepo.get(repoKey(r.url));
  if (hit) { const o = byId.get(hit); byId.set(hit, { ...o, adgArt: r.adgArt, video: r.video, ai: r.ai, homepage: o.homepage ?? r.homepage }); }
  else put({ ...r, source: 'adg' });
}
// Recompendium adds new repos and, for ones we already have, its requirements text and game ids.
for (const r of rcp) {
  const hit = byRepo.get(repoKey(r.url));
  if (hit) { const o = byId.get(hit); byId.set(hit, { ...o, needs: o.needs ?? r.needs, rcpPage: r.rcpPage, gameKeys: r.gameKeys, homepage: o.homepage ?? r.homepage, ai: o.ai || r.ai }); }
  else put({ ...r, source: 'recompendium' });
}
for (const r of rl) {
  const hit = byRepo.get(repoKey(r.url));
  if (hit) { const o = byId.get(hit); byId.set(hit, { ...o, inLauncher: true, platforms: o.platforms?.length ? o.platforms : r.platforms }); }
  else put({ ...r, source: 'recomplauncher' });
}
// Lists only add what's missing; for software, every list's "replaces" names are combined.
for (const r of listRows) {
  const hit = byRepo.get(repoKey(r.url));
  if (!hit) { put(r); continue; }
  const o = byId.get(hit);
  if (r.replaces?.length) byId.set(hit, { ...o, replaces: [...new Set([...(o.replaces ?? []), ...r.replaces])], kind: o.kind ?? r.kind, console: o.kind === 'software' || !o.kind ? o.console : o.console });
  else if (r.ai && !o.ai) byId.set(hit, { ...o, ai: true });
  // Already checked by forges.mjs, so a list's "needs a release" or "needs 25 stars" rule no longer applies.
  if (r.source === 'forge') byId.set(hit, { ...byId.get(hit), requireRelease: false, minStars: 0 });
}
for (const r of extras) {
  let hit = byRepo.get(repoKey(r.url));
  // our own entry replaces a remake-list one outright: it keeps its id, and none of that list's entry rules
  if (hit && byId.get(hit)?.maxIdle) { byId.delete(hit); byRepo.set(repoKey(r.url), r.id); hit = null; }
  const id = hit && hit !== r.id ? hit : r.id;
  byId.set(id, { ...byId.get(id), requireRelease: false, minStars: 0, requireSource: false, ...r, id, source: 'extra' });
}
// Lists of ports also carry whole emulators. When a project is only named after itself and opens by
// calling itself an emulator, it belongs under Emulators.
const NOT_EMU = /\b(no|not an?|without( an?)?|isn[’']t an?|not|instead of( an?)?|non|zero|rather than( an?)?|never|nor|or) (\w+ )?emulat|emulator[- ](independent|fork|free)|on (an )?emulator|used (in|by)|decompilation|game-specific/i;
for (const [id, r] of byId) {
  if ((r.kind ?? 'port') !== 'port' || !['adg', 'discover'].includes(r.source) || !r.note || NOT_EMU.test(r.note)) continue;
  const g = squash(r.game.replace(/\s*\(.*$/, '')), pr = squash(r.project);
  if (/\bemulator\b/i.test(r.note.slice(0, 110)) && g && (pr.includes(g) || g.includes(pr))) byId.set(id, { ...r, kind: 'emulator' });
}
// The two remake lists rarely say which machine a game came from: borrow it from a project already listed
// for the same game.
{
  const known = new Map();
  for (const r of byId.values()) if (!r.maxIdle && (r.kind ?? 'port') === 'port' && r.console && !['Other', 'Multi'].includes(r.console)) known.set(squash(r.game), r.console);
  for (const [id, r] of byId) if (r.maxIdle && r.console === 'PC' && known.has(squash(r.game))) byId.set(id, { ...r, console: known.get(squash(r.game)) });
}
for (const [id, o] of Object.entries(overrides)) if (byId.has(id)) byId.set(id, { ...byId.get(id), ...o });
// Projects that left GitHub for somewhere else follow their new address; if that one is listed already, the old row goes.
let followed = 0;
for (const [id, r] of byId) {
  const to = forges.moved?.[repoKey(r.url)];
  if (!to || overrides[id]?.url) continue;
  const other = byRepo.get(repoKey(to.url));
  if (other && other !== id) byId.delete(id); else byId.set(id, { ...r, url: to.url, releaseRepo: undefined });
  followed++;
}
console.log(`${forges.accepted?.length ?? 0} projects from other code hosts, ${followed} followed to a new address`);
const rows = [...byId.values()].filter((r) => !r.hidden && r.game);
console.log(`catalog: ${seed.length} seed + ${adg.length} awesome-decomp-games + ${rcp.length} recompendium + ${rl.length} recomplauncher + ${listRows.length} from lists + ${extras.length} extras -> ${rows.length} rows`);

// ---------- where to look for releases ----------
function parseRepo(url) {
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const [owner, name] = u.pathname.replace(/^\/+/, '').replace(/\.git$/, '').split('/');
  if (!owner || !name) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'github.com') return { kind: 'github', owner, name };
  if (isGitlab(host)) return { kind: 'gitlab', host, path: u.pathname.replace(/^\/+|\/+$|\.git$/g, '').split('/-/')[0] };
  return { kind: 'gitea', host, owner, name }; // Gitea/Forgejo/Codeberg; probed, ignored if it isn't one
}

// ---------- images ----------
// First real picture in a README: screenshots/GIFs become the cover, logos get shown on a backdrop.
// Badges, sponsor buttons and stat widgets are skipped.
const JUNK_IMG = /shields\.io|\/shield\b|abacus\.|badgen|badge|\/workflows\/|actions\/workflow|travis-ci|codecov|discord(app)?\.com\/api|ko-fi|buymeacoffee|patreon|paypal|liberapay|opencollective|star-history|contrib\.rocks|visitor|hits\.|komarev|readme-stats|vercel\.app\/api|repobeats|forthebadge|\.svg(\?|#|$)/i;
const LOGO_IMG = /logo|icon|banner-small|emblem/i;
// A picture of a launcher or settings window, not of the game: only used when there's no box art either.
const MENU_IMG = /(?:^|[-_.\s])(settings?|options?|config\w*|launcher\w*|install\w*|setup|dashboard|editor|preferences|controls|debug\w*|gui)(?=[-_.\s\d]|$)/i;
const isMenuShot = (u) => { try { return MENU_IMG.test(decodeURIComponent(new URL(u).pathname.split('/').pop())); } catch { return false; } };

function readmeImages(text, rawBase) {
  const found = { shot: null, logo: null, menu: null };
  if (!text) return found;
  const re = /!\[[^\]]*\]\(\s*<?([^)\s>]+)[^)]*\)|<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const m of text.matchAll(re)) {
    let src = (m[1] ?? m[2] ?? '').trim();
    if (!src || src.startsWith('data:') || JUNK_IMG.test(src)) continue;
    const w = m[0].match(/\bwidth\s*=\s*["']?(\d+)/i);
    if (w && +w[1] < 64) continue;
    try { src = new URL(src.replace(/^\.?\//, ''), rawBase).href; } catch { continue; }
    if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\//.test(src)) src += src.includes('?') ? '&raw=true' : '?raw=true';
    if (!/^https:/.test(src)) continue;
    if (LOGO_IMG.test(src) || LOGO_IMG.test(m[0])) found.logo ??= src;
    else if (isMenuShot(src) || /\b(settings|options|config\w*|launcher|installer|setup)\b/i.test(m[0].match(/^!\[([^\]]*)\]/)?.[1] ?? m[0].match(/\balt\s*=\s*["']([^"']*)/i)?.[1] ?? '')) found.menu ??= src;
    else found.shot ??= src;
    if (found.shot) break;
  }
  return found;
}

// og:image and the best icon from a project's own website.
async function scrapeHomepage(url) {
  try {
    const res = await fetch(url, { headers: { ...UA, accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    if (!res.ok || !/html/i.test(res.headers.get('content-type') ?? '')) return {};
    const html = (await res.text()).slice(0, 300000);
    const base = res.url;
    const abs = (u) => { try { const x = new URL(u.replace(/&amp;/g, '&'), base); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };
    const meta = (prop) => {
      for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
        if (new RegExp(`(?:property|name)\\s*=\\s*["']${prop}["']`, 'i').test(tag)) {
          const c = tag.match(/content\s*=\s*["']([^"']+)["']/i);
          if (c) return abs(c[1]);
        }
      }
      return null;
    };
    let icon = null, best = -1;
    for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
      const rel = tag.match(/rel\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? '';
      if (!rel.includes('icon') || rel.includes('mask')) continue;
      const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
      const size = +(tag.match(/sizes\s*=\s*["'](\d+)/i)?.[1] ?? (rel.includes('apple') ? 180 : 32));
      if (href && size > best && abs(href)) { icon = abs(href); best = size; }
    }
    if (!icon) {
      const fav = new URL('/favicon.ico', base).href;
      const r = await fetch(fav, { headers: UA, signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (r?.ok && /image|icon|octet/i.test(r.headers.get('content-type') ?? '')) icon = fav;
    }
    let pageImg = null;
    for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
      const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
      if (!src || src.startsWith('data:') || JUNK_IMG.test(src) || /logo|icon|avatar|sprite|pixel|spacer/i.test(src)) continue;
      const w = +(tag.match(/\bwidth\s*=\s*["']?(\d+)/i)?.[1] ?? 999);
      if (w < 200) continue;
      pageImg = abs(src);
      if (pageImg) break;
    }
    return { ogImage: meta('og:image') ?? meta('twitter:image') ?? meta('twitter:image:src'), pageImg, icon };
  } catch {
    return {};
  }
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

// ---------- GitHub (GraphQL, batched; READMEs make answers big, so 20 per query) ----------
const GH_FIELDS = `
  nameWithOwner url homepageUrl isArchived pushedAt createdAt stargazerCount description isFork parent { nameWithOwner }
  licenseInfo { spdxId name } primaryLanguage { name } hasIssuesEnabled
  openGraphImageUrl usesCustomOpenGraphImage owner { avatarUrl }
  defaultBranchRef { name }
  readmeA: object(expression: "HEAD:README.md") { ... on Blob { text } }
  readmeB: object(expression: "HEAD:readme.md") { ... on Blob { text } }
  tree: object(expression: "HEAD:") { ... on Tree { entries { name } } }
  issues(states: OPEN) { totalCount } repositoryTopics(first: 12) { nodes { topic { name } } }
  latestRelease { tagName name publishedAt url description releaseAssets(first: 50) { nodes { name size downloadCount } } }
  firstRel: releases(first: 1, orderBy: {field: CREATED_AT, direction: ASC}) { nodes { createdAt publishedAt } }
  releases(first: 1, orderBy: {field: CREATED_AT, direction: DESC}) { totalCount nodes { tagName name publishedAt url isPrerelease description releaseAssets(first: 50) { nodes { name size downloadCount } } } }
  refs(refPrefix: "refs/tags/", first: 1, orderBy: {field: TAG_COMMIT_DATE, direction: DESC}) {
    nodes { name target { ... on Commit { committedDate } ... on Tag { tagger { date } target { ... on Commit { committedDate } } } } }
  }`;

// Old releases are sometimes republished later, so use the creation date unless it is older than the repo itself.
const firstReleaseOf = (d) => { const r = d.firstRel?.nodes?.[0]; return !r ? null : r.createdAt >= d.createdAt ? r.createdAt : r.publishedAt; };

// GitHub sometimes answers only part of a question: a repo, a file list or a tag comes back as null plus an error.
// Only "not found" and "blocked" are real answers; anything else is asked again before it's believed.
const realAnswer = (e) => e.type === 'NOT_FOUND' || /\bblocked\b|dmca|could not resolve/i.test(e.message ?? '');
const partial = new Map(); // error type -> how often, for the log
const withoutBlanks = (x) => {
  if (Array.isArray(x)) return x.filter((v) => v !== null).map(withoutBlanks);
  if (x && typeof x === 'object') for (const k in x) x[k] = withoutBlanks(x[k]);
  return x;
};
async function githubBatch(repos, round = 1) {
  const q = 'query {' + repos.map((r, i) => `r${i}: repository(owner: ${JSON.stringify(r.owner)}, name: ${JSON.stringify(r.name)}) {${GH_FIELDS}}`).join('\n') + '}';
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST', signal: AbortSignal.timeout(90000),
      headers: { ...UA, authorization: `bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: q }),
    }).catch((e) => ({ ok: false, status: e.name, text: async () => e.message }));
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (body?.data) {
      const errs = new Map(), again = [];
      for (const e of body.errors ?? []) {
        const k = e.path?.[0];
        if (!errs.has(k) || !realAnswer(e)) errs.set(k, e);
        if (!realAnswer(e)) partial.set(e.type ?? e.message?.slice(0, 60), (partial.get(e.type ?? e.message?.slice(0, 60)) ?? 0) + 1);
      }
      const out = repos.map((_, i) => ({ data: withoutBlanks(body.data[`r${i}`] ?? null), error: errs.get(`r${i}`) ?? null }));
      out.forEach((o, i) => { if ((o.error && !realAnswer(o.error)) || (!o.data && !o.error)) again.push(i); });
      if (again.length && round < 4) {
        await new Promise((r) => setTimeout(r, 3000 * round));
        for (let i = 0; i < again.length; i += 5) { // smaller questions are more likely to get a full answer
          const ids = again.slice(i, i + 5), res2 = await githubBatch(ids.map((n) => repos[n]), round + 1);
          ids.forEach((n, k) => { if (res2[k].data || !out[n].data) out[n] = res2[k]; });
        }
      }
      return out;
    }
    // A batch that keeps failing usually has one huge repo in it: ask for smaller halves.
    if (attempt >= 3 && repos.length > 1 && ![403, 429].includes(res.status)) {
      const mid = repos.length >> 1;
      return [...await githubBatch(repos.slice(0, mid)), ...await githubBatch(repos.slice(mid))];
    }
    if (attempt >= 6) throw new Error(`GitHub GraphQL ${res.status}: ${body ? JSON.stringify(body.errors ?? body).slice(0, 300) : (await res.text()).slice(0, 300)}`);
    // "Too fast" comes as 403 or 429, usually with the seconds to wait.
    const wait = [403, 429].includes(res.status) ? Math.min(Number(res.headers?.get('retry-after')) || 60, 180) * 1000 : 5000 * attempt;
    await new Promise((r) => setTimeout(r, wait));
  }
}

// What the README says about the project: see extract.mjs.
function fromReadme(d) {
  const text = d.readmeA?.text ?? d.readmeB?.text ?? '', branch = d.defaultBranchRef?.name ?? 'HEAD';
  const topics = d.repositoryTopics?.nodes?.map((n) => n?.topic?.name).filter(Boolean) ?? [];
  return {
    intro: readmeIntro(text), readmeNeeds: readmeNeeds(text), ...readmeTech(text, topics), topics,
    shots: readmeShots(text, `https://raw.githubusercontent.com/${d.nameWithOwner}/${branch}/`),
    trailer: readmeVideo(text), readmeDocs: readmeDocs(text, d.url, branch),
  };
}

function fromGithub(d, error) {
  if (!d) {
    const msg = String(error?.message ?? '');
    if (!error || !realAnswer(error)) return { repoState: 'unknown', repoError: msg.slice(0, 160) }; // GitHub never gave a straight answer
    return { repoState: /block|dmca|unavailable/i.test(msg) ? 'blocked' : 'missing', repoError: msg.slice(0, 160) };
  }
  const [owner, name] = d.nameWithOwner.split('/');
  const readme = readmeImages(d.readmeA?.text ?? d.readmeB?.text ?? '', `https://raw.githubusercontent.com/${owner}/${name}/${d.defaultBranchRef?.name ?? 'HEAD'}/`);
  const out = {
    homepage: d.homepageUrl && !/github\.com\//i.test(d.homepageUrl) ? d.homepageUrl : null,
    archived: d.isArchived, lastCommit: d.pushedAt, stars: d.stargazerCount, repoState: 'ok', fullName: d.nameWithOwner.toLowerCase(),
    ogImage: d.usesCustomOpenGraphImage ? d.openGraphImageUrl : null,
    readmeShot: readme.shot, readmeLogo: readme.logo, readmeMenu: readme.menu,
    moved: movedNotice(d.readmeA?.text ?? d.readmeB?.text, d.description, name),
    readmeHead: String(d.readmeA?.text ?? d.readmeB?.text ?? '').replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, ' ').slice(0, 8000),
    community: communityLinks(d.readmeA?.text ?? d.readmeB?.text),
    facts: readmeFacts(d.readmeA?.text ?? d.readmeB?.text), readmeFull: String(d.readmeA?.text ?? d.readmeB?.text ?? '').slice(0, 30000),
    license: d.licenseInfo?.spdxId && d.licenseInfo.spdxId !== 'NOASSERTION' ? d.licenseInfo.spdxId : d.licenseInfo ? 'Other' : null,
    language: d.primaryLanguage?.name ?? null, created: d.createdAt, firstRelease: firstReleaseOf(d), issues: d.hasIssuesEnabled ? `${d.url}/issues` : null,
    description: d.description ?? null,
    files: (d.tree?.entries ?? []).map((e) => e.name), releases: d.releases?.totalCount ?? 0, openIssues: d.hasIssuesEnabled ? d.issues?.totalCount ?? null : null,
    ...fromReadme(d),
    forkOf: d.isFork && d.parent ? `github.com/${d.parent.nameWithOwner}`.toLowerCase() : null,
    avatar: d.owner?.avatarUrl ? `${d.owner.avatarUrl}${d.owner.avatarUrl.includes('?') ? '&' : '?'}s=64` : null,
  };
  const rel = d.latestRelease ?? d.releases.nodes[0];
  if (rel) {
    return { ...out, version: rel.tagName || rel.name, released: rel.publishedAt, releaseUrl: rel.url, prerelease: !d.latestRelease, versionFrom: 'release', notes: rel.description?.slice(0, 6000) ?? null, assets: rel.releaseAssets?.nodes?.map((a) => a.name) ?? [], build: releaseFiles(rel.releaseAssets?.nodes), downloads: rel.releaseAssets?.nodes?.reduce((n, a) => n + (a.downloadCount ?? 0), 0) || null };
  }
  const tag = d.refs.nodes[0];
  if (tag) {
    const t = tag.target;
    return { ...out, version: tag.name, released: t?.committedDate ?? t?.tagger?.date ?? t?.target?.committedDate ?? null, releaseUrl: `${d.url}/releases/tag/${encodeURIComponent(tag.name)}`, versionFrom: 'tag' };
  }
  return out;
}

// Discord / Reddit / Matrix links in a README: the project's community.
function communityLinks(readme) {
  const found = new Map();
  for (const m of String(readme ?? '').matchAll(/https?:\/\/(?:www\.)?(discord\.gg\/[\w-]+|discord\.com\/invite\/[\w-]+|reddit\.com\/r\/\w+|matrix\.to\/#\/[#!@][\w.:-]+)/gi)) {
    const u = 'https://' + m[1].replace(/[)\].,*]+$/, '');
    const label = /discord/i.test(u) ? 'Discord' : /reddit/i.test(u) ? `r/${u.split('/r/')[1]}` : 'Matrix';
    if (![...found.values()].includes(label)) found.set(u, label);
    if (found.size >= 3) break;
  }
  return [...found].map(([url, label]) => ({ url, label }));
}

// Everything the README tells us, for hosts other than GitHub. `raw` is where its relative pictures live.
function forgeReadme(text, { raw, web, branch, description, topics = [], name = web?.split('/').pop() }) {
  const pic = readmeImages(text, raw);
  return {
    readmeShot: pic.shot, readmeLogo: pic.logo, readmeMenu: pic.menu, moved: movedNotice(text, description, name),
    readmeHead: text.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, ' ').slice(0, 8000), readmeFull: text.slice(0, 30000),
    community: communityLinks(text), facts: readmeFacts(text), description: description || null,
    intro: readmeIntro(text), readmeNeeds: readmeNeeds(text), ...readmeTech(text, topics), topics,
    shots: readmeShots(text, raw), trailer: readmeVideo(text), readmeDocs: readmeDocs(text, web, branch),
  };
}
const politeText = (url) => politeGet(url, { text: true }).catch(() => '');
const README_FILE = /^read-?me(?:[-_.](?:en|english))?(?:\.(?:md|markdown|rst|txt|adoc))?$/i;
// A 404 only means "gone" on a site that hosts code; a product page such as ableton.com/live isn't one.
const gone = (e, host) => ({ repoState: e.status === 404 && looksLikeForge(host) ? 'missing' : looksLikeForge(host) ? 'unknown' : 'none' });

async function fromGitea({ host, owner, name }) {
  const base = `https://${host}/api/v1/repos/${owner}/${name}`;
  try {
    const repo = await politeGet(base);
    if (!repo?.html_url) return { repoState: 'none' };
    const branch = repo.default_branch, raw = `${repo.html_url}/raw/branch/${branch}/`;
    const [tree, langs, rels] = await Promise.all([politeGet(`${base}/contents`).catch(() => []), politeGet(`${base}/languages`).catch(() => ({})), politeGet(`${base}/releases?limit=50`).catch(() => [])]);
    const files = Array.isArray(tree) ? tree.map((f) => f.name) : [];
    const text = await politeText(`${base}/raw/${files.find((f) => README_FILE.test(f)) ?? 'README.md'}`);
    const out = {
      homepage: repo.website || null, archived: repo.archived, lastCommit: repo.updated_at, stars: repo.stars_count, repoState: 'ok', avatar: repo.owner?.avatar_url ?? null,
      ...forgeReadme(text, { raw, web: repo.html_url, branch, description: repo.description, topics: repo.topics ?? [] }),
      created: repo.created_at, language: repo.language || Object.keys(langs)[0] || null, files, releases: repo.release_counter ?? rels.length,
      issues: repo.has_issues ? `${repo.html_url}/issues` : null, openIssues: repo.has_issues ? repo.open_issues_count ?? null : null,
      firstRelease: rels.length && rels.length < 50 ? rels.at(-1).published_at : null, forkOf: repo.fork ? repoKey(repo.parent?.html_url) : null,
    };
    if (out.readmeDocs?.startsWith(`${repo.html_url}/blob/`)) out.readmeDocs = out.readmeDocs.replace('/blob/', '/src/branch/');
    const rel = rels[0];
    if (rel) {
      const assets = (rel.assets ?? []).map((a) => ({ name: a.name, size: a.size, downloadCount: a.download_count }));
      return { ...out, version: rel.tag_name || rel.name, released: rel.published_at, releaseUrl: rel.html_url, prerelease: rel.prerelease, versionFrom: 'release', notes: rel.body?.slice(0, 6000) ?? null, assets: assets.map((a) => a.name), build: releaseFiles(assets), downloads: assets.reduce((n, a) => n + (a.downloadCount ?? 0), 0) || null };
    }
    return out;
  } catch (e) { return gone(e, host); }
}

// ---------- GitLab ----------
async function fromGitlab(list) { // same host; answers for up to 20 at a time
  const host = list[0].host;
  let nodes;
  try { nodes = (await gitlabProjects(host, `fullPaths: ${JSON.stringify(list.map((t) => t.path))}, first: 20`, { full: true })).nodes; } catch (e) { return list.map(() => gone(e, host)); }
  return Promise.all(list.map(async ({ path }) => {
    const repo = nodes.find((n) => n.fullPath.toLowerCase() === path.toLowerCase());
    if (!repo) return { repoState: 'missing' };
    const web = repo.webUrl, branch = repo.repository?.rootRef ?? 'main', tree = repo.repository?.tree;
    const text = repo.repository?.blobs?.nodes?.[0]?.rawTextBlob ?? '';
    const out = {
      archived: !!repo.archived, lastCommit: repo.lastActivityAt, stars: repo.starCount, repoState: 'ok', avatar: repo.avatarUrl ?? null,
      ...forgeReadme(text, { raw: `${web}/-/raw/${branch}/`, web: `${web}/-`, branch, description: repo.description, topics: repo.topics ?? [] }),
      created: repo.createdAt, language: repo.languages?.[0]?.name ?? null, files: [...(tree?.trees?.nodes ?? []), ...(tree?.blobs?.nodes ?? [])].map((f) => f.name),
      releases: repo.releases?.count ?? 0, issues: repo.issuesEnabled ? `${web}/-/issues` : null, openIssues: repo.issuesEnabled ? repo.openIssuesCount ?? null : null,
      firstRelease: repo.oldest?.nodes?.[0]?.releasedAt ?? null,
    };
    const rel = repo.releases?.nodes?.[0];
    if (rel) {
      const assets = (rel.assets?.links?.nodes ?? []).map((a) => ({ name: a.name, size: 0 }));
      return { ...out, version: rel.tagName, released: rel.releasedAt, releaseUrl: rel.links?.selfUrl ?? `${web}/-/releases`, versionFrom: 'release', notes: rel.description?.slice(0, 6000) ?? null, assets: assets.map((a) => a.name), build: releaseFiles(assets) };
    }
    const tags = await politeGet(`https://${host}/api/v4/projects/${encodeURIComponent(path)}/repository/tags?per_page=1`).catch(() => []);
    if (tags[0]) return { ...out, version: tags[0].name, released: tags[0].commit?.committed_date, releaseUrl: `${web}/-/tags/${tags[0].name}`, versionFrom: 'tag' };
    return out;
  }));
}

// ---------- resolve ----------
// The two remake lists add some 1,800 repos and most don't qualify (no release, few stars, long idle), so
// those are screened with a cheap query before anything heavy is asked about them.
{
  const listed = new Set(existsSync('data/projects.json') ? readJson('data/projects.json').projects.map((p) => p.id) : []);
  const ask = rows.flatMap((r, i) => { const t = r.maxIdle && !listed.has(r.id) ? parseRepo(r.url) : null; return t?.kind === 'github' ? [{ i, ...t }] : []; });
  const drop = new Set();
  for (let at = 0; at < ask.length; at += 50) {
    const part = ask.slice(at, at + 50);
    const query = 'query {' + part.map((t, n) => `r${n}: repository(owner: ${JSON.stringify(t.owner)}, name: ${JSON.stringify(t.name)}) { stargazerCount pushedAt primaryLanguage { name } releases { totalCount } refs(refPrefix: "refs/tags/", first: 0) { totalCount } }`).join('\n') + '}';
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST', signal: AbortSignal.timeout(60000), body: JSON.stringify({ query }),
      headers: { ...UA, authorization: `bearer ${TOKEN}`, 'content-type': 'application/json' },
    }).catch(() => null);
    const body = res?.ok ? await res.json().catch(() => null) : null;
    if (!body?.data) continue; // no answer: the full query decides
    const gone = new Set((body.errors ?? []).filter((e) => e.type === 'NOT_FOUND').map((e) => e.path?.[0]));
    part.forEach((t, n) => {
      const d = body.data[`r${n}`], r = rows[t.i];
      if (gone.has(`r${n}`) || (d && (d.stargazerCount < r.minStars || !d.primaryLanguage || !(Date.now() - Date.parse(d.pushedAt) < r.maxIdle * 86400000)
        || !(d.releases?.totalCount || d.refs?.totalCount)))) drop.add(t.i);
    });
  }
  const left = rows.filter((_, i) => !drop.has(i));
  rows.length = 0; rows.push(...left);
  console.log(`remake lists: ${ask.length} repos screened, ${drop.size} don't qualify`);
}
const targets = rows.map((r) => parseRepo(r.releaseRepo || r.url));
const info = new Array(rows.length).fill(null);

const ghIdx = targets.map((t, i) => (t?.kind === 'github' ? i : -1)).filter((i) => i >= 0);
const chunks = [];
for (let s = 0; s < ghIdx.length; s += 20) chunks.push(ghIdx.slice(s, s + 20));
let asked = 0, lateReadmes = 0;
await pool(chunks, 4, async (chunk) => {
  const res = await githubBatch(chunk.map((i) => targets[i]));
  // READMEs under another name (README.rst, Readme.md, docs/README.md...) need a request of their own.
  await Promise.all(res.map(async ({ data: d }) => {
    if (!d || d.readmeA?.text || d.readmeB?.text) return;
    const names = (d.tree?.entries ?? []).map((e) => e.name);
    const file = names.find((n) => /^read-?me(?:[-_.](?:en|english))?(?:\.(?:md|markdown|rst|txt|adoc))?$/i.test(n)) ?? (names.includes('.github') ? '.github/README.md' : names.includes('docs') ? 'docs/README.md' : null);
    if (!file) return;
    const r = await fetch(`https://raw.githubusercontent.com/${d.nameWithOwner}/HEAD/${file}`, { headers: UA, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r?.ok) { d.readmeA = { text: (await r.text()).slice(0, 200000) }; lateReadmes++; }
  }));
  chunk.forEach((i, k) => (info[i] = fromGithub(res[k].data, res[k].error)));
  asked += chunk.length;
  process.stdout.write(`github ${asked}/${ghIdx.length}\r`);
});
// To GraphQL a repo that was taken down, renamed or deleted is just "not found". The plain API tells them apart.
{
  const lost = ghIdx.filter((i) => info[i]?.repoState === 'missing'), known = new Set(ghIdx.map((i) => `${targets[i].owner}/${targets[i].name}`.toLowerCase()));
  const renamed = [];
  let down = 0;
  await pool(lost, 4, async (i) => {
    const r = await fetch(`https://api.github.com/repos/${targets[i].owner}/${targets[i].name}`, { headers: { ...UA, authorization: `bearer ${TOKEN}` }, signal: AbortSignal.timeout(20000) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.status === 451) { info[i] = { ...info[i], repoState: 'blocked', block: j?.block }; down++; }
    else if (r?.ok && j?.full_name && !known.has(j.full_name.toLowerCase())) renamed.push([i, j.full_name.split('/')]);
  });
  if (renamed.length) (await githubBatch(renamed.map(([, [owner, name]]) => ({ owner, name })))).forEach((d, k) => { if (d.data) info[renamed[k][0]] = fromGithub(d.data, d.error); });
  console.log(`\n${lost.length} not found on GitHub: ${down} taken down, ${renamed.length} renamed`);
}
console.log(`\n${lateReadmes} READMEs found under another name; partial answers from GitHub: ${[...partial].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}, ${info.filter((x) => x?.repoState === 'unknown').length} never answered`);
{
  const jobs = targets.flatMap((t, i) => (t?.kind === 'gitea' ? [[i]] : [])), byHost = new Map();
  targets.forEach((t, i) => { if (t?.kind === 'gitlab') byHost.set(t.host, [...(byHost.get(t.host) ?? []), i]); });
  for (const list of byHost.values()) for (let i = 0; i < list.length; i += 20) jobs.push(list.slice(i, i + 20));
  await pool(jobs, 6, async (ids) => {
    const got = targets[ids[0]].kind === 'gitlab' ? await fromGitlab(ids.map((i) => targets[i])) : [await fromGitea(targets[ids[0]])];
    ids.forEach((i, k) => (info[i] = got[k]));
  });
}
// A site that's down or busy says nothing about the project, so what we knew last time stays.
{
  const CACHE = 'data/forge-cache.json', was = existsSync(CACHE) ? readJson(CACHE) : {}, now = {};
  let reused = 0;
  targets.forEach((t, i) => {
    if (!['gitea', 'gitlab'].includes(t?.kind)) return;
    const k = repoKey(rows[i].releaseRepo || rows[i].url);
    if (info[i]?.repoState === 'unknown' && was[k]) { info[i] = was[k]; reused++; }
    if (info[i]?.repoState === 'ok') now[k] = info[i];
  });
  writeFileSync(CACHE, JSON.stringify(Object.fromEntries(Object.entries(now).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n');
  console.log(`${Object.keys(now).length} projects read from other code hosts, ${reused} from last time`);
}

// Links to other code hosts inside everything we just read. No search engine covers small self-hosted
// servers, so forges.mjs starts from these.
{
  const links = new Map();
  rows.forEach((r, i) => {
    const text = `${info[i]?.readmeFull ?? ''}\n${info[i]?.notes ?? ''}\n${r.homepage ?? ''}\n${info[i]?.homepage ?? ''}`;
    for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})\/([\w.-]+(?:\/[\w.-]+)+)/gi)) {
      const host = m[1].toLowerCase();
      if (!looksLikeForge(host) || /^(code\.(google|visualstudio|claude|jquery)\.|git\.(kernel|io|savannah|gnome|ffmpeg)|src\.)/.test(host)) continue;
      const key = repoKey(`https://${host}/${m[2].split('/-/')[0].replace(/\.git$|[.]+$/, '')}`);
      if (key && key !== repoKey(r.url)) links.set(key, r.id);
    }
  });
  writeFileSync('data/forge-links.json', JSON.stringify(Object.fromEntries([...links].sort()), null, 0).replace(/","/g, '",\n"') + '\n');
  console.log(`${links.size} links to other code hosts found in READMEs`);
}

// The project's own website: its og:image and favicon.
// Lists of everything (disassemblies, throwaway GTA VI repos): keep only what shipped / has a following.
{
  // Something already listed that has since been taken down or deleted stays, so the page can say what happened.
  const listed = new Set(existsSync('data/projects.json') ? readJson('data/projects.json').projects.map((p) => p.id) : []);
  const seen = new Set(rows.flatMap((r, i) => (info[i]?.fullName && !r.maxIdle ? [info[i].fullName] : [])));
  const idle = (r, i) => r.maxIdle && !(Date.now() - Date.parse(info[i]?.lastCommit) < r.maxIdle * 86400000);
  const copy = (r, i) => r.maxIdle && info[i]?.fullName && (seen.has(info[i].fullName) || !seen.add(info[i].fullName));
  const keep = rows.map((r, i) => (listed.has(r.id) && ['missing', 'blocked'].includes(info[i]?.repoState))
    || (!(r.requireRelease && !info[i]?.version) && !(r.minStars && (info[i]?.stars ?? 0) < r.minStars)
      && !(r.requireSource && info[i]?.repoState === 'ok' && !info[i]?.language) // only binaries in the repo
      && !idle(r, i) && !copy(r, i)));
  const dropped = keep.filter((k) => !k).length;
  for (const arr of [rows, info, targets]) { const kept = arr.filter((_, i) => keep[i]); arr.length = 0; arr.push(...kept); }
  console.log(`dropped ${dropped} list entries with no release / too few stars`);
}
const homepages = rows.map((r, i) => safeHttps(r.homepage ?? info[i]?.homepage));
const site = new Array(rows.length).fill(null);
// A website that doesn't load this time keeps the picture and icon it gave before.
const SITE_CACHE = 'data/site-cache.json', siteWas = existsSync(SITE_CACHE) ? readJson(SITE_CACHE) : {}, siteNow = {};
await pool([...homepages.keys()].filter((i) => homepages[i]), 8, async (i) => {
  const got = await scrapeHomepage(homepages[i]), loaded = Object.keys(got).length > 0;
  site[i] = loaded ? got : siteWas[homepages[i]] ?? got;
  if (Object.keys(site[i]).length) siteNow[homepages[i]] = site[i];
});
writeFileSync(SITE_CACHE, JSON.stringify(Object.fromEntries(Object.entries(siteNow).sort(([a], [b]) => (a < b ? -1 : 1)))) + '\n');
console.log(`scraped ${site.filter(Boolean).length} homepages`);

function pickCover(r, x, w) {
  if (r.cover) return [r.cover, r.coverFit ?? 'cover'];
  if (x.ogImage) return [x.ogImage, 'cover'];
  if (w?.ogImage && !/recomplauncher\.com\/assets/.test(w.ogImage)) return [w.ogImage, 'cover'];
  if (x.readmeShot) return [x.readmeShot, 'cover'];
  if (r.adgArt && !isMenuShot(r.adgArt)) return [r.adgArt, 'cover'];
  if (w?.pageImg && !isMenuShot(w.pageImg) && !/recomplauncher\.com\/assets/.test(w.pageImg)) return [w.pageImg, 'cover'];
  if (x.readmeLogo) return [x.readmeLogo, 'logo'];
  return [null, null];
}

// ---------- community mod hubs (Thunderstore communities, GameBanana game pages) ----------
const normName = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b(recompiled|recompilation|recomp|pc port|port|decomp|decompilation|the)\b/g, '').replace(/[^a-z0-9]+/g, '');
// Each site is remembered on its own (see lastGood), so one being down can't hide behind the other.
// Only hubs named for a port or recomp count: a plain "Majora's Mask" community is for the original game.
const counts = (h) => h.recompish && h.key.length >= 4;
async function thunderstoreHubs() {
  const hubs = [];
  let url = 'https://thunderstore.io/api/experimental/community/?page_size=500';
  for (let page = 0; url && page < 20; page++) {
    const body = await getJson(url);
    for (const c of body.results ?? []) hubs.push({ key: normName(c.name), label: 'Thunderstore', url: `https://thunderstore.io/c/${c.identifier}/`, recompish: /recomp|port|decomp/i.test(c.name) });
    url = body.pagination?.next_link;
  }
  return hubs.filter(counts);
}
async function gamebananaHubs() {
  const hubs = [];
  for (const term of ['Recompiled', 'Recomp', 'PC Port', 'Decomp']) {
    const body = await getJson(`https://gamebanana.com/apiv11/Util/Search/Results?_sSearchString=${encodeURIComponent(term)}&_sModelName=Game&_nPerpage=50`);
    for (const g of body._aRecords ?? []) hubs.push({ key: normName(g._sName), label: 'GameBanana', url: g._sProfileUrl, recompish: true });
  }
  return hubs.filter(counts);
}
const hubs = [...await lastGood('Thunderstore', thunderstoreHubs), ...await lastGood('GameBanana', gamebananaHubs)];
writeFileSync(SOURCE_CACHE, JSON.stringify(sourceCache) + '\n');
function modsFor(r) {
  // the project's own name always counts; the game's title only for recomps (a decomp/engine of the
  // same game is a different program, and a hub for "X Recompiled" mods won't fit it)
  const byTitle = r.method === 'Static recompilation' ? [normName(r.game), normName(String(r.game).replace(/\s*\(.*$/, ''))] : [];
  const keys = new Set([normName(r.project), ...byTitle].filter((k) => k.length >= 4));
  const seen = new Set();
  const auto = hubs.filter((h) => keys.has(h.key) && !seen.has(h.url) && seen.add(h.url)).map(({ label, url }) => ({ label, url }));
  return [...(r.mods ?? []), ...auto.filter((a) => !(r.mods ?? []).some((m) => m.url === a.url))];
}
console.log(`mod hubs: ${hubs.length} candidates`);

// ---------- Wikipedia box art for whatever is still bare ----------
// Exact-title lookups, 50 per request, cached in data/wiki-art.json so we don't re-ask every run.
const WIKI_CACHE = 'data/wiki-art.json';
const wikiCache = existsSync(WIKI_CACHE) ? readJson(WIKI_CACHE) : {};
const cleanTitle = (t) => t.replace(/\s*\(.*$/, '').replace(/[)\]]+/g, '').replace(/\s+(PC Port|Recomp(iled)?|Remastered Port|Decomp(ilation)?)$/i, '').replace(/\s+/g, ' ').trim();
async function wikiLookup(titles) {
  const url = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageimages|description|pageprops',
    piprop: 'original|thumbnail', pithumbsize: '640', pilicense: 'any', ppprop: 'disambiguation', titles: titles.join('|'),
  });
  let body;
  for (let attempt = 1; ; attempt++) {
    try { body = await getJson(url, { 'user-agent': 'recomp-tracker-build/1.0 (static site generator)' }); break; }
    catch (e) { if (e.status !== 429 || attempt >= 5) throw e; await new Promise((r) => setTimeout(r, 4000 * attempt)); }
  }
  await new Promise((r) => setTimeout(r, 1200)); // stay well under Wikipedia's anonymous rate limit
  const norm = new Map();
  for (const n of body.query?.normalized ?? []) norm.set(n.to, n.from);
  for (const n of body.query?.redirects ?? []) norm.set(n.to, norm.get(n.from) ?? n.from);
  const found = {};
  for (const pg of body.query?.pages ?? []) {
    const asked = norm.get(pg.title) ?? pg.title;
    const isGame = /video game|game\b/i.test(pg.description ?? '') && !pg.pageprops?.disambiguation;
    const img = pg.thumbnail?.source ?? pg.original?.source;
    found[asked] = !pg.missing && isGame && img ? { img, page: `https://en.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}` } : null;
  }
  return found;
}
async function wikiArt(titles) {
  const now = Date.now();
  const stale = (k) => !wikiCache[k] || now - Date.parse(wikiCache[k].checked) > (wikiCache[k].img ? 30 : 10) * 86400000;
  const want = [...new Set(titles)].filter(stale);
  for (let i = 0; i < want.length; i += 50) {
    const chunk = want.slice(i, i + 50);
    try {
      const a = await wikiLookup(chunk);
      const miss = chunk.filter((t) => !a[t]);
      const b = miss.length ? await wikiLookup(miss.map((t) => `${t} (video game)`)) : {};
      for (const t of chunk) {
        const hit = a[t] ?? b[`${t} (video game)`] ?? null;
        wikiCache[t] = { img: hit?.img ?? null, page: hit?.page ?? null, checked: new Date().toISOString() };
      }
    } catch (e) { console.warn('wikipedia:', e.message); }
  }
  writeFileSync(WIKI_CACHE, JSON.stringify(Object.fromEntries(Object.entries(wikiCache).sort()), null, 1) + '\n');
}
const bare = rows.map((r, i) => ((r.kind ?? 'port') !== 'port' || pickCover(r, info[i] ?? {}, site[i])[0] ? null : cleanTitle(r.game)));
await wikiArt(bare.filter(Boolean));
console.log(`wikipedia art for ${bare.filter((t) => t && wikiCache[t]?.img).length} of ${bare.filter(Boolean).length} bare cards`);

const out = rows.map((r, i) => {
  const x = info[i] ?? {};
  let [cover, coverFit] = pickCover(r, x, site[i]);
  const wiki = bare[i] ? wikiCache[bare[i]] : null;
  if (!cover && wiki?.img) [cover, coverFit] = [wiki.img, 'box'];
  if (!cover && (x.readmeMenu ?? r.adgArt)) [cover, coverFit] = [x.readmeMenu ?? r.adgArt, 'cover'];
  return {
    id: r.id,
    game: r.game,
    console: r.console,
    project: r.project,
    url: r.url,
    homepage: r.homepage ?? x.homepage ?? null, // our own value wins over the repo's
    docs: r.docs ?? x.readmeDocs ?? null,
    cover, coverFit,
    icon: r.icon ?? site[i]?.icon ?? x.avatar ?? null,
    video: r.video ?? null,
    trailer: r.video ? null : x.trailer ?? null,
    shots: (x.shots ?? []).filter((s) => s !== cover),
    mods: modsFor(r),
    kind: r.kind ?? 'port',
    wiki: wiki?.page ?? null,
    ai: !!r.ai,
    method: r.method,
    // A repo GitHub no longer serves (deleted, private or DMCA'd: GraphQL can't tell them apart) is offline.
    stage: x.repoState === 'blocked' ? 'Taken down' : x.repoState === 'missing' && r.stage !== 'Taken down' ? 'Offline' : r.stage,
    platforms: r.platforms ?? [],
    note: r.note ?? '',
    version: x.version ?? null,
    released: x.released ?? null,
    releaseUrl: x.releaseUrl ?? null,
    prerelease: !!x.prerelease,
    versionFrom: x.versionFrom ?? null,
    lastCommit: x.lastCommit ?? null,
    stars: x.stars ?? null,
    archived: !!x.archived,
    repoState: x.repoState ?? (targets[i] ? 'unknown' : 'none'),
    source: r.source,
    needs: r.needs ?? ((r.kind ?? 'port') === 'port' ? x.readmeNeeds ?? null : null),
    inLauncher: !!r.inLauncher,
    abandoned: !!r.abandoned,
    _gameKeys: r.gameKeys ?? [],
    _notes: x.notes ?? null,
    rcpPage: r.rcpPage ?? null,
    community: x.community ?? [],
    facts: (r.kind ?? 'port') === 'port' ? x.facts ?? [] : [],
    copies: (r.kind ?? 'port') === 'port' ? gameCopies(x.readmeFull, r.console) : [],
    from: { ...(!r.needs && x.readmeNeeds && { needs: 'README' }), ...(r.stageWhy && { stage: r.stageWhy }) },
    gfx: x.gfx ?? [], kits: x.kits ?? [], topics: x.topics ?? [],
    mb: x.build?.mb ?? {}, files: x.build?.files ?? [], releases: x.releases ?? 0, openIssues: x.openIssues ?? null,
    license: x.license ?? null, language: x.language ?? null, created: x.created ?? null, firstRelease: x.firstRelease < x.released ? x.firstRelease : null, // some projects delete and recreate one rolling release
    issues: x.issues ?? null, downloads: x.downloads ?? null,
    note2: !r.note ? x.description || x.intro || undefined : undefined,
    _moved: x.moved ?? null,
    _down: takedown(x.block), ended: r.ended ?? null,
    replaces: r.replaces ?? [],
    _readme: x.readmeHead ?? '', _readmeFull: x.readmeFull ?? '', _desc: x.description ?? '',
    _forkOf: x.forkOf ?? null,
  };
});

const DAY_MS = 86400000;
const ageDays = (d) => (d ? (Date.now() - Date.parse(d)) / DAY_MS : Infinity);

// ---------- a game name for projects that only give their own ("FaceShip" -> Super Mario Galaxy 2) ----------
// The project's own words first (see infer.mjs), then the name RecompLauncher uses for a same-named repo.
{
  const same = new Map();
  for (const r of rl) {
    const k = squash(r.url.split('/').pop());
    if (r.game && k.length >= 6 && squash(r.game) !== squash(r.project)) same.set(k, new Set([...(same.get(k) ?? []), cleanTitle(r.game)]));
  }
  const listed = rows.filter((r) => (r.kind ?? 'port') === 'port' && r.game && squash(cleanTitle(r.game)) !== squash(r.project)).map((r) => cleanTitle(r.game));
  const nameFor = makeNamer([...RCP_GAME_NAMES, ...listed, ...rl.filter((r) => r.game && squash(r.game) !== squash(r.project)).map((r) => cleanTitle(r.game))]);
  let fixed = 0;
  for (const p of out) {
    if (p.kind !== 'port' || squash(cleanTitle(p.game)) !== squash(p.project)) continue;
    const heading = p._readme.match(/^\s*#\s+(.+)$/m)?.[1] ?? '';
    let g = nameFor({ project: p.project, url: p.url, description: p._desc || p.note, heading });
    if (!g) { const s = same.get(squash(String(p.url).split('/').pop())); if (s?.size === 1) g = [...s][0]; }
    if (g) { p.game = g; p.from.game = 'worked out from the project’s own name and description'; fixed++; }
  }
  console.log(`game names found for ${fixed} projects that only had their own name`);
}

// ---------- decomp.dev progress for matching decompilations ----------
const DD_CACHE = 'data/decomp-progress.json';
const ddCache = existsSync(DD_CACHE) ? readJson(DD_CACHE) : {};
{
  const want = out.filter((p) => p.method === 'Decompilation' && /github\.com\//.test(p.url ?? ''));
  const stale = want.filter((p) => { const c = ddCache[repoKey(p.url)]; return !c || ageDays(c.checked) > (c.pct == null ? 14 : 3); });
  await pool(stale, 6, async (p) => {
    const k = repoKey(p.url), path = k.split('/').slice(1).join('/');
    try {
      const r = await fetch(`https://decomp.dev/${path}?mode=shield`, { headers: { ...UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok && r.status !== 404) return; // the site is having trouble: keep what we had
      const j = r.ok ? await r.json() : null;
      const pct = j?.message ? parseFloat(j.message) : NaN;
      ddCache[k] = { pct: Number.isFinite(pct) ? pct : null, checked: new Date().toISOString() };
    } catch { /* try again next run */ }
  });
  for (const p of want) { const c = ddCache[repoKey(p.url)]; if (c?.pct != null) { p.progress = c.pct; p.progressUrl = `https://decomp.dev/${repoKey(p.url).split('/').slice(1).join('/')}`; } }
  writeFileSync(DD_CACHE, JSON.stringify(Object.fromEntries(Object.entries(ddCache).sort()), null, 1) + '\n');
  console.log(`decomp.dev progress for ${want.filter((p) => p.progress != null).length} of ${want.length} decompilations`);
}

// ---------- which OSes a project ships for ----------
// Listed platforms first; otherwise read them off the latest release's file names, then the note.
const OS_RULES = [
  ['Windows', /win(dows|64|32|_x64|-x64)?\b|[-_.]x(64|86)\.(zip|7z)$|\.exe$|\.msi$|\.msix|x86_64-pc-windows|mingw/i],
  ['Linux', /linux|\.appimage$|\.deb$|\.rpm$|\.flatpak|steam ?deck|steamos|x86_64-unknown-linux/i],
  ['macOS', /mac(os|osx)?\b|darwin|osx|\.dmg$|apple-?silicon|universal2/i],
  ['Android', /android|\.apk$|\.aab$/i],
  ['iOS', /\bios\b|iphone|ipad|\.ipa$|tvos/i],
  ['Console', /^console$/i], // set by hand in overrides.json
  ['Web', /^web$/i],
];
function osOf(listed, assets, note) {
  const found = new Set();
  for (const pl of listed ?? []) for (const [os, re] of OS_RULES) if (re.test(pl)) found.add(os);
  if (!found.size) for (const a of assets ?? []) for (const [os, re] of OS_RULES) if (re.test(a)) found.add(os);
  if (!found.size && note) for (const [os, re] of OS_RULES) if (os !== 'Windows' ? re.test(note) : /\bwindows\b|\.exe\b|\bwin64\b/i.test(note)) found.add(os);
  return OS_RULES.map(([os]) => os).filter((os) => found.has(os));
}
out.forEach((p, i) => {
  p.os = osOf(rows[i].platforms, info[i]?.assets, p.note);
  if (p.os.length) p.from.os = osOf(rows[i].platforms).length ? 'list' : osOf(null, info[i]?.assets).length ? 'names of the release files' : 'project description';
  // a released PC fix/launcher with no OS hints is almost always a Windows build
  if (!p.os.length && p.kind === 'tool' && p.version) { p.os = ['Windows']; p.from.os = 'assumed: a released tool that names no system'; }
  if (p.kind === 'port') {
    if (runsOnConsole({ url: p.url, assets: info[i]?.assets, description: p._desc || p.note }) && !p.os.includes('Console')) { p.os.push('Console'); p.from.os ??= 'release files or description'; }
    // a decomp with no release has nothing to run; its README only says what you can build it on
    if (!p.os.length && (p.version || p.method !== 'Decompilation')) { p.os = osFromReadme(p._readmeFull); if (p.os.length) p.from.os = 'README'; }
    if (p.stage === 'Unconfirmed') {
      const g = guessStage({ ...p, assets: info[i]?.assets, homepage: p.homepage && !/github\.com|decomp\.dev/.test(p.homepage) ? p.homepage : null, description: p._desc || p.note, readme: p._readme, ageDays: ageDays(p.created) });
      if (g) [p.stage, p.stageGuess] = g;
      // a release that looks finished says little here: these all run a leaked build and none plays it through cleanly yet
      if (p.stage === 'Working' && p.stageGuess && p.game === 'Grand Theft Auto VI') [p.stage, p.stageGuess] = ['Beta', 'every GTA VI port is still experimental'];
    }
  }
  const files = info[i]?.files, released = p.version || p.kind !== 'port';
  // Web and server software runs in Docker or on a server and is used from a browser, on any system.
  if (p.kind === 'software' && !osOf(rows[i].platforms, info[i]?.assets).length && runsAsServer({ files, readme: p._readmeFull, description: `${p._desc} ${p.note}` })) { p.os = ['Web']; p.from.os = 'README and Docker files'; }
  if (!p.os.length && released && p.kind !== 'port') { p.os = osFromReadme(p._readmeFull); if (p.os.length) p.from.os = 'README'; }
  if (!p.os.length && released) { p.os = osFromFiles({ files, assets: info[i]?.assets, language: p.language }); if (p.os.length) p.from.os = 'build files in the repo'; }
  if (!p.os.length && released && p.kind !== 'port' && /^(?:Python|JavaScript|TypeScript|PHP|Ruby|Java|Go|HTML|Kotlin)$/.test(p.language ?? '')) { p.os = ['Windows', 'Linux', 'macOS']; p.from.os = `assumed: it is written in ${p.language}, which runs on all three`; }
  // Nothing to install yet: "unknown system" would be the wrong thing to say.
  if (!p.os.length && p.repoState === 'ok' && (!p.version || p.stage === 'Source only' || p.method === 'Decompilation')) p.noBuild = true;
  delete p._readme; delete p._readmeFull; delete p._desc;
});
{
  const est = out.filter((p) => p.stageGuess), n = {};
  for (const p of est) n[p.stage] = (n[p.stage] ?? 0) + 1;
  console.log(`status estimated for ${est.length}: ${JSON.stringify(n)}; still unconfirmed ${out.filter((p) => p.stage === 'Unconfirmed' && p.kind === 'port').length}`);
}

// ---------- one card per repo: projects like nxnative cover many games ----------
const STAGE_RANK = { Working: 0, Beta: 1, Early: 2, Unconfirmed: 3, 'Source only': 4, Offline: 5, 'Taken down': 6 };
const groups = new Map();
for (const p of out) { const k = repoKey(p.url) ?? p.id; groups.set(k, [...(groups.get(k) ?? []), p]); }
const merged = [];
for (const list of groups.values()) {
  if (list.length === 1) { merged.push(list[0]); continue; }
  list.sort((a, b) => (STAGE_RANK[a.stage] ?? 9) - (STAGE_RANK[b.stage] ?? 9) || (b.released ?? '').localeCompare(a.released ?? ''));
  const base = list[0];
  const games = [...new Set(list.map((p) => p.game.replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/, '').trim()))].sort((a, b) => a.localeCompare(b));
  const consoles = [...new Set(list.map((p) => p.console))];
  merged.push({
    ...base,
    game: base.project,
    games,
    console: consoles.length === 1 ? consoles[0] : 'Multi',
    note: base.note,
    cover: base.cover ?? list.find((p) => p.cover)?.cover ?? null,
    coverFit: base.cover ? base.coverFit : list.find((p) => p.cover)?.coverFit ?? null,
    mods: [...new Map(list.flatMap((p) => p.mods).map((m) => [m.url, m])).values()],
    os: OS_RULES.map(([os]) => os).filter((os) => list.some((p) => p.os.includes(os))),
    aliases: list.map((p) => p.id),
  });
}
out.length = 0;
out.push(...merged);

// ---------- other ways to play the same game ----------
// Same Recompendium game id, or the same title once "Recompiled", "(SNES)", punctuation etc. are gone.
const byGame = new Map();
for (const p of out) {
  if (p.kind !== 'port') continue;
  const keys = new Set([...(p._gameKeys ?? []).map((k) => `id:${k}`), ...[p.game, ...(p.games ?? [])].flatMap(splitCombo).map(gameKey).filter((k) => k.length > 2)]); // helpers in games.mjs
  p._keys = keys;
  for (const k of keys) byGame.set(k, [...(byGame.get(k) ?? []), p.id]);
}
for (const p of out) {
  const alts = new Set();
  for (const k of p._keys ?? []) for (const id of byGame.get(k)) if (id !== p.id) alts.add(id);
  p.alts = [...alts].slice(0, 60);
  delete p._keys; delete p._gameKeys;
}

// ---------- superseded projects ----------
// A project is hidden by default (still listed with a filter) when it points somewhere else:
//  - its README/description says it's discontinued or moved, and links the successor (NX2navi -> Triforce)
//  - it's a GitHub fork of a project we list, with fewer stars and no newer release of its own
//  - the original went quiet while a fork of it kept shipping (the fork takes over)
//  - it's archived or marked abandoned while another project for the same game is active

const byKey = new Map(), byHost = new Map(), byIdOut = new Map();
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; } };
for (const p of out) {
  byIdOut.set(p.id, p);
  const k = repoKey(p.url); if (k) byKey.set(k, p.id);
  const h = hostOf(p.homepage); if (h && !/github\.io$|itch\.io$|discord|youtube|reddit|twitter|x\.com/.test(h)) byHost.set(h, byHost.has(h) ? null : p.id);
}
const findProject = (u) => byKey.get(repoKey(u)) ?? byHost.get(hostOf(u)) ?? null;
const active = (p) => ageDays(p.released) < 180 || ageDays(p.lastCommit) < 120;
const supersede = (p, by, why) => { if (!p.superseded && by !== p.id) p.superseded = { by, why }; };
for (const p of out) {
  if (p._moved) {
    // Either the notice says where it went, or it links a project for the same game; a link to the author's
    // other work isn't a successor.
    const said = p._moved.to && findProject(p._moved.to);
    const by = (said && said !== p.id ? said : p._moved.links.map(findProject).find((id) => id && id !== p.id && (p.alts ?? []).includes(id))) ?? null;
    supersede(p, by, 'moved');
    if (p.superseded.why === 'moved') { if (!by && p._moved.to) p.superseded.to = p._moved.to; if (p._moved.quote) p.notice = p._moved.quote; }
  }
}
for (const p of out) {
  const parentId = p._forkOf ? byKey.get(p._forkOf) : null;
  const parent = parentId && byIdOut.get(parentId);
  if (!parent || parent.id === p.id) continue;
  // Only forks of the same game: plenty of repos are forked from another port as a template.
  if (!(parent.alts ?? []).includes(p.id) && !(p.alts ?? []).includes(parent.id)) continue;
  const forkNewer = (p.released ?? '') > (parent.released ?? '');
  const fs = p.stars ?? 0, ps = parent.stars ?? 0;
  if (forkNewer && !active(parent) && ageDays(p.released) < 180 && fs >= Math.max(10, ps * 0.05)) supersede(parent, p.id, 'fork-took-over');
  else if (!forkNewer && fs < 50 && fs < ps * 0.1) supersede(p, parent.id, 'fork');
}
for (const p of out) {
  if (p.superseded || !(p.archived || p.abandoned)) continue;
  const best = (p.alts ?? []).map((id) => byIdOut.get(id)).filter((a) => a && !a.superseded && active(a) && a.console === p.console)
    .sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0))[0];
  if (best) supersede(p, best.id, p.archived ? 'archived' : 'abandoned');
}
// Follow chains (A -> B -> C) and credit each successor with the stars of what it replaced.
for (const p of out) {
  if (!p.superseded?.by) continue;
  let to = p.superseded.by, hops = 0;
  while (byIdOut.get(to)?.superseded?.by && hops++ < 5) to = byIdOut.get(to).superseded.by;
  p.superseded.by = to;
  const succ = byIdOut.get(to);
  if (succ) { succ.carries = [...(succ.carries ?? []), p.id]; succ.rankStars = (succ.rankStars ?? succ.stars ?? 0) + (p.stars ?? 0); }
}
// Stopped by hand-set word (extras/overrides "ended") while its repo is still up.
for (const p of out) if (p.ended?.stopped && p.repoState === 'ok' && !p.superseded) supersede(p, null, 'moved');
for (const p of out) { p.rankStars ??= p.stars ?? 0; delete p._moved; delete p._forkOf; }
console.log(`superseded: ${out.filter((p) => p.superseded).length} (${['moved', 'fork', 'fork-took-over', 'archived', 'abandoned'].map((w) => `${w} ${out.filter((p) => p.superseded?.why === w).length}`).join(', ')})`);

out.sort((a, b) => (b.released ?? '').localeCompare(a.released ?? '') || a.game.localeCompare(b.game));
const generated = new Date().toISOString();
// ---------- projects that are gone ----------
// What we knew before the repo disappeared, and since when: data/last-known.json. The entry goes when the repo is back.
{
  const FILE = 'data/last-known.json', was = existsSync(FILE) ? readJson(FILE) : {}, now = {};
  const before = existsSync('data/projects.json') ? readJson('data/projects.json') : { projects: [] };
  const prev = new Map(before.projects.map((p) => [p.id, p]));
  const KEEP = ['version', 'released', 'stars', 'lastCommit', 'firstRelease', 'created', 'language', 'license', 'releases', 'downloads'];
  for (const p of out) {
    if (!['missing', 'blocked'].includes(p.repoState)) { if (p.repoState === 'unknown' && was[p.id]) now[p.id] = was[p.id]; delete p._down; continue; }
    const b = prev.get(p.id);
    const k = was[p.id] ?? (b?.repoState === 'ok' ? { ...Object.fromEntries(KEEP.filter((f) => b[f]).map((f) => [f, b[f]])), seen: before.generated, since: generated } : null);
    if (k) now[p.id] = k;
    const { since, seen, ...last } = { ...k, ...p.ended?.last };
    const { last: _, ...said } = p.ended ?? {};
    p.ended = { ...(p._down && { down: p._down }), ...said, ...(since && { since: since.slice(0, 10) }) };
    if (Object.keys(last).length) p.last = last;
    if (last.version) p.lastVersion = last.version;
    delete p._down;
  }
  for (const p of out) if (p.repoState === 'ok' && p.ended) p.ended = { ...p.ended, last: undefined };
  writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.entries(now).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n');
  console.log(`gone: ${out.filter((p) => ['missing', 'blocked'].includes(p.repoState)).length}, ${out.filter((p) => p.last).length} with last known details`);
}
// Remember when a project moved up to Working, for the "Just became playable" row.
{
  const before = existsSync('data/projects.json') ? new Map(readJson('data/projects.json').projects.map((p) => [p.id, p])) : new Map();
  for (const p of out) {
    const was = before.get(p.id);
    if (p.stage !== 'Working' || p.stageGuess || !was || was.stageGuess) continue; // a changed estimate isn't news
    if (was.stage === 'Beta' || was.stage === 'Early') p.playableSince = generated;
    else if (was.playableSince) p.playableSince = was.playableSince;
  }
  console.log(`became playable since the last build: ${out.filter((p) => p.playableSince === generated).length}`);
}
for (const p of out) { if (!p.note && p.note2) p.note = p.note2; delete p.note2; }

// ---------- output ----------
//  data/index.json     slim list for the shelf, board and filters (what the page loads up front)
//  data/detail/N.json  everything else per project, in 32 shards by id hash, incl. release notes
//  data/projects.json  the full combined record, for anyone who wants all of it in one file
const SHARDS = 32;
const shardOf = (id) => { let h = 5381; for (const ch of id) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h % SHARDS; };
const empty = (v) => v == null || v === false || v === '' || (Array.isArray(v) && !v.length) || (v?.constructor === Object && !Object.keys(v).length);
// No links to the hosts that mostly carry copies of taken-down projects, wherever a README or release note has one.
{
  const AWAY = String.raw`https?:\/\/[^\s)<>"'\]]*?(?:gtahub\.st|larpcity\.xyz)[^\s)<>"'\]]*`;
  const named = new RegExp(String.raw`\[([^\]]*)\]\(${AWAY}\)`, 'gi'), bare = new RegExp(AWAY, 'gi');
  const away = (u) => new RegExp(AWAY, 'i').test(u ?? '');
  for (const p of out) {
    if (p._notes) p._notes = p._notes.replace(named, '$1').replace(bare, '(link removed)');
    for (const k of ['homepage', 'docs', 'video']) if (away(p[k])) p[k] = null;
    for (const k of ['mods', 'community']) if (p[k]?.some((l) => away(l.url))) p[k] = p[k].filter((l) => !away(l.url));
  }
}
const ranked = rankGames(out);
const detail = Array.from({ length: SHARDS }, () => ({}));
for (const p of out) {
  const o = {};
  for (const [k, v] of Object.entries(p)) if (!SLIM.includes(k) && !k.startsWith('_') && !empty(v)) o[k] = v;
  if (p.note && p.note.length > 160) o.note = p.note;
  if (p.mods?.length > 1) o.mods = p.mods;
  if (p.stageGuess) o.stageGuess = p.stageGuess;
  const t = p._notes?.trim();
  if (t) o.relnotes = t.length > 3000 ? t.slice(0, 3000) + '…' : t;
  detail[shardOf(p.id)][p.id] = o;
  delete p._notes;
}
const withStamp = (obj) => `{"generated":${JSON.stringify(generated)},\n${JSON.stringify(obj).slice(1)}\n`;
writeIndex(out, generated, ranked);
mkdirSync('data/detail', { recursive: true });
detail.forEach((sh, i) => writeFileSync(`data/detail/${i}.json`, JSON.stringify(sh) + '\n'));
writeFileSync('data/projects.json', withStamp({ count: out.length, projects: out }));

const n = (f) => out.filter(f).length;
console.log(`${n((p) => p.mods.length)} projects with mod pages, ${n((p) => p.games)} multi-game projects, ${n((p) => !p.os.length && !p.noBuild)} with unknown OS, ${n((p) => p.noBuild)} with nothing to run yet`);
console.log(`${out.length} projects: ${n((p) => p.version)} with a version, ${n((p) => p.versionFrom === 'tag')} from tags only, ${n((p) => p.repoState === 'blocked')} blocked, ${n((p) => p.repoState === 'missing')} missing, ${n((p) => p.homepage)} with a homepage`);

writePages(ranked);
stamp();
