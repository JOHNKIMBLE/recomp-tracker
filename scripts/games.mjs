// Groups projects by game, picks the best project for each one and says why, and writes a page per
// game (game/<slug>/index.html), an A-Z of all of them, and sitemap.xml.
// Runs at the end of build.mjs; `node scripts/games.mjs` redoes just this step from data/projects.json.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';

export const SITE = 'https://johnkimble.github.io/recomp-tracker/';
const DEAD = new Set(['Offline', 'Taken down']);
const DAY = 86400000;
const OSES = ['Windows', 'Linux', 'macOS', 'Android', 'iOS', 'Console'];
const NO_COPY = new Set(['PC', 'Multi', 'Other', 'Mobile']);
const FAMILY = { conkerlivereloaded: 'conkersbadfurday', conkerlive: 'conkersbadfurday',
  '2ship2harkinian': 'legendofzeldamajorasmask', shipofharkinian: 'legendofzeldaocarinaoftime' };

const plain = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const baseTitle = (t) => {
  let s = String(t ?? '').trim(), was;
  do { was = s; s = s.replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/, '').trim(); } while (s !== was && s);
  return s || was || String(t ?? '');
};
// Remakes and reboots that share the original's exact title: the year in brackets keeps them apart.
const REBOOTS = { sonicthehedgehog: 2006, needforspeedmostwanted: 2012, prey: 2017, medievil: 2019, ratchetclank: 2016, legendofzeldalinksawakening: 2019,
  fifastreet: 2012, ssx: 2012, godofwar: 2018, tombraider: 2013, doom: 2016, splatterhouse: 2010, supermariorpg: 2023, residentevil2: 2019, residentevil3: 2020, residentevil4: 2023 };
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9 };
const yearTag = (t, k) => { const y = REBOOTS[k]; return y && new RegExp(`\\([^()]*\\b${y}\\b`).test(String(t)) ? y : null; };
export const gameKey = (t) => {
  const k = plain(baseTitle(t)
    .replace(/\s*[:\-–]\s*(recomp(iled)?|pc port|decomp(ilation)?|native port)\b.*$/i, '')
    .replace(/,\s*(nintendo\s+)?switch\s*2.*$/i, ''))
    .toLowerCase().replace(/[’'`]/g, '')
    .replace(/\b(recompiled|recompilation|recomp|pc port|port|decomp|decompilation|the|(nintendo )?switch 2 edition|definitive edition|special edition|anniversary edition|remake|remastered|remaster|deluxe|hd|3d|dx)\b/g, ' ')
    .replace(/\b(live|&|and) reloaded\b/g, 'live')
    .replace(/\b(ii|iii|iv|vi|vii|viii|ix)\b/g, (m) => ROMAN[m])
    .replace(/[^a-z0-9]+/g, '');
  return (FAMILY[k] ?? k) + (yearTag(t, k) ?? '');
};
// "Ocarina of Time / Majora's Mask" belongs to both games.
export const splitCombo = (t) => {
  const parts = String(t).replace(/\s*\(.*$/, '').split(/\s+\/\s+|\s+\+\s+/);
  if (parts.length < 2) return [t];
  const prefix = parts[0].includes(':') ? parts[0].slice(0, parts[0].indexOf(':') + 1) + ' ' : '';
  return [parts[0], ...parts.slice(1).map((x) => (x.includes(':') ? x : prefix + x))];
};
export function sourceOf(p) {
  return p.console === 'Switch' && /switch\s*2|\bns2\b|\bnx2/i.test(`${p.game} ${p.project} ${p.note}`) ? 'Switch 2' : p.console;
}

// ---------- the pick ----------
// How far along it is counts most, then how many people use it, then whether it's still moving.
const STAGE_PTS = { Working: 40, Beta: 22, Early: 8, Unconfirmed: 5, 'Source only': 0 };
export function score(p, now = Date.now()) {
  if (DEAD.has(p.stage) || p.superseded) return -100;
  const age = (d) => (d ? (now - Date.parse(d)) / DAY : Infinity);
  let s = (STAGE_PTS[p.stage] ?? 0) - (p.stageGuess ? 7 : 0);
  s += Math.log10((p.rankStars ?? p.stars ?? 0) + 1) * 10 + Math.log10((p.downloads ?? (p.version && !/github\.com/.test(p.url ?? '') ? 1000 : 0)) + 1) * 4; // other hosts don't count downloads, so assume a middling number
  s += age(p.released) < 90 ? 10 : age(p.released) < 365 ? 6 : age(p.lastCommit) < 90 ? 3 : 0;
  if (!p.version) s -= 15;
  if (p.games?.length) s -= 8;                       // covers many games, so it's less likely the best at this one
  if (p.method === 'Compatibility layer') s -= 6;
  if (p.archived) s -= 6;
  return Math.round(s * 10) / 10;
}
// Rounded, so a star here and there doesn't rewrite thousands of pages on every refresh.
const roughly = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n >= 100 ? `${Math.floor(n / 50) * 50}+` : n >= 10 ? `${Math.floor(n / 10) * 10}+` : null);
const day = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export function whyPick(p, rivals) {
  const bits = [];
  bits.push({ Working: p.stageGuess ? 'looks playable' : 'rated playable', Beta: 'in beta', Early: 'early, but the furthest along', Unconfirmed: 'has a build, status not confirmed', 'Source only': 'source code only so far' }[p.stage]);
  const st = p.rankStars ?? p.stars ?? 0;
  if (rivals.length && st >= 10 && rivals.every((r) => (r.rankStars ?? r.stars ?? 0) <= st)) bits.push(`the most stars of the group (${roughly(st)})`);
  else if (roughly(st)) bits.push(`${roughly(st)} stars`);
  if (roughly(p.downloads ?? 0) && p.downloads >= 100) bits.push(`${roughly(p.downloads)} downloads of the latest release`);
  if (p.released) bits.push(`last release ${day(p.released)}`);
  const t = bits.join(', ');
  return t[0].toUpperCase() + t.slice(1) + '.';
}

// ---------- grouping ----------
export function groupGames(out) {
  const ports = out.filter((p) => p.kind === 'port');
  const keysOf = (p) => [...new Set((p.games?.length ? p.games : splitCombo(p.game)).map(gameKey).filter((k) => k.length > 1))];
  const games = new Map();
  for (const p of ports) for (const k of keysOf(p)) { if (!games.has(k)) games.set(k, new Set()); games.get(k).add(p); }
  const res = [];
  const slugs = new Set();
  for (const [key, set] of games) {
    const list = [...set];
    const own = list.filter((p) => !p.games?.length);
    if (!own.length) continue;                       // only inside a many-games project
    const names = new Map();
    for (const p of own) for (const t of splitCombo(p.game)) {
      if (gameKey(t) !== key) continue;
      const y = yearTag(t, key.slice(0, -4));
      const b = baseTitle(t).replace(/,\s*(nintendo\s+)?switch\s*2.*$/i, '') + (y ? ` (${y})` : '');
      names.set(b, (names.get(b) ?? 0) + 1 + (['seed', 'recompendium', 'adg'].includes(p.source) ? 0.5 : 0) + (p.rankStars ?? 0) / 1e6);
    }
    const title = [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? own[0].game;
    let slug = plain(title).toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '') || `game-${key}`.slice(0, 40);
    while (slugs.has(slug)) slug += '-2';
    slugs.add(slug);
    res.push({ key, slug, title, list });
  }
  return { games: res, keysOf };
}

export function rankGames(out) {
  const now = Date.now();
  const onWindows = (l) => l.find((p) => p.os?.includes('Windows')) ?? l[0] ?? null;
  for (const p of out) { delete p.g; delete p.best; delete p.bestWhy; p.score = p.kind === 'port' ? score(p, now) : undefined; }
  const r = groupGames(out);
  for (const g of r.games) {
    g.list.sort((a, b) => b.score - a.score || (b.rankStars ?? 0) - (a.rankStars ?? 0) || a.id.localeCompare(b.id));
    const live = g.list.filter((p) => p.score > -100);
    g.live = live;
    // Prefer something that ships a build; most visitors are on Windows, so a Windows build leads.
    const ready = live.filter((p) => p.version);
    g.best = onWindows(ready) ?? live[0] ?? null;
    g.byOs = OSES.map((os) => [os, ready.find((p) => p.os?.includes(os))]).filter(([, p]) => p);
    g.byCopy = [...new Set(live.filter((p) => !p.games?.length).map(sourceOf))].map((c) => [c, onWindows(ready.filter((p) => sourceOf(p) === c && !p.games?.length))]).filter(([, p]) => p);
  }
  // Each project belongs to one game page: the first game in its title.
  const byKey = new Map(r.games.map((g) => [g.key, g]));
  for (const p of out) {
    if (p.kind !== 'port' || p.games?.length) continue;
    const g = byKey.get(r.keysOf(p)[0]);
    if (g) p.g = g.slug;
  }
  for (const g of r.games) if (g.best && g.live.length > 1) { g.why = whyPick(g.best, g.live.filter((p) => p !== g.best)); if (g.best.g === g.slug) { g.best.best = true; g.best.bestWhy = g.why; } } else if (g.best) g.why = whyPick(g.best, []);
  return r;
}

// ---------- pages ----------
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safe = (u) => (/^https?:\/\//.test(u ?? '') ? u : null);
const clip = (t, n) => (t && t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + '…' : t ?? '');
const slugCls = (t) => t.replace(/\s+/g, '-');
const status = (p) => `<span class="gp-st st-${slugCls(p.stage)}"${p.stageGuess ? ` title="Estimated: ${esc(p.stageGuess)}"` : ''}><i class="led"></i>${p.stageGuess ? '~' : ''}${esc(p.stage)}</span>`;
// "Dec 22, 2026, copyright notice from Take-Two Interactive" under the status of a project that's gone
const gone = (p) => {
  const e = p.ended;
  if (!e) return '';
  if (e.down) return `<small>${e.down.on ? day(e.down.on) : ''}, ${safe(e.down.url) ? `<a href="${esc(e.down.url)}" rel="noopener">copyright notice</a>` : 'copyright notice'}${e.down.by ? ` from ${esc(e.down.by)}` : ''}</small>`;
  return e.stopped ? `<small>Ended ${day(e.stopped)}</small>` : e.since ? `<small>Since about ${day(e.since)}</small>` : '';
};
const copyName = (p) => { const c = sourceOf(p); return NO_COPY.has(c) ? (c === 'PC' ? 'PC version' : 'See project') : `${c} version`; };
const ICON = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect x='3' y='5' width='26' height='22' rx='3' fill='%23ffb000'/><rect x='7' y='9' width='18' height='6' fill='%23141210'/><rect x='7' y='17' width='18' height='6' fill='%23141210'/></svg>";

function shell({ title, desc, path, image, up, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="RecompShelf">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${ICON}">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}assets/style.css">
</head>
<body class="gp">
<header class="bar"><div class="wrap bar-in">
<a class="brand" href="${up}" aria-label="RecompShelf home"><span class="brand-mark" aria-hidden="true"></span><b>Recomp<span>Shelf</span></b></a>
<nav class="gp-nav"><a href="${up}">All projects</a><a href="${up}game/">Games A–Z</a></nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer class="wrap foot"><p>You need your own legally obtained copy of each game; nothing here hosts game data. Data refreshes every few hours. <a href="${up}">RecompShelf</a> by <a href="https://connoregan.com">connoregan.com</a>.</p></footer>
</body>
</html>
`;
}

function gamePage(g) {
  const up = '../../', path = `game/${g.slug}/`;
  const b = g.best, n = g.live.length;
  const cover = safe(b?.cover) ?? g.list.map((p) => safe(p.cover)).find(Boolean) ?? null;
  const fit = g.list.find((p) => p.cover === cover)?.coverFit;
  const playable = g.live.filter((p) => p.stage === 'Working' && p.version).length;
  const proj = (p) => `${up}#p=${encodeURIComponent(p.id)}`;
  const desc = b
    ? `${n === 1 ? 'One way' : `${n} ways`} to play ${g.title} without an emulator. ${n > 1 ? 'Best pick' : 'Project'}: ${b.project}${b.version ? ` ${b.version}` : ''}, runs on ${(b.os ?? []).join(', ') || 'an unstated system'}.`
    : `Recompilation and port projects for ${g.title}.`;
  const osRows = g.byOs.filter(([o]) => o !== (b?.os?.includes('Windows') ? 'Windows' : b?.os?.[0])), copies = g.byCopy;
  const mini = (label, p) => `<li><span>${esc(label)}</span><a href="${esc(proj(p))}">${esc(p.project)}</a>${status(p)}</li>`;
  const row = (p) => `<tr class="${p.score <= -100 ? 'old' : ''}${p === b && n > 1 ? ' is-best' : ''}">
<th scope="row"><a href="${esc(proj(p))}">${esc(p.project)}</a>${p === b && n > 1 ? ' <em>Best pick</em>' : ''}<small>${esc(p.method)}${p.games?.length ? `, covers ${p.games.length} games` : ''}${p.superseded ? ', superseded' : ''}</small></th>
<td data-l="Status">${status(p)}${gone(p)}</td>
<td data-l="Runs on">${esc((p.os ?? []).join(', ') || (p.noBuild ? 'Source code only' : 'Not stated'))}</td>
<td data-l="You need">${esc(copyName(p))}</td>
<td data-l="Latest">${p.version ? `<span class="mono">${esc(clip(p.version, 28))}</span>` : p.lastVersion ? `Last was <span class="mono">${esc(clip(p.lastVersion, 28))}</span>` : DEAD.has(p.stage) ? '' : 'No release'}${p.released ? `<small>${day(p.released)}</small>` : ''}</td>
<td data-l="Stars">${roughly(p.last?.stars ?? p.rankStars ?? p.stars ?? 0) ?? (DEAD.has(p.stage) && !p.last?.stars ? '' : 'Under 10')}</td>
<td class="gp-get">${safe(p.releaseUrl) ? `<a class="btn" href="${esc(p.releaseUrl)}" rel="noopener">Download</a>` : safe(p.url) ? `<a href="${esc(p.url)}" rel="noopener">Source</a>` : ''}</td></tr>`;
  const body = `<nav class="crumb"><a href="${up}">RecompShelf</a> / <a href="${up}game/">Games</a></nav>
<section class="gp-top">
${cover ? `<div class="gp-art${fit && fit !== 'cover' ? ' fit' : ''}"><img src="${esc(cover)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>` : ''}
<div class="gp-head"><h1>${esc(g.title)}</h1>
<p class="gp-sub">${n ? `${n === 1 ? 'One project' : `${n} projects`}${playable ? `, ${n === 1 ? 'rated' : playable} playable without an emulator` : ', none rated playable yet'}.` : 'Every project for this game is offline or has been replaced.'}</p>
${b ? `<div class="gp-pick"><p class="gp-label">${n > 1 ? 'Best pick' : 'The project'}</p><h2><a href="${esc(proj(b))}">${esc(b.project)}</a></h2>
<p class="gp-why">${esc(g.why)}</p>
${b.facts?.length ? `<p class="facts">${b.facts.map((f) => `<span>${esc(f)}</span>`).join('')}</p>` : ''}
<p class="gp-need"><b>You need</b> ${esc(b.needs ?? (NO_COPY.has(sourceOf(b)) ? 'your own copy of the game, unless the project says otherwise.' : `your own copy of the ${sourceOf(b)} version.`))}</p>
<p class="gp-btns">${safe(b.releaseUrl) ? `<a class="btn" href="${esc(b.releaseUrl)}" rel="noopener">Download ${esc(clip(b.version, 20))}</a>` : ''}${safe(b.url) ? `<a class="btn ghost" href="${esc(b.url)}" rel="noopener">${/github\.com/.test(b.url) ? 'GitHub' : 'Source'}</a>` : ''}${safe(b.homepage) && b.homepage !== b.url ? `<a class="btn ghost" href="${esc(b.homepage)}" rel="noopener">Website</a>` : ''}<a class="btn ghost" href="${esc(proj(b))}">Full details</a></p></div>` : ''}
</div></section>
${n > 1 && (osRows.length || copies.length > 1) ? `<section class="gp-alt">
${copies.length > 1 ? `<div><h2>Which copy do you own?</h2><ul>${copies.map(([c, p]) => mini(NO_COPY.has(c) ? (c === 'PC' ? 'PC' : 'Any / other') : c, p)).join('')}</ul></div>` : ''}
${osRows.length ? `<div><h2>Not on ${b.os?.includes('Windows') ? 'Windows' : esc(b.os?.[0] ?? 'this system')}?</h2><ul>${osRows.map(([o, p]) => mini(o === 'Console' ? 'A console' : o, p)).join('')}</ul></div>` : ''}
</section>` : ''}
<section><h2 class="gp-h">${g.list.length > 1 ? `All ${g.list.length} projects compared` : 'At a glance'}</h2>
<div class="gp-wrap"><table class="gp-table"><thead><tr><th scope="col">Project</th><th scope="col">Status</th><th scope="col">Runs on</th><th scope="col">You need</th><th scope="col">Latest</th><th scope="col">Stars</th><th scope="col"><span class="sr">Get it</span></th></tr></thead>
<tbody>${g.list.map(row).join('\n')}</tbody></table></div>
<p class="gp-foot">Ranked by how playable each one is, then stars, downloads of the latest release and how recently it was updated. A ~ marks a status we estimated. <a href="https://github.com/JOHNKIMBLE/recomp-tracker/issues/new?title=${encodeURIComponent(`Mistake on the ${g.title} page`)}&amp;body=${encodeURIComponent(`Page: ${SITE}${path}\n\nWhat's wrong:\n`)}" rel="noopener">Report a mistake</a></p></section>`;
  return shell({ title: `${g.title}: native ports and recompilations compared`, desc, path, image: cover ?? `${SITE}assets/share.png`, up, body });
}

function indexPage(games) {
  const by = new Map();
  for (const g of [...games].sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }))) {
    const c = plain(g.title)[0]?.toUpperCase() ?? '#', k = /[A-Z]/.test(c) ? c : '#';
    by.set(k, [...(by.get(k) ?? []), g]);
  }
  const letters = [...by.keys()].sort();
  const body = `<nav class="crumb"><a href="../">RecompShelf</a> / Games</nav>
<h1 class="gp-az-h1">Games A–Z</h1><p class="gp-sub">${games.length.toLocaleString('en')} games with at least one native port, recompilation or decompilation.</p>
<nav class="gp-letters">${letters.map((l) => `<a href="#${l === '#' ? 'num' : l}">${l}</a>`).join('')}</nav>
${letters.map((l) => `<section id="${l === '#' ? 'num' : l}"><h2 class="gp-h">${l}</h2><ul class="gp-az">${by.get(l).map((g) => `<li><a href="${g.slug}/">${esc(g.title)}</a>${g.live.length > 1 ? ` <small>${g.live.length}</small>` : ''}</li>`).join('')}</ul></section>`).join('\n')}`;
  return shell({ title: 'Every game with a native port or recompilation, A to Z', desc: `${games.length} games that have been recompiled, decompiled or ported to run without an emulator, with the best project for each.`, path: 'game/', image: `${SITE}assets/share.png`, up: '../', body });
}

export function writePages(r) {
  mkdirSync('game', { recursive: true });
  const want = new Set(r.games.map((g) => g.slug));
  for (const d of readdirSync('game', { withFileTypes: true })) if (d.isDirectory() && !want.has(d.name)) rmSync(`game/${d.name}`, { recursive: true });
  let changed = 0;
  const put = (f, text) => { if (existsSync(f) && readFileSync(f, 'utf8').replace(/\r\n/g, '\n') === text) return; writeFileSync(f, text); changed++; };
  for (const g of r.games) { mkdirSync(`game/${g.slug}`, { recursive: true }); put(`game/${g.slug}/index.html`, gamePage(g)); }
  put('game/index.html', indexPage(r.games));
  const mod = (g) => g.list.map((p) => p.released ?? '').sort().at(-1)?.slice(0, 10);
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${SITE}</loc></url>\n<url><loc>${SITE}game/</loc></url>\n${r.games.map((g) => `<url><loc>${SITE}game/${g.slug}/</loc>${mod(g) ? `<lastmod>${mod(g)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  console.log(`${r.games.length} game pages (${changed} files changed)`);
}

if (process.argv[1]?.endsWith('games.mjs')) {
  const { writeIndex } = await import('./output.mjs');
  const { stamp } = await import('./stamp.mjs');
  const data = JSON.parse(readFileSync('data/projects.json', 'utf8'));
  const r = rankGames(data.projects);
  writeIndex(data.projects, data.generated, r);
  writePages(r);
  stamp();
}
