// Parsers for the Markdown "awesome" lists the build reads. Each returns catalog rows in the same
// shape as build.mjs uses (id, game, project, console, url, method, stage, kind, ...).
//
//   awesome-game-decompilations      CharlotteCross1998   games (kept only once a repo has a release)
//   awesome-reverse-engineer-anything maluramichael (CC BY 4.0)  apps, protocols, firmware, games, tools
//   awesome-gta6-reverse-engineering Ahmet-Dedeler        GTA VI tooling (kept only at 25+ stars)
//   awesome-oss-alternatives         RunaCapital (MIT)    open-source alternatives to commercial software
//   Adobe-Alternatives               KenneyNL             replacements per Adobe app
//   awesome-open-source-alternatives diegoleme (MIT)      replacements per product
//   ViceLauncher board, PortWatch VI                      GTA VI port boards (JSON)
//   awesome-game-remakes             radek-sprta          remakes and recomps (active, with a release, 25+ stars)
//   osgameclones                     opengaming           rebuilt game engines (same bar; entries of type "remake")

export const LISTS = {
  agd: 'CharlotteCross1998/awesome-game-decompilations',
  rea: 'maluramichael/awesome-reverse-engineer-anything',
  gta6: 'Ahmet-Dedeler/awesome-gta6-reverse-engineering',
  runa: 'RunaCapital/awesome-oss-alternatives',
  adobe: 'KenneyNL/Adobe-Alternatives',
  diego: 'diegoleme/awesome-open-source-alternatives',
  remakes: 'radek-sprta/awesome-game-remakes',
};

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const idFor = (prefix, url, name) => {
  const m = String(url).match(/github\.com\/([^/]+)\/([^/#?]+)/i);
  return `${prefix}-${m ? slug(`${m[1]}-${m[2]}`) : slug(name)}`;
};
const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;
const clean = (t) => String(t ?? '').replace(/[⚠️✨⭐️🌟🔥🚧💵🔒️]/gu, '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();

// Broad buckets for the Software tab, from what a project replaces or the list's own category.
const SOFT_CATS = [
  ['Security & privacy', /password|1password|lastpass|bitwarden|vpn|tailscale|wireguard|zerotier|okta|auth0|\bauth|\bsso\b|2fa|\botp\b|encrypt|privacy|security|firewall|antivirus|secrets/i],
  ['Design & photo', /photoshop|illustrator|lightroom|indesign|figma|sketch|canva|affinity|xd\b|bridge|substance|dimension|fresco|photo|image|vector|design|drawing|paint|pixel/i],
  ['Video & animation', /premiere|after effects|final cut|davinci|vegas|animate|motion|video|film|stream|obs|youtube|twitch|character animator/i],
  ['Audio & music', /audition|ableton|fl studio|logic pro|pro tools|spotify|audio|music|podcast|voice|sound/i],
  ['Office & docs', /\bword\b|excel|powerpoint|office|notion|evernote|onenote|docs|sheets|pdf|acrobat|document|wiki|note|confluence|airtable|calendar|scheduling|calendly|forms|typeform/i],
  ['Communication', /slack|discord|teams|zoom|whatsapp|imessage|telegram|messag|chat|email|mail|intercom|support|helpdesk|zendesk/i],
  ['AI & coding', /chatgpt|claude|copilot|cursor|openai|llm|\bai\b|ide\b|visual studio|code|github|gitlab|ci\/cd|devops|postman|api\b|vercel|heroku|firebase|supabase|backend|database|search|algolia|elastic/i],
  ['Hardware & firmware', /tv\b|firmware|router|device|console|controller|printer|camera|car\b|phone|watch|bios|iot|smart/i],
  ['Protocols & formats', /protocol|format|find my|airdrop|airplay|api|file/i],
  ['Compatibility layers', /compat|windows apps|mac apps|wine|layer|runtime/i],
  ['Business & analytics', /analytics|crm|erp|salesforce|hubspot|marketing|commerce|shopify|payment|stripe|accounting|hr\b|feature flag|monitoring|observab|datadog/i],
];
const softCat = (...hints) => {
  const t = hints.filter(Boolean).join(' ');
  return SOFT_CATS.find(([, re]) => re.test(t))?.[0] ?? 'Other software';
};

// ---------- awesome-game-decompilations ----------
const AGD_CONSOLE = {
  'nes / famicom': 'NES', 'sega master system': 'Master System/Game Gear', gameboy: 'Game Boy', 'snes / super famicom': 'SNES',
  'gameboy colour': 'Game Boy', 'nintendo 64': 'N64', 'gameboy advance': 'GBA', 'nintendo gamecube': 'GameCube', 'nintendo ds': 'DS',
  'nintendo wii': 'Wii', 'nintendo 3ds': '3DS', 'nintendo wii u': 'Wii U', 'nintendo switch': 'Switch', xbox: 'Xbox', playstation: 'PS1',
  'playstation 2': 'PS2', 'playstation portable': 'PSP', 'xbox 360': 'Xbox 360', 'xbox one': 'Xbox One', 'pc / computer': 'PC', mobile: 'Mobile',
};
export function parseAgd(md) {
  const rows = [];
  let consoleName = null;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { consoleName = AGD_CONSOLE[h[1].toLowerCase()] ?? (h[1].toLowerCase() === 'uncategorised' ? 'Other' : null); continue; }
    if (!consoleName) continue;
    const m = line.match(/^\s*[-*]\s+(.*)$/);
    const l = m && m[1].match(linkRe);
    if (!l) continue;
    const title = clean(l[1]);
    const method = /reimplement|remake|engine/i.test(title) ? 'Engine reimplementation' : /recomp/i.test(title) ? 'Static recompilation' : /\bport\b/i.test(title) ? 'Source port' : /disassembl/i.test(title) ? 'Disassembly' : 'Decompilation';
    rows.push({
      id: idFor('agd', l[2], title), game: title.replace(/\s*\((browser )?(reimplementation|remake|port|decomp(ilation)?|disassembly)\)\s*$/i, ''),
      project: l[2].match(/github\.com\/[^/]+\/([^/#?]+)/i)?.[1] ?? title, console: consoleName, url: l[2],
      method, stage: 'Unconfirmed', platforms: [], note: '', ai: line.includes('⚠'), kind: 'port', requireRelease: true,
    });
  }
  return rows;
}

// ---------- awesome-reverse-engineer-anything ----------
// Tables: | [Project](url) | Rebuilds | What it is | Stars | Last commit | Health |
const REA_SECTION = (h2, h3) => {
  const a = h2.toLowerCase(), b = (h3 ?? '').toLowerCase();
  if (a === 'apps') return b.includes('compat') ? ['software', 'Compatibility layer'] : ['software', 'Clean-room rebuild'];
  if (a.startsWith('protocols')) return ['software', 'Protocol / format'];
  if (a.startsWith('hardware')) return ['software', 'Firmware / hardware'];
  if (a === 'games') return ['port', b.includes('static') ? 'Static recompilation' : b.includes('source') ? 'Source port' : 'Decompilation'];
  if (a === 'emulators') return ['emulator', 'Emulator'];
  if (a === 'tools') return ['tool', h3 ? clean(h3) : 'Tool / framework'];
  return null;
};
export function parseRea(md, consoleOf) {
  const rows = [];
  let h2 = null, h3 = null;
  for (const line of md.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^##\s+(.+)$/))) { h2 = clean(m[1]); h3 = null; continue; }
    if ((m = line.match(/^###\s+(.+)$/))) { h3 = clean(m[1]); continue; }
    const sec = h2 && REA_SECTION(h2, h3);
    if (!sec || !line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    const l = cells[0]?.match(linkRe);
    if (!l || cells.length < 3) continue;
    const [kind, method] = sec;
    const name = clean(l[1]), rebuilds = clean(cells[1]), what = clean(cells[2]);
    const base = { id: idFor('rea', l[2], name), project: name, url: l[2], method, stage: 'Unconfirmed', platforms: [], note: what, kind };
    if (kind === 'software') rows.push({ ...base, game: name, console: method === 'Compatibility layer' ? 'Compatibility layers' : method === 'Protocol / format' ? 'Protocols & formats' : method === 'Firmware / hardware' ? 'Hardware & firmware' : softCat(rebuilds, what), replaces: rebuilds ? rebuilds.split(/,\s*/) : [] });
    else if (kind === 'port') rows.push({ ...base, game: rebuilds || name, console: 'Other' });
    else if (kind === 'emulator') rows.push({ ...base, game: name, console: consoleOf(rebuilds) !== 'Other' ? consoleOf(rebuilds) : 'Multi' });
    else rows.push({ ...base, game: name, console: 'Multi' });
  }
  return rows;
}

// ---------- awesome-gta6-reverse-engineering ----------
export function parseGta6(md) {
  const rows = [];
  let major = null, section = null; // a "###" group belongs to the "##" above it: forks sit under the translation layers
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^(##+)\s+(.+)$/);
    if (h) { section = clean(h[2]); if (h[1].length === 2) major = section; continue; }
    if (!section || !line.startsWith('|')) continue;
    const l = line.match(/\*\*\[([^\]]+)\]\((https:\/\/github\.com\/[^)\s]+)\)\*\*/);
    if (!l) continue;
    const cells = line.split('|').slice(1, -1).map((c) => clean(c.replace(/<[^>]+>/g, '')));
    const desc = cells.slice(1).find((c) => c.length > 20 && !/^\d/.test(c)) ?? '';
    const mac = /^macos/i.test(major), isPort = mac || /translation|recompil|port/i.test(major ?? section);
    rows.push({
      id: idFor('gta6', l[2], l[1]), game: isPort ? 'Grand Theft Auto VI' : clean(l[1]), project: clean(l[1]), url: l[2],
      console: isPort ? 'Xbox Series' : 'Multi', method: isPort ? 'Compatibility layer' : section.replace(/\s*&.*$/, ''),
      stage: 'Unconfirmed', platforms: mac ? ['macOS'] : [], note: desc, kind: isPort ? 'port' : 'tool', minStars: 25, requireSource: isPort,
    });
  }
  return rows;
}

// ---------- GTA VI port boards ----------
// Two hand-kept boards that move faster than the list above. GitHub repos only (their other hosts are
// mostly where taken-down copies went), and like every GTA VI entry: 25+ stars and real source code.
const onGithub = (repo) => { const r = String(repo ?? '').replace(/^https:\/\/github\.com\//i, ''); return /^[A-Za-z0-9-]+\/[\w.-]+$/.test(r) ? `https://github.com/${r.replace(/\.git$/, '')}` : null; };
const gtaRow = (prefix, url, name, more) => ({
  id: idFor(prefix, url, name), game: 'Grand Theft Auto VI', project: clean(name), url, console: 'Xbox Series',
  method: 'Compatibility layer', stage: 'Unconfirmed', platforms: [], note: '', kind: 'port', minStars: 25, requireSource: true, ...more,
});
// ViceLauncher's board/ports.json: the ports its launcher can install.
export function parseViceBoard(list) {
  return (Array.isArray(list) ? list : []).filter((e) => e?.verified && e.name && onGithub(e.repo))
    .map((e) => gtaRow('vice', onGithub(e.repo), e.name, { platforms: ['Windows'] }));
}
// PortWatch VI's tracker.json "efforts". General Xbox Series runtimes aren't GTA VI ports, so they're filed apart.
export function parsePortwatch(data) {
  return (data?.efforts ?? []).filter((e) => e?.name && onGithub(e.repo)).map((e) => {
    const gta = /^GTA VI/i.test(e.target ?? '');
    return gtaRow('portwatch', onGithub(e.repo), e.name, {
      note: clean(e.summary).slice(0, 300),
      ...(!gta && { game: clean(e.name), kind: /emulator/i.test(e.approach ?? '') ? 'emulator' : 'tool' }),
    });
  });
}

// ---------- RunaCapital awesome-oss-alternatives ----------
// Category|[Company](url)|Description|<a href=GITHUB>...|[Alternative to](url), ...
export function parseRuna(md) {
  const rows = [];
  for (const line of md.split(/\r?\n/)) {
    const cells = line.split('|');
    if (cells.length < 5 || /^:?-+/.test(cells[0]) || cells[0] === 'Category') continue;
    const co = cells[1].match(linkRe);
    if (!co) continue;
    const gh = cells[3].match(/https:\/\/github\.com\/[^\s>"]+/)?.[0]?.replace(/[)"'>]+$/, '');
    const alts = [...cells.slice(4).join('|').matchAll(/\[([^\]]+)\]/g)].map((x) => clean(x[1]));
    const name = clean(co[1]);
    rows.push({
      id: idFor('runa', gh ?? co[2], name), game: name, project: name, url: gh ?? co[2], homepage: co[2] !== gh ? co[2] : undefined,
      console: softCat(cells[0], alts.join(' '), cells[2]), method: 'Open-source alternative', stage: 'Unconfirmed', platforms: [],
      note: clean(cells[2]), kind: 'software', replaces: alts,
    });
  }
  return rows;
}

// ---------- KenneyNL Adobe-Alternatives ----------
//  ## Photoshop / ### Photography / - ✨ (💵, 🔒) [Name](url) *(Windows, macOS)*
export function parseAdobe(md) {
  const rows = [];
  let app = null;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^##\s+(.+)$/);
    if (h) { app = /contents|license|contribut|legend|about/i.test(h[1]) ? null : clean(h[1]); continue; }
    if (!app) continue;
    const m = line.match(/^\s*[-*]\s+(.*)$/);
    const l = m && m[1].match(linkRe);
    if (!l || l[2].includes('#')) continue;
    const paid = m[1].includes('💵'), closed = m[1].includes('🔒');
    const plats = (m[1].match(/\*\(([^)]*)\)\*/)?.[1] ?? '').split(/,\s*/).filter(Boolean);
    const name = clean(l[1]);
    rows.push({
      id: idFor('adobe', l[2], name), game: name, project: name, url: l[2], console: softCat(`Adobe ${app}`),
      method: closed ? 'Proprietary alternative' : paid ? 'Paid alternative' : 'Free alternative', stage: 'Unconfirmed',
      platforms: plats.map((p) => p.replace(/\s*\(.*$/, '')), note: '', kind: 'software', replaces: [`Adobe ${app}`],
    });
  }
  return rows;
}

// ---------- diegoleme awesome-open-source-alternatives ----------
//  ## Category / ### [Product](url) / [Product 2](url) / - [Name](url) - note
export function parseDiego(md) {
  const rows = [];
  let cat = null, products = [];
  for (const line of md.split(/\r?\n/)) {
    let m;
    if ((m = line.match(/^##\s+(.+)$/))) { cat = /contents|contribut|license/i.test(m[1]) ? null : clean(m[1]); products = []; continue; }
    if ((m = line.match(/^###\s+(.+)$/))) { products = [...m[1].matchAll(/\[([^\]]+)\]/g)].map((x) => clean(x[1])); if (!products.length) products = [clean(m[1])]; continue; }
    if (!cat || !products.length) continue;
    const it = line.match(/^\s*[-*]\s+(.*)$/);
    const l = it && it[1].match(linkRe);
    if (!l) continue;
    const name = clean(l[1]);
    rows.push({
      id: idFor('oss', l[2], name), game: name, project: name, url: l[2], console: softCat(cat, products.join(' ')),
      method: 'Open-source alternative', stage: /early alpha|alpha|wip/i.test(it[1]) ? 'Early' : 'Unconfirmed', platforms: [],
      note: clean(it[1].replace(linkRe, '').replace(/^\s*[-–:]\s*/, '')), kind: 'software', replaces: products,
    });
  }
  return rows;
}

// ---------- rebuilt games: osgameclones and awesome-game-remakes ----------
// Both also hold long-dead and hobby-sized projects, so only active ones with a release and a following are kept.
const BAR = { stage: 'Unconfirmed', kind: 'port', requireRelease: true, minStars: 25, requireSource: true, maxIdle: 730 };
const unquote = (v) => String(v).trim().replace(/^(['"])(.*)\1$/, '$2');
// Listed as remakes, but they are server software, clients or modding tools rather than a rebuilt game.
const NOT_A_PORT = /github\.com\/(papermc\/paper|purpurmc\/purpur|cuberite\/cuberite|magmafoundation\/magma[\w-]*|cubicmc\/cubic-server|ericwa\/ericw-tools|qbism\/q2tools[\w-]*|phobos2077\/sfall|runelite\/runelite)$/i;
const DISASM = /disasm|disassembl/i;
const PLAY = { playable: 'Working', 'semi-playable': 'Beta', unplayable: 'Early' };
const OS_NAMES = { windows: 'Windows', linux: 'Linux', macos: 'macOS', android: 'Android', ios: 'iOS', browser: 'Web' };

export function parseClones(files) {
  const rows = [];
  for (const text of files) {
    for (const block of text.split(/^- /m).slice(1)) {
      const f = {};
      let key = null;
      for (const line of `  ${block}`.split(/\r?\n/)) {
        let m;
        if ((m = line.match(/^ {2}(\w+):\s*(.*)$/))) {
          key = m[1];
          const v = m[2].trim();
          f[key] = !v ? [] : v.startsWith('[') ? v.slice(1, -1).split(',').map(unquote).filter(Boolean) : unquote(v);
        } else if (key && (m = line.match(/^ {2}- (.+)$/)) && Array.isArray(f[key])) f[key].push(unquote(m[1]));
      }
      const all = (v) => [v].flat().filter(Boolean);
      const repo = all(f.repo).find((r) => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/i.test(r))?.replace(/\/$|\.git$/g, '');
      if (!repo || !f.name || !all(f.type).includes('remake') || NOT_A_PORT.test(repo)) continue;
      const originals = all(f.originals).map(String);
      rows.push({
        ...BAR,
        id: idFor('clones', repo, String(f.name)), game: clean(originals[0] ?? f.name), project: clean(f.name), url: repo,
        homepage: all(f.url).find((u) => /^https?:/.test(u) && !/github\.com\/[\w.-]+\/[\w.-]+\/?$/i.test(u)),
        ...(DISASM.test(f.name) ? { console: 'Other', method: 'Decompilation' } : { console: 'PC', method: 'Engine reimplementation' }), stage: PLAY[f.status] ?? 'Unconfirmed',
        platforms: [...new Set(all(f.platforms).map((p) => OS_NAMES[String(p).toLowerCase()]).filter(Boolean))],
        note: originals.length ? `Open-source remake of ${originals.slice(0, 4).join(', ')}${originals.length > 4 ? ' and more' : ''}.` : '',
      });
    }
  }
  return rows;
}

// "- [Name](repo) - Ico (PS2) recomp to desktop." or "- [Name](repo) - Reimplementation of Grand Theft Auto."
export function parseRemakes(md, consoleOf) {
  const rows = [];
  for (const line of md.split(/\r?\n/)) {
    const l = line.match(/^\s*[-*] \[([^\]]+)\]\((https:\/\/github\.com\/[\w.-]+\/[\w.-]+)\/?\)\s*[-–:]\s*(.+)$/);
    if (!l) continue;
    const [, name, url, desc] = l;
    if (NOT_A_PORT.test(url)) continue;
    const from = desc.match(/^(.+?) \(([^)]+)\)(?: and [^()]+\([^)]*\))? (?:recomps?|decomps?|ports?)\b/i);
    const of = desc.match(/^(?:(?:an? )?open[- ]source )?(?:re-?implementation|remake|(?:source )?port) of (?:the )?(?:classic )?(.+?)(?= (?:to|for|in|game engine|by|with|using)\b|\.(?: |$)|[,;(]|$)/i);
    // "port of the 3D Realms game "Shadow Warrior"" names it in quotes; "... AESOP that runs ..." names no game
    const named = of && (/\b(game|that)\b/i.test(of[1]) ? desc.match(/["“]([^"”]+)["”]/)?.[1] : of[1]);
    const console_ = from ? consoleOf(from[2].toLowerCase().replace(/xbox ?360/, 'x360').replace(/[\s-]/g, '')) : 'Other';
    const to = desc.match(/\bto ([^.]+)/i)?.[1] ?? '';
    rows.push({
      ...BAR,
      id: idFor('remakes', url, name), game: clean(from?.[1] ?? named ?? name), project: clean(name), url,
      console: console_ === 'Other' ? 'PC' : console_,
      method: /recomp/i.test(desc) ? 'Static recompilation' : /decomp/i.test(desc) ? 'Decompilation' : /source port|^port of/i.test(desc) ? 'Source port' : 'Engine reimplementation',
      platforms: [...new Set([/windows|desktop/i.test(to) && 'Windows', /linux|desktop/i.test(to) && 'Linux', /macos|desktop/i.test(to) && 'macOS', /android|mobile/i.test(to) && 'Android', /\bios\b|mobile/i.test(to) && 'iOS'].filter(Boolean))],
      note: clean(desc).slice(0, 300),
    });
  }
  return rows;
}
