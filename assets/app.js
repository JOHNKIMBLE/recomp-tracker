const $ = (s, el = document) => el.querySelector(s);
const STAGE_ORDER = ['Working', 'Beta', 'Early', 'Unconfirmed', 'Source only', 'Offline', 'Taken down'];
const DEAD = new Set(['Offline', 'Taken down']);
const DAY = 86400000;

// One color per platform, loosely after each console's own hardware/branding.
const CONSOLE_COLORS = {
  'N64': '#f2c23a', 'GameCube': '#7b6cf6', 'Wii': '#9fe3ff', 'Wii U': '#18a8e0', 'Switch': '#ff3c3c',
  'PS1': '#c9c3b8', 'PS2': '#3a5bd9', 'PS3': '#9aa3ad', 'PS4': '#2f6fe0', 'PSP': '#e070c8',
  'Xbox': '#2fbf4a', 'Xbox 360': '#9be15d', 'Xbox Series': '#1fd16b', 'Other': '#ff9f5a',
  'PS5': '#e8edf5', 'PC': '#8fa3b8', 'DOS': '#6fb3a8', 'Arcade': '#ff5ea8', 'Mobile': '#a0e7a0', 'Multi': '#ffb000',
  'SNES': '#b39ddb', 'NES': '#d9534f', 'GBA': '#7e6ff0', 'DS': '#cfd8dc', '3DS': '#e0404e', 'Game Boy': '#9bbc0f',
  'Dreamcast': '#f08a24', 'Genesis': '#4a4a4a', 'Saturn': '#5d6d7e', 'PS Vita': '#2a6bd1', 'Amiga': '#e57f1e',
};
const colorFor = (c) => CONSOLE_COLORS[c] ?? (typeof SOFT_COLORS !== 'undefined' && SOFT_COLORS[c]) ?? '#c0b6a8';
function isDark(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 150;
}

const ICONS = {
  github: '<svg viewBox="0 0 16 16"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>',
  code: '<svg viewBox="0 0 16 16"><path d="M5.7 3.3 1 8l4.7 4.7 1-1L3 8l3.7-3.7-1-1Zm4.6 0-1 1L13 8l-3.7 3.7 1 1L15 8l-4.7-4.7Z"/></svg>',
  web: '<svg viewBox="0 0 16 16"><path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0Zm5.9 7h-2.5a12 12 0 0 0-1.1-4.9A6 6 0 0 1 13.9 7ZM8 2c.7.9 1.4 2.6 1.5 5h-3C6.6 4.6 7.3 2.9 8 2ZM5.7 2.1A12 12 0 0 0 4.6 7H2.1a6 6 0 0 1 3.6-4.9ZM2.1 9h2.5c.1 1.9.5 3.6 1.1 4.9A6 6 0 0 1 2.1 9ZM8 14c-.7-.9-1.4-2.6-1.5-5h3c-.1 2.4-.8 4.1-1.5 5Zm2.3-.1c.6-1.3 1-3 1.1-4.9h2.5a6 6 0 0 1-3.6 4.9Z"/></svg>',
  docs: '<svg viewBox="0 0 16 16"><path d="M2 1h8l4 4v10H2V1Zm2 2v10h8V6H9V3H4Zm1 5h6v1.5H5V8Zm0 2.5h6V12H5v-1.5Z"/></svg>',
  mods: '<svg viewBox="0 0 16 16"><path d="M6 1h4v2.1a5 5 0 0 1 1.6.9l1.8-1 2 3.4-1.8 1a5 5 0 0 1 0 1.8l1.8 1-2 3.4-1.8-1a5 5 0 0 1-1.6.9V15H6v-2.1a5 5 0 0 1-1.6-.9l-1.8 1-2-3.4 1.8-1a5 5 0 0 1 0-1.8l-1.8-1 2-3.4 1.8 1A5 5 0 0 1 6 3.1V1Zm2 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"/></svg>',
  play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5-9-5.5Z"/></svg>',
  wiki: '<svg viewBox="0 0 16 16"><path d="M1 4h4v1H4l2.3 6L8 6.8 7 5h-.8V4h3.6v1H9l.7 1.5L10.6 5h-.9V4H13v1h-.6l-2 4.1 1.3 2.9L14 5h-1V4h3v1h-.8l-3.1 8h-.7L9.1 9.6 7.3 13h-.7L3 5H1V4Z"/></svg>',
  dl: '<svg viewBox="0 0 16 16"><path d="M7 1h2v7.6l2.6-2.6L13 7.4 8 12.4 3 7.4 4.4 6 7 8.6V1ZM2 13h12v2H2v-2Z"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u ?? '') ? u : null);
const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
function ago(iso) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - Date.parse(iso)) / DAY);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d}d ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${(d / 365).toFixed(1)}y ago`;
}
// "~Working" is our estimate from the release and README; no mark means a list rated it.
const stageLabel = (p) => (p.stageGuess && p.stage !== 'Source only' ? '~' : '') + p.stage;
const isFresh = (p) => p.released && p.stage !== 'Source only' && Date.now() - Date.parse(p.released) < 7 * DAY;

const KINDS = [['port', 'Ports'], ['emulator', 'Emulators'], ['tool', 'Tools & mods'], ['software', 'Software']];
// Followed projects live in this browser only: { id: release date you last saw }.
const follows = (() => { try { return JSON.parse(localStorage.getItem('follows')) ?? {}; } catch { return {}; } })();
const saveFollows = () => localStorage.setItem('follows', JSON.stringify(follows));
const isFollowed = (p) => p.id in follows;
const hasUpdate = (p) => isFollowed(p) && !!p.released && p.released > (follows[p.id] ?? '');
function toggleFollow(p) {
  if (isFollowed(p)) delete follows[p.id]; else follows[p.id] = p.released ?? '';
  saveFollows();
}
function markSeen(p) { if (isFollowed(p) && hasUpdate(p)) { follows[p.id] = p.released; saveFollows(); } }
const MAKERS = {
  Nintendo: { color: '#e60012', consoles: ['NES', 'SNES', 'N64', 'GameCube', 'Wii', 'Wii U', 'Switch', 'Game Boy', 'GBA', 'DS', '3DS', 'Virtual Boy'] },
  Sony: { color: '#2f6fe0', consoles: ['PS1', 'PS2', 'PS3', 'PS4', 'PS5', 'PSP', 'PS Vita'] },
  Microsoft: { color: '#1fd16b', consoles: ['Xbox', 'Xbox 360', 'Xbox One', 'Xbox Series'] },
  Sega: { color: '#1e88e5', consoles: ['Master System/Game Gear', 'Genesis', 'Sega CD/32X', 'Saturn', 'Dreamcast'] },
  Computers: { color: '#8fa3b8', consoles: ['PC', 'DOS', 'Mac', 'Amiga', 'PC-98/PC-88', 'Apple II', 'Commodore 64/8-bit'] },
  'Arcade & mobile': { color: '#ff5ea8', consoles: ['Arcade', 'Mobile'] },
};
const makerOf = (c) => Object.keys(MAKERS).find((m) => MAKERS[m].consoles.includes(c)) ?? 'Other';
// Software has categories instead of consoles; there the category is the group and there's no sub-row.
const noOs = (p) => !p.os?.length && p.kind !== 'software';
const osOk = (p) => !state.os || (p.os ?? []).includes(state.os) || (p.os ?? []).includes('Web') || (p.kind === 'software' && !p.os?.length) || ($('#f-noos').checked && noOs(p));
const groupOf = (p) => (p.kind === 'software' ? p.console : makerOf(p.console));
const SOFT_COLORS = { 'Security & privacy': '#ff5d5d', 'Design & photo': '#ff6b9a', 'Video & animation': '#b07cff', 'Audio & music': '#2ed3b7', 'Office & docs': '#4f9dff', Communication: '#5ad16b', 'AI & coding': '#ffb000', 'Hardware & firmware': '#ff7a45', 'Protocols & formats': '#9bc53d', 'Compatibility layers': '#7fd1ff', 'Business & analytics': '#e4c06b', 'Other software': '#a89f94' };
const OS_LIST = [
  ['Windows', '<svg viewBox="0 0 16 16"><path d="M1 3l6-.9V7.5H1V3Zm7-1 7-1v6.5H8V2ZM1 8.5h6v5.4L1 13V8.5Zm7 0h7V15l-7-1V8.5Z"/></svg>'],
  ['Linux', '<svg viewBox="0 0 16 16"><path d="M8 1c-1.7 0-2.6 1.4-2.6 3.2 0 1-.2 1.6-.8 2.5C3.7 8 2.8 9.6 3 11.2c-.6.3-1 .8-.8 1.4.3.8 1.3.7 2 1.2.8.6 1.6 1.4 2.5.9.4-.2.6-.6 1.3-.6s.9.4 1.3.6c.9.5 1.7-.3 2.5-.9.7-.5 1.7-.4 2-1.2.2-.6-.2-1.1-.8-1.4.2-1.6-.7-3.2-1.6-4.5-.6-.9-.8-1.5-.8-2.5C10.6 2.4 9.7 1 8 1Zm-1 3a.6.8 0 1 1 0 1.6A.6.8 0 0 1 7 4Zm2 0a.6.8 0 1 1 0 1.6A.6.8 0 0 1 9 4ZM8 5.9l1.2.7L8 7.4l-1.2-.8L8 5.9Z"/></svg>'],
  ['macOS', '<svg viewBox="0 0 16 16"><path d="M3 3h10a1 1 0 0 1 1 1v7H2V4a1 1 0 0 1 1-1Zm0 1v6h10V4H3ZM0 12h16l-1 1.5H1L0 12Z"/></svg>'],
  ['Android', '<svg viewBox="0 0 16 16"><path d="M4.6 1.4l.8 1.4A5.6 5.6 0 0 1 8 2.2c.9 0 1.8.2 2.6.6l.8-1.4.6.3-.8 1.4A5 5 0 0 1 13.5 7h-11a5 5 0 0 1 2.3-2.9L4 2.7l.6-.3ZM6 4.6a.6.6 0 1 0 0 1.2.6.6 0 0 0 0-1.2Zm4 0a.6.6 0 1 0 0 1.2.6.6 0 0 0 0-1.2ZM2.5 8h11v5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V8Z"/></svg>'],
  ['iOS', '<svg viewBox="0 0 16 16"><path d="M5 1h6a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 11 15H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 1Zm0 1.5v10h6v-10H5Zm3 10.7a.6.6 0 1 0 0 1.2.6.6 0 0 0 0-1.2Z"/></svg>'],
  ['Console', '<svg viewBox="0 0 16 16"><path d="M4.5 4h7A3.5 3.5 0 0 1 15 7.5v3a1.8 1.8 0 0 1-3.2 1.1L10.6 10H5.4l-1.2 1.6A1.8 1.8 0 0 1 1 10.5v-3A3.5 3.5 0 0 1 4.5 4Zm.3 1.8v1H3.7v1h1.1v1h1v-1h1.1v-1H5.8v-1h-1Zm5.9.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Zm1.4 1.6a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z"/></svg>'],
  ['', '<svg viewBox="0 0 16 16"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 2a5 5 0 0 1 4.6 3H3.4A5 5 0 0 1 8 3ZM3 8l.1-1h9.8l.1 1-.1 1H3.1L3 8Zm.4 2h9.2A5 5 0 0 1 8 13a5 5 0 0 1-4.6-3Z"/></svg>'],
];
const OS_SHORT = { Windows: 'WIN', Linux: 'LNX', macOS: 'MAC', Android: 'AND', iOS: 'iOS', Console: 'CON', Web: 'WEB' };
const OS_NAME = { Console: 'Consoles and handhelds (homebrew)', Web: 'Web browser (some you host yourself, for example in Docker)' };
const osText = (p) => (p.os?.length ? p.os.map((o) => OS_NAME[o] ?? o).join(', ') : p.noBuild ? 'nothing to run yet, only source code' : 'unknown');
const sizeOf = (p) => { const n = p.mb?.[state.os] ?? p.mb?.any ?? (state.os ? null : Math.max(0, ...Object.values(p.mb ?? {}))); return n ? (n >= 1024 ? `${(n / 1024).toFixed(1)} GB` : `${n} MB`) : ''; };
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const state = { kind: 'port', maker: '', os: localStorage.getItem('os') ?? 'Windows', all: [], console: '', view: localStorage.getItem('view') || 'shelf', boardPage: 0, list: [], shown: 0 };
const BOARD_ROWS = matchMedia('(max-width: 760px)').matches ? 5 : 7, BOARD_PAGES = 200, RAIL = 24, PAGE = 120, CHIPS_SHOWN = 14;

/* ---------------- split-flap board ---------------- */
const FLAP_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-';
function flap(text, len, cls = '') {
  const t = text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').padEnd(len).slice(0, len);
  return `<span class="flap ${cls}">${[...t].map((ch) => `<i data-ch="${esc(ch)}">${esc(ch)}</i>`).join('')}</span>`;
}
// `turned`: the visitor pressed a page button, which always plays the flip. Otherwise it's skipped for
// people whose system asks for less motion (on Windows: Animation effects off).
function renderBoard(turned = false) {
  const all = state.all.filter((p) => p.released && p.stage !== 'Source only' && !DEAD.has(p.stage) && !p.superseded && inKindTab(p) && osOk(p)).sort((a, b) => b.released.localeCompare(a.released)).slice(0, BOARD_ROWS * BOARD_PAGES);
  const pages = Math.ceil(all.length / BOARD_ROWS);
  state.boardPage = Math.max(0, Math.min(state.boardPage, pages - 1));
  const latest = all.slice(state.boardPage * BOARD_ROWS, (state.boardPage + 1) * BOARD_ROWS);
  const first = latest[0]?.released, last = latest.at(-1)?.released;
  const md = (iso) => new Date(iso).toLocaleString('en', { month: 'short', day: 'numeric' });
  $('#b-page').textContent = first ? (md(first) === md(last) ? md(first) : `${md(last)} – ${md(first)}`) : '';
  $('#b-newer').disabled = state.boardPage === 0;
  $('#b-older').disabled = state.boardPage >= pages - 1;
  $('#board').innerHTML = latest.map((p) => {
    const d = new Date(p.released);
    const date = `${d.toLocaleString('en', { month: 'short' })} ${String(d.getDate()).padStart(2, '0')}`;
    return `<li><a class="board-row" href="#p=${esc(p.id)}" data-id="${esc(p.id)}" title="${esc(p.game)} — ${esc(p.project)}">
      ${flap(p.games ? `${p.project} · ${p.games.length} games` : p.game.replace(/\s*\(.*$/, '').replace(/^The Legend of (?=Zelda)/, ''), 40)}${flap(p.version ?? '', 12, 'v')}${flap(date, 6)}${flap({ Unconfirmed: 'Unrated', 'Source only': 'Source' }[p.stage] ?? p.stage, 7, `s-${p.stage.replace(/\s+/g, '-')}`)}</a></li>`;
  }).join('');
  if (!turned && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Every cell spins through random characters, then lands left-to-right, row by row.
  [...document.querySelectorAll('#board .board-row')].forEach((row, r) => {
    [...row.querySelectorAll('i')].forEach((cell, c) => {
      const final = cell.dataset.ch;
      if (final === ' ' && Math.random() < 0.6) return;
      cell.classList.add('spin');
      const tick = setInterval(() => { cell.textContent = FLAP_CHARS[(Math.random() * FLAP_CHARS.length) | 0]; }, 70);
      setTimeout(() => { clearInterval(tick); cell.textContent = final; cell.classList.remove('spin'); }, 350 + r * 140 + c * 22 + Math.random() * 120);
    });
  });
}

/* ---------------- one-line totals ---------------- */
function renderCounters() {
  const live = state.all.filter((p) => !DEAD.has(p.stage) && p.kind === 'port');
  const n = (f) => `<b>${live.filter(f).length.toLocaleString('en')}</b>`;
  $('#counters').innerHTML = `${n(() => true)} projects, ${n((p) => p.stage === 'Working' && !p.stageGuess)} rated playable, ${n(isFresh)} released this week.`;
}

/* ---------------- home rows ---------------- */
// One entry per game, so four forks of the same port can't fill a row.
function topGames(list, n, skip = new Set()) {
  const out = [], seen = new Set(skip);
  for (const p of list) {
    const g = p.g ?? p.id;
    if (seen.has(g)) continue;
    seen.add(g); out.push(p);
    if (out.length >= n) break;
  }
  return out;
}
function renderHome() {
  const home = $('#home');
  home.hidden = state.kind === 'follow' || !!activeFilters().length || !!$('#q').value.trim();
  $('#results-title').textContent = state.kind === 'follow' ? 'Following' : home.hidden ? 'Results' : 'Everything';
  $('#board-sec').hidden = state.kind === 'follow' || !!$('#q').value.trim();
  if (home.hidden) return;
  const pool = state.all.filter((p) => inKindTab(p) && osOk(p) && !DEAD.has(p.stage) && !p.superseded).sort(SORTS.stars);
  const ready = pool.filter((p) => p.stage === 'Working' && p.version);
  // Only what came out in the last 7 days, biggest first. For ports it also has to be playable.
  const hot = topGames((state.kind === 'port' ? ready : pool).filter(isFresh), RAIL);
  const classics = state.kind === 'port' ? topGames(ready.filter((p) => groupOf(p) === 'Computers'), RAIL, new Set(hot.map((p) => p.g ?? p.id))) : [];
  const playable = topGames(pool.filter((p) => p.playableSince && Date.now() - Date.parse(p.playableSince) < 45 * DAY)
    .sort((a, b) => b.playableSince.localeCompare(a.playableSince)), RAIL);
  const rail = (id, title, sub, list, go) => {
    const sec = $(id);
    sec.hidden = list.length < 3;
    if (sec.hidden) { sec.replaceChildren(); return; }
    sec.innerHTML = `<div class="rail-head"><h2>${title}</h2><p>${sub}</p>${go ? `<button type="button" data-go="${go}">See all</button>` : ''}</div><ul class="rail" tabindex="0" aria-label="${title}"></ul>`;
    $('.rail', sec).append(...list.map(card));
  };
  rail('#rail-popular', 'Popular this week', state.kind === 'port' ? 'Playable games with a release in the last 7 days, biggest first' : 'Released in the last 7 days, biggest first', hot, state.kind === 'port' ? 'age=7&stage=Working&sort=stars' : 'age=7&sort=stars');
  rail('#rail-pc', 'Rebuilt PC classics', 'Older PC games with modern engines', classics, 'maker=Computers&stage=Working&sort=stars');
  rail('#rail-playable', 'Just became playable', 'Moved up to playable in the last few weeks', playable);
}

/* ---------------- filters: count, chips, clear ---------------- */
function activeFilters() {
  const f = [], sel = (id) => $(id).selectedOptions[0]?.textContent;
  if (state.maker) f.push(['maker', state.maker]);
  if (state.console) f.push(['console', state.console]);
  if ($('#f-stage').value) f.push(['stage', sel('#f-stage')]);
  if ($('#f-method').value) f.push(['method', sel('#f-method')]);
  if ($('#f-age').value) f.push(['age', sel('#f-age')]);
  if (!$('#f-live').checked) f.push(['live', 'Dead links shown']);
  if ($('#f-old').checked) f.push(['old', 'Superseded shown']);
  if ($('#f-noos').checked) f.push(['noos', 'Unknown system included']);
  return f;
}
function dropFilter(k) {
  if (k === 'maker') { state.maker = ''; state.console = ''; }
  if (k === 'console') state.console = '';
  if (k === 'stage' || k === 'method' || k === 'age') $(`#f-${k}`).value = '';
  if (k === 'live') $('#f-live').checked = true;
  if (k === 'old' || k === 'noos') $(`#f-${k}`).checked = false;
}
function renderActive() {
  const f = activeFilters();
  $('#filter-n').hidden = !f.length;
  $('#filter-n').textContent = f.length;
  $('#active').innerHTML = f.map(([k, label]) => `<button type="button" data-drop="${k}" title="Remove this filter">${esc(label)} <span aria-hidden="true">✕</span></button>`).join('') +
    (f.length > 1 ? '<button type="button" class="clear" data-drop="*">Clear all</button>' : '');
}

// Kind tabs, OS buttons, maker tabs and (for the chosen maker) console chips. Counts are for
// what the other filters already allow, so the numbers match what you'll see.
const inKindTab = (p) => (state.kind === 'follow' ? isFollowed(p) : p.kind === state.kind);
function renderNav() {
  const inOs = osOk;
  const live = (p) => !($('#f-live').checked && DEAD.has(p.stage)) && (!p.superseded || $('#f-old').checked || state.kind === 'follow');
  $('#noos-n').textContent = `(${state.all.filter((p) => noOs(p) && inKindTab(p) && live(p)).length})`;
  $('#old-n').textContent = `(${state.all.filter((p) => p.superseded && inKindTab(p)).length})`;
  const kindCount = (k) => state.all.filter((p) => p.kind === k && inOs(p) && live(p)).length;
  const followed = state.all.filter(isFollowed);
  const updates = followed.filter(hasUpdate).length;
  $('#kinds').innerHTML = KINDS.map(([k, label]) => `<button type="button" data-kind="${k}" aria-pressed="${state.kind === k}">${label}<small>${kindCount(k)}</small></button>`).join('') +
    `<button type="button" data-kind="follow" class="follow-tab" aria-pressed="${state.kind === 'follow'}">★ Following<small>${followed.length}</small>${updates ? `<em>${updates} updated</em>` : ''}</button>`;

  const pool = state.all.filter((p) => inKindTab(p) && live(p));
  $('#osbar').innerHTML = OS_LIST.map(([os, svg]) => {
    const n = pool.filter((p) => !os || (p.os ?? []).includes(os)).length;
    return `<button type="button" data-os="${os}" aria-pressed="${state.os === os}" title="${os === 'Linux' ? 'Native Linux builds; Windows builds may also run under Proton' : os === 'Console' ? 'Homebrew ports that run on a console, like a modded Switch, Vita or 3DS' : os || 'Any OS'}">${svg}<span>${os || 'Any'}</span><small>${n}</small></button>`;
  }).join('');

  const inKind = pool.filter(inOs);
  const makerCount = new Map();
  for (const p of inKind) makerCount.set(groupOf(p), (makerCount.get(groupOf(p)) ?? 0) + 1);
  const makers = (state.kind === 'software' ? [...makerCount.keys()].sort((a, b) => makerCount.get(b) - makerCount.get(a)) : [...Object.keys(MAKERS), 'Other']).filter((m) => makerCount.get(m));
  $('#makers').innerHTML = `<button type="button" data-maker="" aria-pressed="${!state.maker}" style="--c:var(--amber)">${state.kind === 'software' ? 'All categories' : 'All systems'}<small>${inKind.length}</small></button>` +
    makers.map((m) => `<button type="button" data-maker="${esc(m)}" aria-pressed="${state.maker === m}" style="--c:${MAKERS[m]?.color ?? SOFT_COLORS[m] ?? '#9a9187'}">${esc(m)}<small>${makerCount.get(m)}</small></button>`).join('');

  $('#makers-h').textContent = state.kind === 'software' ? 'Category' : 'Original system';
  if (!state.maker || state.kind === 'software') { $('#consoles').innerHTML = ''; return; }
  const counts = new Map();
  for (const p of inKind) if (groupOf(p) === state.maker) counts.set(p.console, (counts.get(p.console) ?? 0) + 1);
  const order = MAKERS[state.maker]?.consoles ?? [...counts.keys()].sort();
  $('#consoles').innerHTML = order.filter((c) => counts.get(c)).map((c) =>
    `<button type="button" class="chip" data-console="${esc(c)}" style="--c:${colorFor(c)}" aria-pressed="${state.console === c}">${esc(c)} <small>${counts.get(c)}</small></button>`).join('');
}

/* ---------------- shelf ---------------- */
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Where the code lives, for buttons and notes.
const forgeOf = (url) => {
  const h = host(url ?? '');
  if (h === 'github.com') return { name: 'GitHub', icon: 'github' };
  if (/^gitlab\./.test(h)) return { name: h === 'gitlab.com' ? 'GitLab' : `Source (${h})`, icon: 'code' };
  return { name: h === 'codeberg.org' ? 'Codeberg' : `Source (${h})`, icon: 'code' };
};
function linksFor(p) {
  const out = [];
  const repo = safeUrl(p.url);
  if (repo) out.push(`<a href="${esc(repo)}" target="_blank" rel="noopener">${ICONS[forgeOf(repo).icon]}${forgeOf(repo).name.replace(/ \(.*/, '')}</a>`);
  const home = safeUrl(p.homepage);
  if (home && home !== repo) out.push(`<a href="${esc(home)}" target="_blank" rel="noopener">${ICONS.web}Website</a>`);
  if (safeUrl(p.docs)) out.push(`<a href="${esc(p.docs)}" target="_blank" rel="noopener">${ICONS.docs}Docs</a>`);
  if (p.mods?.length) out.push(`<a href="${esc(p.mods[0].url)}" target="_blank" rel="noopener">${ICONS.mods}Mods</a>`);
  if (safeUrl(p.releaseUrl)) out.push(`<a class="dl" href="${esc(p.releaseUrl)}" target="_blank" rel="noopener">${ICONS.dl}${p.stage === 'Source only' ? 'Release page' : 'Download'}${sizeOf(p) && p.stage !== 'Source only' ? ` <small>${sizeOf(p)}</small>` : ''}</a>`);
  return out.join('');
}

const tpl = $('#card');
function card(p, i) {
  const el = tpl.content.firstElementChild.cloneNode(true);
  const color = colorFor(p.console);
  el.style.setProperty('--c', color);
  el.style.setProperty('--i', Math.min(i, 30));
  el.classList.add(`st-${p.stage.replace(/\s+/g, '-')}`);
  if (DEAD.has(p.stage)) el.classList.add('dead');

  const spine = $('.spine', el);
  if (isDark(color)) spine.classList.add('light');
  $('.spine-console', el).textContent = sourceOf(p);
  $('.spine-method', el).textContent = p.method;

  const star = $('.follow', el);
  star.dataset.id = p.id;
  star.setAttribute('aria-pressed', String(isFollowed(p)));
  if (hasUpdate(p)) el.classList.add('updated');
  if (p.superseded) {
    el.classList.add('old');
    const to = p.superseded.by && state.all.find((x) => x.id === p.superseded.by);
    const tag = document.createElement('a');
    tag.className = 'moved';
    tag.textContent = to ? `→ now ${to.project}` : p.superseded.to ? 'moved' : WHY[p.superseded.why] ?? 'superseded';
    if (to) { tag.href = `#p=${to.id}`; tag.dataset.id = to.id; }
    $('.body', el).prepend(tag);
  }

  const art = $('.art', el);
  art.href = `#p=${p.id}`;
  art.removeAttribute('target');
  art.dataset.id = p.id;
  el.dataset.id = p.id;
  art.setAttribute('aria-label', `${p.game} — ${p.project}`);
  $('.gen', el).dataset.mark = p.console;
  $('.gen-title', el).textContent = p.game;
  const img = $('.art img', el);
  if (safeUrl(p.cover)) {
    if (p.coverFit === 'logo') art.classList.add('logo');
    if (p.coverFit === 'box') { art.classList.add('box'); art.style.setProperty('--bg', `url("${p.cover.replace(/"/g, '%22')}")`); }
    img.addEventListener('load', () => {
      const r = img.naturalWidth / img.naturalHeight;
      if (!art.classList.contains('logo') && !art.classList.contains('box') && (r > 2.15 || r < 1.25)) {
        art.classList.add('box');
        art.style.setProperty('--bg', `url("${p.cover.replace(/"/g, '%22')}")`);
      }
      if (r > 1.9) art.classList.add('wide');
      img.classList.add('in');
    }, { once: true });
    img.addEventListener('error', () => { img.remove(); art.classList.remove('logo'); }, { once: true });
    img.src = p.cover;
  } else img.remove();

  const st = $('.sticker', el);
  if (p.stage === 'Source only') { st.textContent = 'source only'; st.classList.add('none'); st.title = 'No build of the game to download'; }
  else if (p.version) { st.textContent = p.version; st.title = p.versionFrom === 'tag' ? 'Newest git tag (no release)' : 'Latest release'; if (p.prerelease) st.classList.add('pre'); }
  else if (p.lastVersion) { st.textContent = `last ${lastVersion(p.lastVersion)}`; st.classList.add('none'); st.title = 'Last version before it went away'; }
  else { st.textContent = 'no release'; st.classList.add('none'); }
  if (hasUpdate(p)) { const f = $('.fresh', el); f.hidden = false; f.textContent = 'UPDATED'; f.classList.add('upd'); }
  else if (isFresh(p)) $('.fresh', el).hidden = false;

  const t = $('.title', el);
  t.textContent = p.game;
  if (p.ai) t.insertAdjacentHTML('beforeend', ' <span class="ai" title="Flagged as AI-assisted / vibe-coded by awesome-decomp-games">AI</span>');
  $('.proj', el).textContent = p.project + (p.stars ? `  ★ ${p.stars >= 1000 ? (p.stars / 1000).toFixed(1) + 'k' : p.stars}` : '');
  const ico = $('.ico', el);
  if (safeUrl(p.icon)) {
    ico.addEventListener('load', () => ico.classList.add('in'), { once: true });
    ico.addEventListener('error', () => ico.remove(), { once: true });
    ico.src = p.icon;
  } else ico.remove();

  if (p.replaces?.length) {
    const g = $('.games', el);
    g.hidden = false;
    g.innerHTML = `<b>Replaces</b> ${esc(p.replaces.slice(0, 4).join(', '))}${p.replaces.length > 4 ? ` +${p.replaces.length - 4}` : ''}`;
  }
  if (p.progress != null) {
    $('.meta', el).insertAdjacentHTML('beforebegin', `<div class="progress" title="Matching decompilation progress, from decomp.dev"><span style="width:${Math.min(100, p.progress)}%"></span><b>${p.progress.toFixed(p.progress >= 99.95 || p.progress < 10 ? 1 : 0)}% decompiled</b></div>`);
  }
  if (p.games?.length) {
    const g = $('.games', el);
    g.hidden = false;
    g.innerHTML = `<b>${p.games.length} games:</b> ${esc(p.games.join(', '))}`;
    $('.gen-title', el).textContent = `${p.project} · ${p.games.length} games`;
  }
  const ways = p.g ? state.games[p.g]?.[1] ?? 0 : 0;
  if (ways > 1) {
    $('.links', el).insertAdjacentHTML('beforebegin', `<a class="ways" href="game/${esc(p.g)}/">${p.best ? '<b>Best pick</b> of ' : 'Compare all '}${ways} ways to play</a>`);
  }
  if (p.facts?.length) $('.meta', el).insertAdjacentHTML('beforebegin', `<p class="facts">${p.facts.slice(0, 3).map((f) => `<span>${esc(f)}</span>`).join('')}${p.facts.length > 3 ? `<span title="${esc(p.facts.slice(3).join(', '))}">+${p.facts.length - 3}</span>` : ''}</p>`);
  $('.os', el).innerHTML = (p.os ?? []).map((o) => `<i class="${o === state.os ? 'on' : ''}" title="${OS_NAME[o] ?? o}">${OS_SHORT[o]}</i>`).join('');
  const spec = [p.downloads >= 10 && `${compact(p.downloads)} downloads`, ...(p.gfx ?? []).slice(0, 3)].filter(Boolean);
  if (spec.length) $('.meta', el).insertAdjacentHTML('beforebegin', `<p class="spec">${spec.map(esc).join(' · ')}</p>`);
  const note = $('.note', el);
  if (p.note) { note.textContent = p.note; note.title = 'Click to expand'; } else note.remove();
  $('.stage', el).textContent = stageLabel(p) + (p.archived ? ' · archived' : '');
  if (p.stageGuess) $('.stage', el).title = `Estimated: ${p.stageGuess}`;
  const when = $('.when', el);
  if (p.released) { when.textContent = `${fmtDate(p.released)} · ${ago(p.released)}`; when.title = p.released; }
  else if (p.lastCommit) when.textContent = `updated ${ago(p.lastCommit)}`;
  $('.links', el).innerHTML = linksFor(p);
  return el;
}

function filtered() {
  const words = fold($('#q').value).split(' ').filter(Boolean);
  const method = $('#f-method').value, stage = $('#f-stage').value, age = $('#f-age').value, live = $('#f-live').checked;
  const now = Date.now();
  return state.all.filter((p) => {
    if (live && DEAD.has(p.stage) && !stage) return false;
    if (p.superseded && !$('#f-old').checked && state.kind !== 'follow') return false;
    if (!inKindTab(p)) return false;
    if (state.maker && groupOf(p) !== state.maker) return false;
    if (state.console && p.console !== state.console) return false;
    if (!osOk(p)) return false;
    if (method && p.method !== method) return false;
    if (stage && p.stage !== stage) return false;
    if (age === 'none' && p.released) return false;
    if (age && age !== 'none' && (!p.released || now - Date.parse(p.released) > +age * DAY)) return false;
    if (words.length && !words.every((w) => p._search.includes(w))) return false;
    return true;
  });
}
const SORTS = {
  released: (a, b) => (b.released ?? '').localeCompare(a.released ?? '') || (b.lastCommit ?? '').localeCompare(a.lastCommit ?? ''),
  game: (a, b) => a.game.localeCompare(b.game),
  stars: (a, b) => (b.rankStars ?? b.stars ?? -1) - (a.rankStars ?? a.stars ?? -1),
  stage: (a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || (b.released ?? '').localeCompare(a.released ?? ''),
};

// One card per game: each game sits where its first match lands in the sort, and shows the best project
// for it among the matches (or the newest one, when sorting by release).
const grouping = () => $('#f-group').checked && state.kind === 'port';
function oneEach(list) {
  const byGame = new Map();
  for (const p of list) { const k = p.g ?? p.id; if (!byGame.has(k)) byGame.set(k, []); byGame.get(k).push(p); }
  if ($('#sort').value === 'released') return [...byGame.values()].map((l) => l[0]);
  return [...byGame.values()].map((l) => l.reduce((a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a)));
}
function render() {
  // While searching, projects with the words in their own title or name come before passing mentions.
  const words = fold($('#q').value).split(' ').filter(Boolean);
  const named = (p) => +words.every((w) => p._name.includes(w));
  let list = filtered().sort((a, b) => (words.length ? named(b) - named(a) : 0) || SORTS[$('#sort').value](a, b) || a.game.localeCompare(b.game));
  const matches = list.length;
  if (grouping()) list = oneEach(list);
  const shelf = $('#shelf');
  shelf.className = `shelf ${state.view === 'list' ? 'list' : ''}`;
  state.list = list;
  state.shown = Math.min(PAGE, list.length);
  shelf.replaceChildren(...list.slice(0, state.shown).map(card));
  $('#more').hidden = state.shown >= list.length;
  $('#empty').hidden = list.length > 0;
  $('#count').textContent = grouping() ? `${list.length.toLocaleString('en')} games, ${matches.toLocaleString('en')} projects` : list.length.toLocaleString('en');
  renderNav(); renderActive(); renderHome();
  for (const b of document.querySelectorAll('.view button')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
  writeUrl();
}

/* ---------------- URL state ---------------- */
// The sort picked in the dropdown is remembered, like the layout. A link or "See all" can show another
// order without changing it, so the address only leaves the sort out when it matches the saved one.
const savedSort = () => { const s = localStorage.getItem('sort'); return SORTS[s] ? s : 'stars'; };
function readUrl() {
  const p = new URLSearchParams(location.hash.slice(1));
  $('#q').value = p.get('q') ?? '';
  state.console = p.get('console') ?? '';
  state.kind = KINDS.some(([k]) => k === p.get('kind')) || p.get('kind') === 'follow' ? p.get('kind') : 'port';
  state.maker = p.get('maker') ?? (state.console ? makerOf(state.console) : '');
  if (p.has('os')) state.os = p.get('os') === 'any' ? '' : p.get('os');
  $('#f-method').value = p.get('method') ?? '';
  $('#f-stage').value = p.get('stage') ?? '';
  $('#f-age').value = p.get('age') ?? '';
  $('#sort').value = SORTS[p.get('sort')] ? p.get('sort') : savedSort();
  $('#f-live').checked = p.get('all') !== '1';
  $('#f-old').checked = p.get('old') === '1';
  $('#f-noos').checked = p.get('noos') === '1';
  $('#f-group').checked = p.get('each') !== '1';
}
function writeUrl() {
  const p = new URLSearchParams();
  const set = (k, v) => v && p.set(k, v);
  set('q', $('#q').value.trim());
  if (state.kind !== 'port') p.set('kind', state.kind);
  set('maker', state.maker);
  set('console', state.console);
  if (state.os !== 'Windows') p.set('os', state.os || 'any');
  set('method', $('#f-method').value);
  set('stage', $('#f-stage').value);
  set('age', $('#f-age').value);
  if ($('#sort').value !== savedSort()) p.set('sort', $('#sort').value);
  if (!$('#f-live').checked) p.set('all', '1');
  if ($('#f-old').checked) p.set('old', '1');
  if ($('#f-noos').checked) p.set('noos', '1');
  if (!$('#f-group').checked) p.set('each', '1');
  history.replaceState(null, '', p.toString() ? `#${p}` : location.pathname + location.search);
}

async function main() {
  const data = await (await fetch('data/index.json', { cache: 'no-cache' })).json();
  state.games = data.games ?? {};
  state.all = data.projects.map((p) => ({ ...p, _name: ` ${fold(`${p.game} ${p.project}`)} `, _search: ` ${fold([p.game, p.project, p.console, p.method, p.note, p.version, sourceOf(p), ...(p.games ?? []), ...(p.replaces ?? [])].join(' '))} ` }));
  const uniq = (k) => [...new Set(state.all.map((p) => p[k]))];
  for (const m of uniq('method').sort()) $('#f-method').append(new Option(m, m));
  for (const s of STAGE_ORDER.filter((s) => uniq('stage').includes(s))) $('#f-stage').append(new Option(s, s));
  $('#gen').textContent = `Last refreshed ${fmtDate(data.generated)} (${ago(data.generated)}).`;
  showScrape(data.generated);

  readUrl();
  renderCounters();
  renderBoard();

  let t;
  $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 140); });
  $('#sort').addEventListener('change', () => localStorage.setItem('sort', $('#sort').value)); // before render, which reads it
  for (const id of ['#f-method', '#f-stage', '#f-age', '#f-live', '#f-old', '#f-noos', '#f-group', '#sort']) $(id).addEventListener('change', render);
  $('#osbar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.os = b.dataset.os;
    localStorage.setItem('os', state.os);
    state.boardPage = 0;
    renderBoard();
    render();
  });
  $('#filter-btn').addEventListener('click', () => {
    const open = $('#filters').hidden;
    $('#filters').hidden = !open;
    $('#filter-btn').setAttribute('aria-expanded', String(open));
  });
  $('#active').addEventListener('click', (e) => {
    const k = e.target.closest('[data-drop]')?.dataset.drop;
    if (!k) return;
    for (const [f] of k === '*' ? activeFilters() : [[k]]) dropFilter(f);
    render();
  });
  $('#clear-all').addEventListener('click', () => { $('#q').value = ''; for (const [f] of activeFilters()) dropFilter(f); render(); });
  $('#home').addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (!go) return;
    const q = new URLSearchParams(go);
    if (q.has('maker')) state.maker = q.get('maker');
    if (q.has('stage')) $('#f-stage').value = q.get('stage');
    if (q.has('age')) $('#f-age').value = q.get('age');
    $('#sort').value = q.get('sort') ?? savedSort();
    render(); scrollTo({ top: 0 });
  });
  // "/" jumps to search from anywhere
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || $('#detail').open) return;
    e.preventDefault(); $('#q').focus();
  });
  $('#consoles').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.console = state.console === b.dataset.console ? '' : b.dataset.console;
    render();
  });
  $('#kinds').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.kind = b.dataset.kind; state.maker = ''; state.console = ''; state.boardPage = 0;
    renderBoard(); render();
  });
  $('#makers').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.maker = state.maker === b.dataset.maker ? '' : b.dataset.maker; state.console = '';
    render();
  });
  $('.view').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.view = b.dataset.view;
    localStorage.setItem('view', state.view);
    render();
  });
  const cards = $('main');
  cards.addEventListener('click', (e) => e.target.closest('.note')?.classList.toggle('open'));
  // follow stars (registered first so a star click doesn't also open the details panel)
  cards.addEventListener('click', (e) => {
    const b = e.target.closest('.follow');
    if (!b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const p = state.all.find((x) => x.id === b.dataset.id);
    toggleFollow(p);
    for (const x of document.querySelectorAll(`.follow[data-id="${CSS.escape(p.id)}"]`)) x.setAttribute('aria-pressed', String(isFollowed(p)));
    b.closest('.case').classList.toggle('updated', hasUpdate(p));
    renderNav();
  });
  $('#detail-body').addEventListener('click', (e) => {
    const b = e.target.closest('.d-follow');
    if (!b) return;
    const p = state.all.find((x) => x.id === b.dataset.id);
    toggleFollow(p);
    b.setAttribute('aria-pressed', String(isFollowed(p)));
    b.textContent = isFollowed(p) ? '★ Following' : '☆ Follow';
    const star = document.querySelector(`.follow[data-id="${CSS.escape(p.id)}"]`);
    star?.setAttribute('aria-pressed', String(isFollowed(p)));
    renderNav();
  });
  // details: card art and board rows carry #p=<id>
  cards.addEventListener('click', (e) => {
    const a = e.target.closest('.art[data-id], .title, .board-row, .moved[data-id]');
    if (!a || e.target.closest('.links, .ways') || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    openDetail(a.dataset.id ?? a.closest('.case').dataset.id);
  });
  $('#detail-x').addEventListener('click', () => $('#detail').close());
  $('#detail').addEventListener('click', (e) => { if (e.target === $('#detail')) $('#detail').close(); });
  $('#detail').addEventListener('close', () => { if (location.hash.startsWith('#p=')) history.replaceState(null, '', location.pathname + location.search); writeUrl(); });
  $('#b-newer').addEventListener('click', () => { state.boardPage--; renderBoard(true); });
  $('#b-older').addEventListener('click', () => { state.boardPage++; renderBoard(true); });
  // load more cards as the sentinel scrolls into view
  new IntersectionObserver((ents) => {
    if (!ents[0].isIntersecting || state.shown >= state.list.length) return;
    const next = state.list.slice(state.shown, state.shown + PAGE);
    $('#shelf').append(...next.map((p, i) => card(p, i)));
    state.shown += next.length;
    $('#more').hidden = state.shown >= state.list.length;
  }, { rootMargin: '800px' }).observe($('#more'));
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#p=')) return openDetail(decodeURIComponent(location.hash.slice(3)));
    readUrl(); render();
  });
  // render() rewrites the address bar, so take the project id out of it first
  if (location.hash.startsWith('#p=')) { const id = decodeURIComponent(location.hash.slice(3)); render(); openDetail(id); }
  else render();
}

/* ---------------- details panel ---------------- */
function ytId(u) { return String(u ?? '').match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1] ?? null; }
// Search ignores accents, case and punctuation: "pokemon" finds "Pokémon", "mario bros" finds
// "Mario Bros.", "zelda ocarina" finds "The Legend of Zelda: Ocarina of Time".
const fold = (t) => String(t ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/ß/g, 'ss').replace(/[æ]/g, 'ae').replace(/[œ]/g, 'oe').replace(/[ø]/g, 'o').replace(/[đð]/g, 'd').replace(/ł/g, 'l')
  .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Per-project details live in 32 shards (by id hash) and load when a panel opens.
const detailShards = {};
const shardOf = (id) => { let h = 5381; for (const ch of id) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h % 32; };
const shard = (id) => (detailShards[shardOf(id)] ??= fetch(`data/detail/${shardOf(id)}.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
async function loadDetail(p) {
  if (p._full) return p;
  const d = (await shard(p.id))[p.id] ?? {};
  Object.assign(p, d, { _full: true });
  return p;
}

const SOURCE_NAMES = { viceboard: 'ViceLauncher port board', clones: 'osgameclones', remakes: 'awesome-game-remakes', portwatch: 'PortWatch VI', discover: 'RecompShelf discovery (toolchain / topic search)', forge: 'RecompShelf discovery (GitLab, Codeberg and self-hosted servers)', seed: 'recompiled-games-list', adg: 'awesome-decomp-games', recompendium: 'Recompendium', recomplauncher: 'RecompLauncher’s catalog', extra: 'RecompShelf', agd: 'awesome-game-decompilations', rea: 'awesome-reverse-engineer-anything', gta6: 'awesome-gta6-reverse-engineering', runa: 'awesome-oss-alternatives', adobe: 'Adobe-Alternatives', oss: 'awesome-open-source-alternatives' };

// Other projects for the same game: Ship of Harkinian, Longshot and Triforce for Ocarina of Time, etc.
// Which copy of the game a project is built from: "N64", "Switch 2", "3DS"... Switch 2 editions are
// filed under Switch in the data, so read them off the title or note.
function sourceOf(p) {
  if (p.console === 'Switch' && /switch\s*2|\bns2\b|\bnx2/i.test(`${p.game} ${p.project} ${p.note}`)) return 'Switch 2';
  return p.console;
}
const NO_COPY = new Set(['PC', 'Multi', 'Other', 'Mobile']);
const needsLine = (p) => p.needs ?? (p.kind === 'port' && !NO_COPY.has(p.console) ? `Your own copy of the ${sourceOf(p)} version of ${p.games?.length ? 'each game' : p.game.replace(/\s*\(.*$/, '')}.` : null);

const WHY = { moved: 'discontinued', fork: 'minor fork', 'fork-took-over': 'continued by a fork', archived: 'archived', abandoned: 'abandoned' };
const fmtK = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
const out = (u, label) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(label)}</a>` : '');
const lastVersion = (v) => (/^\d/.test(v) ? `v${v}` : v);
// Why a project is gone: a copyright takedown, the developer stopping, or a repo that just isn't there any more.
function endedBanner(p) {
  const e = p.ended ?? {}, parts = [], where = /github\.com/.test(p.url ?? '') ? 'GitHub' : host(p.url ?? '') || 'its site';
  if (e.down) parts.push(`<b>Taken down${e.down.on ? ` on ${fmtDate(e.down.on)}` : ''}.</b> GitHub blocked the repo after a copyright notice${e.down.by ? ` from ${esc(e.down.by)}` : ''}. ${out(e.down.url, 'Read the notice')}`);
  if (e.stopped || e.said) parts.push(`<b>Development ended${e.stopped ? ` on ${fmtDate(e.stopped)}` : ''}.</b> ${esc(e.said ?? '')} ${out(e.source, 'Source')}`);
  if (!parts.length && p.stage === 'Taken down') parts.push('<b>Taken down.</b> The list this came from marks it as removed after a rights claim.');
  if (!parts.length && p.stage === 'Offline') parts.push(p.repoState === 'missing'
    ? `<b>No longer on ${esc(where)}</b>${e.since ? ` since about ${fmtDate(e.since)}` : ''}. The repo was deleted or made private, and there’s no way to tell which.`
    : '<b>Offline.</b> Its link no longer works.');
  if (p.lastVersion && DEAD.has(p.stage)) parts.push(`The last version we know of is <span class="mono">${esc(lastVersion(p.lastVersion))}</span>${p.last?.released ? `, released ${fmtDate(p.last.released)}` : ''}.`);
  return parts.length ? `<div class="d-ended">${parts.map((x) => `<p>${x}</p>`).join('')}</div>` : '';
}
// For a project that's over with no named successor: what else is alive for the same game.
function stillActive(p) {
  if (!(DEAD.has(p.stage) || (p.superseded && !p.superseded.by)) || p.kind !== 'port') return '';
  const recent = (d, n) => d && Date.now() - Date.parse(d) < n * DAY;
  const list = (p.alts ?? []).map((id) => state.all.find((x) => x.id === id || x.aliases?.includes(id)))
    .filter((x, i, a) => x && x.id !== p.id && a.indexOf(x) === i && !DEAD.has(x.stage) && !x.superseded && (recent(x.released, 180) || recent(x.lastCommit, 120)))
    .sort((a, b) => !!b.version - !!a.version || (b.rankStars ?? b.stars ?? 0) - (a.rankStars ?? a.stars ?? 0)).slice(0, 5);
  if (!list.length) return '';
  return `<div class="d-carries">Still active for this game: ${list.map((c) => `<a href="#p=${esc(c.id)}">${esc(c.project)}</a>${c.stars ? ` <small>★ ${fmtK(c.stars)}</small>` : ''}`).join(', ')}.<br><small>These are separate projects. ${esc(p.project)} hasn’t named any of them as its successor, as far as we know.</small></div>`;
}
function supersededBanner(p) {
  const find = (id) => state.all.find((x) => x.id === id || x.aliases?.includes(id));
  const parts = [endedBanner(p)];
  if (p.superseded) {
    const to = p.superseded.by && find(p.superseded.by);
    const text = {
      moved: 'This project is no longer the current one',
      fork: 'This is a smaller fork',
      'fork-took-over': 'Development moved to a fork',
      archived: 'This repo is archived',
      abandoned: 'This project was abandoned',
    }[p.superseded.why] ?? 'Superseded';
    parts.push(`<div class="d-moved">${esc(text)}${to ? `. Use <a href="#p=${esc(to.id)}">${esc(to.project)}</a> instead${to.version ? ` <span class="mono">${esc(to.version)}</span>` : ''}.` : safeUrl(p.superseded.to) ? `. It moved to ${out(p.superseded.to, p.superseded.to.replace(/^https?:\/\//, '').replace(/\/$/, ''))}.` : '.'}${p.notice ? `<br><small>In its own words: “${esc(p.notice)}”</small>` : ''}</div>`);
  }
  const carried = (p.carries ?? []).map(find).filter(Boolean);
  if (carried.length) parts.push(`<div class="d-carries">Continues ${carried.map((c) => `<a href="#p=${esc(c.id)}">${esc(c.project)}</a>${c.stars ? ` <small>★ ${fmtK(c.stars)}</small>` : ''}`).join(', ')}</div>`);
  parts.push(stillActive(p));
  return parts.join('');
}
function altsHtml(p) {
  const alts = (p.alts ?? []).map((id) => state.all.find((x) => x.id === id || x.aliases?.includes(id))).filter((x) => x && x.id !== p.id);
  const uniq = [...new Map(alts.map((a) => [a.id, a])).values()]
    .sort((a, b) => (!!a.superseded || DEAD.has(a.stage)) - (!!b.superseded || DEAD.has(b.stage)) || (b.rankStars ?? 0) - (a.rankStars ?? 0) || (b.released ?? '').localeCompare(a.released ?? ''));
  if (!uniq.length) return '';
  // Group by the copy you'd need: this project's version first, then the biggest groups.
  const groups = new Map();
  for (const a of uniq) groups.set(sourceOf(a), [...(groups.get(sourceOf(a)) ?? []), a]);
  const mine = sourceOf(p);
  const order = [...groups.keys()].sort((a, b) => (b === mine) - (a === mine) || groups.get(b).length - groups.get(a).length);
  const row = (a) => `
    <li class="${a.superseded || DEAD.has(a.stage) ? 'old' : ''}"><a href="#p=${esc(a.id)}" style="--c:${colorFor(a.console)}">
      ${safeUrl(a.icon) ? `<img src="${esc(a.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ph"></span>'}
      <span class="a-main"><b>${esc(a.project)}${a.superseded ? ' <em>superseded</em>' : DEAD.has(a.stage) ? ` <em>${esc(a.stage.toLowerCase())}</em>` : ''}</b><small>${(a.rankStars ?? 0) > 0 ? `★ ${fmtK(a.rankStars)} · ` : ''}${esc(a.method)}${(a.os ?? []).length ? ` · ${esc(a.os.join(', '))}` : ''}${a.games?.length ? ` · ${a.games.length} games` : ''}</small></span>
      <span class="a-ver">${a.version ? `<span class="mono">${esc(a.version)}</span>` : ''}<small>${a.released ? ago(a.released) : esc(a.stage)}</small></span>
    </a></li>`;
  return `<h3>Other ways to play this game <small>${uniq.length}</small></h3>` + order.map((src) => {
    const list = groups.get(src);
    const label = NO_COPY.has(src) ? `${src} projects` : `Built from the ${src} version${src === mine ? ' (same as this one)' : ''}`;
    return `<p class="d-alt-head" style="--c:${colorFor(src === 'Switch 2' ? 'Switch' : src)}">${esc(label)} <small>${list.length}</small></p><ul class="d-alts">${list.map(row).join('')}</ul>`;
  }).join('');
}

// Release notes come from a separate file so the main list stays small.
function mdLite(src) {
  const inline = (t) => esc(t)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, t2, u) => `<a href="${u}" target="_blank" rel="noopener">${t2}</a>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,:;!?]|$)/g, '$1<i>$2</i>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, pre, u) => `${pre}<a href="${u}" target="_blank" rel="noopener">${u.length > 60 ? u.slice(0, 57) + '…' : u}</a>`);
  // Release notes mix Markdown with raw HTML: keep HTML links as Markdown links, turn line breaks into
  // new lines, drop every other tag, then decode entities (&nbsp; &amp; &#39; ...) so they aren't shown raw.
  const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™', rarr: '→', larr: '←', middot: '·', bull: '•' };
  const text = src
    .replace(/<a\s[^>]*href=["']?(https?:[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi, (_, u, t) => { const label = t.replace(/<[^>]+>/g, '').trim(); return label ? `[${label}](${u})` : ''; })
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<h(\d)[^>]*>/gi, (_, n) => '\n' + '#'.repeat(Number(n)) + ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m));
  let html = '', inList = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${inline(li[1])}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { html += '<hr>'; continue; }
    const h = line.match(/^#{1,6}\s+(.*)$/);
    if (h) html += `<h4>${inline(h[1])}</h4>`;
    else if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
function notesHtml(p) {
  const text = p.relnotes;
  if (!text) return '';
  return `<div id="d-notes"><h3>What’s new in ${esc(p.version ?? 'the latest release')}</h3><div class="d-relnotes">${mdLite(text)}</div>${text.length > 700 ? '<button type="button" class="more-notes">Show all</button>' : ''}</div>`;
}

// The last refresh run, not the last data change: runs that find nothing new don't commit.
function showScrape(fallback) {
  const sc = $('#scraped');
  if (!sc) return;
  const put = (when, how) => {
    sc.innerHTML = `<i></i>Last scrape <b>${ago(when)}</b> · ${new Date(when).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    sc.title = `${how} Refreshes every few hours.`;
  };
  put(fallback, `Data last changed ${fallback}.`);
  fetch('https://api.github.com/repos/JOHNKIMBLE/recomp-tracker/actions/workflows/refresh.yml/runs?status=success&per_page=1')
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { const run = j?.workflow_runs?.[0]; if (run && run.updated_at > fallback) put(run.updated_at, `Last refresh run finished ${run.updated_at}; data last changed ${fallback}.`); })
    .catch(() => {});
}

// The game this project is for: whether it's the best way to play it, and the page comparing them all.
function gameLine(p) {
  const [title, ways] = (p.g && state.games[p.g]) || [];
  if (!title) return '';
  const url = `game/${esc(p.g)}/`;
  if (ways < 2) return `<p class="d-game"><a href="${url}">${esc(title)} page</a></p>`;
  return `<p class="d-game">${p.best ? `<b>Best pick for ${esc(title)}.</b> ${esc(p.bestWhy ?? '')} ` : ''}<a href="${url}">Compare all ${ways} ways to play</a></p>`;
}
// What the latest release contains. The names link to the release page, where the project explains them.
function filesHtml(p) {
  if (!p.files?.length || !safeUrl(p.releaseUrl)) return '';
  const size = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : b ? `${Math.max(1, Math.round(b / 1024))} KB` : '');
  return `<h3>Files in ${esc(p.version)}</h3><ul class="d-files">${p.files.map((f) => `<li class="${f.os && f.os === state.os ? 'on' : ''}"><a href="${esc(p.releaseUrl)}" target="_blank" rel="noopener">${esc(f.name)}</a><span>${esc(f.os ?? '')}</span><span class="mono">${size(f.size)}</span></li>`).join('')}</ul>`;
}
// Where each fact came from, and a way to correct it.
function sourcesHtml(p) {
  const via = SOURCE_NAMES[p.source] ?? 'RecompShelf', from = p.from ?? {};
  const at = forgeOf(p.url).name;
  const rows = [
    ['Listed by', via],
    ['Game name', from.game ?? via],
    ['Status', from.stage ? from.stage : p.stageGuess ? `estimated by RecompShelf: ${p.stageGuess}` : DEAD.has(p.stage) ? 'the repo no longer opens' : via],
    ['Version and date', p.version ? (p.versionFrom === 'tag' ? 'newest git tag, there is no release' : `latest release on ${/^Source/.test(at) ? 'the project’s own site' : at}`) : 'no release or tag found'],
    ['Runs on', p.os?.length ? (from.os === 'list' ? via : from.os ?? via) : p.noBuild ? 'there is no build to run yet' : 'not stated anywhere we looked'],
    (p.gfx?.length || p.kits?.length) && ['Graphics and tools', 'README, picked out automatically'],
    p.shots?.length && ['Screenshots', 'README'],
    p.facts?.length && ['Feature tags', 'README, picked out automatically'],
    needsLine(p) && ['What you need', p.needs ? from.needs ?? (p.rcpPage ? 'Recompendium' : via) : 'assumed from the original system'],
    p.coverFit === 'box' && ['Picture', 'box art from Wikipedia'],
  ].filter(Boolean);
  const title = `Mistake: ${p.project}`, body = `Project: ${p.project} (${p.game})\nPage: https://johnkimble.github.io/recomp-tracker/#p=${p.id}\nRepo: ${p.url ?? ''}\n\nWhat's wrong, and what should it say?\n\n`;
  return `<details class="d-from"><summary>Where this information comes from</summary><dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>
      <p class="d-src"><a href="https://github.com/JOHNKIMBLE/recomp-tracker/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}" target="_blank" rel="noopener">Report a mistake</a> <a href="#p=${esc(p.id)}">Link to this project</a></p>`;
}

async function openDetail(id) {
  const p = state.all.find((x) => x.id === id || x.aliases?.includes(id));
  if (!p) return;
  await loadDetail(p);
  const color = colorFor(p.console);
  const yt = ytId(p.video);
  const hero = yt
    ? `<div class="d-hero video"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="${esc(p.game)} video" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`
    : safeUrl(p.cover) ? `<div class="d-hero ${p.coverFit === 'cover' ? '' : 'fit'}" style="--bg:url('${esc(p.cover)}')"><img src="${esc(p.cover)}" alt="" referrerpolicy="no-referrer"></div>`
    : `<div class="d-hero gen-hero"><span>${esc(p.game)}</span></div>`;
  const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
  const link = (u, label, icon) => (safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${ICONS[icon] ?? ''}${esc(label)}</a>` : '');
  $('#detail-body').innerHTML = `
    ${hero}
    <div class="d-main" style="--c:${color}">
      <div class="d-tags"><button type="button" class="d-follow" data-id="${esc(p.id)}" aria-pressed="${isFollowed(p)}">${isFollowed(p) ? '★ Following' : '☆ Follow'}</button><span class="d-console">${esc(sourceOf(p))}</span><span>${esc(p.method)}</span><span class="pill st-${esc(p.stage.replace(/\s+/g, '-'))}"><span class="led"></span>${esc(stageLabel(p))}</span>${p.ai ? '<span class="ai">AI-assisted</span>' : ''}${p.archived ? '<span>archived</span>' : ''}${p.abandoned ? '<span>abandoned</span>' : ''}${p.inLauncher ? '<span class="rl" title="Installable from RecompLauncher">in RecompLauncher</span>' : ''}</div>
      ${supersededBanner(p)}
      <h2>${esc(p.game)}</h2>
      <p class="d-proj">${safeUrl(p.icon) ? `<img src="${esc(p.icon)}" alt="" referrerpolicy="no-referrer">` : ''}${esc(p.project)}${p.url ? ` <span>· ${esc(host(p.url))}</span>` : ''}</p>
      ${gameLine(p)}
      ${p.note ? `<p class="d-note">${esc(p.note)}</p>` : ''}
      ${p.facts?.length ? `<p class="facts" title="Mentioned in the project’s README">${p.facts.map((f) => `<span>${esc(f)}</span>`).join('')}</p>` : ''}
      ${needsLine(p) ? `<div class="d-needs"><b>What you need</b><p>${esc(needsLine(p))}</p>${p.copies?.length ? `<p class="d-copies">Game versions named in the README: <span class="mono">${p.copies.map(esc).join(', ')}</span></p>` : ''}</div>` : ''}
      ${p.games?.length ? `<h3>${p.games.length} games in this project</h3><ul class="d-games">${p.games.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
      <dl class="d-facts">
        ${row('Latest', p.version ? `<span class="mono">${esc(p.version)}</span>${p.prerelease ? ' <small>(pre-release)</small>' : ''}${p.versionFrom === 'tag' ? ' <small>(git tag)</small>' : ''}` : p.lastVersion ? `<span class="mono">${esc(lastVersion(p.lastVersion))}</span> <small>last known, no longer available there</small>` : DEAD.has(p.stage) ? '' : 'no release yet')}
        ${row('Went away', p.ended?.down?.on ?? p.ended?.since ? fmtDate(p.ended.down?.on ?? p.ended.since) : '')}
        ${row('Stars then', p.stars == null && p.last?.stars ? `★ ${p.last.stars.toLocaleString()}` : '')}
        ${row('Released', p.released ? `${fmtDate(p.released)} <small>${ago(p.released)}</small>` : '')}
        ${row('Last commit', p.lastCommit ? `${fmtDate(p.lastCommit)} <small>${ago(p.lastCommit)}</small>` : '')}
        ${row('Stars', p.stars != null ? `★ ${p.stars.toLocaleString()}` : '')}
        ${row('Status', `${esc(stageLabel(p))}${p.stageGuess ? ` <small>estimated: ${esc(p.stageGuess)}</small>` : ''}`)}
        ${row('Runs on', osText(p))}
        ${row('Graphics', p.gfx?.length ? p.gfx.join(', ') : '')}
        ${row('Tools and libraries', p.kits?.length ? p.kits.map(esc).join(', ') : '')}
        ${row('Replaces', p.replaces?.length ? esc(p.replaces.join(', ')) : '')}
        ${row('Decompiled', p.progress != null ? `${p.progress.toFixed(1)}% <small><a href="${esc(p.progressUrl ?? 'https://decomp.dev')}" target="_blank" rel="noopener">decomp.dev</a></small>` : '')}
        ${row('Downloads', p.downloads ? `${p.downloads.toLocaleString()} <small>this release</small>` : '')}
        ${row('Releases', p.releases > 1 ? p.releases.toLocaleString() : '')}
        ${row('Open issues', p.openIssues ? p.openIssues.toLocaleString() : '')}
        ${row('First release', p.firstRelease ? `${fmtDate(p.firstRelease)} <small>on ${forgeOf(p.url).name.replace(/^Source.*/, 'their own site')}</small>` : '')}
        ${row('Started', p.created ? `${fmtDate(p.created)} <small>${ago(p.created)}</small>` : '')}
        ${row('Language', p.language ? esc(p.language) : '')}
        ${row('License', p.license ? esc(p.license) : '')}
      </dl>
      ${p.shots?.length ? `<h3>Screenshots</h3><div class="d-shots">${p.shots.filter(safeUrl).map((s) => `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="Screenshot from the project’s README" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>`).join('')}</div>` : ''}
      <h3>Links</h3>
      <div class="links big">
        ${link(p.releaseUrl, p.stage === 'Source only' ? `Release page (${p.version ?? ''})` : `Download ${p.version ?? ''}`, 'dl').replace('<a ', '<a class="dl" ')}
        ${link(p.url, forgeOf(p.url).name, forgeOf(p.url).icon)}
        ${p.homepage && p.homepage !== p.url ? link(p.homepage, host(p.homepage) || 'Website', 'web') : ''}
        ${link(p.docs, 'Docs', 'docs')}
        ${link(p.video ?? p.trailer, 'Video', 'play')}
        ${link(p.wiki, 'Wikipedia', 'wiki')}
        ${link(p.rcpPage, 'Recompendium', 'docs')}
        ${link(p.issues, 'Issues', 'code')}
        ${p.releases > 1 ? link(p.releaseUrl?.match(/^(.*?\/releases)\//)?.[1], 'All releases', 'dl') : ''}
      </div>
      ${p.community?.length ? `<h3>Community</h3><div class="links big">${p.community.map((c) => link(c.url, c.label, 'web')).join('')}</div>` : ''}
      ${filesHtml(p)}
      ${notesHtml(p)}
      ${altsHtml(p)}
      ${p.mods?.length ? `<h3>Mods &amp; community</h3><div class="links big">${p.mods.map((m) => link(m.url, m.label, 'mods')).join('')}</div>` : ''}
      <h3>Find out more</h3>
      <div class="links big">
        ${link(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(p.game.replace(/\s*\(.*$/, ''))}`, 'PCGamingWiki', 'wiki')}
        ${link(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${p.project} ${p.game.replace(/\s*\(.*$/, '')} gameplay`)}`, 'Gameplay videos', 'play')}
        ${p.kind === 'port' ? link(`https://www.reddit.com/search/?q=${encodeURIComponent(`"${p.project}"`)}`, 'Reddit threads', 'web') : ''}
        ${/github\.com\/[^/]+/.test(p.url ?? '') ? link(p.url.match(/https:\/\/github\.com\/[^/]+/)[0], `More by ${p.url.split('/')[3]}`, 'github') : ''}
      </div>
      ${sourcesHtml(p)}
    </div>`;
  history.replaceState(null, '', `#p=${encodeURIComponent(p.id)}`);
  $('.more-notes')?.addEventListener('click', (e) => { $('.d-relnotes').classList.add('open'); e.target.remove(); });
  if (hasUpdate(p)) { markSeen(p); renderNav(); document.querySelector(`.case[data-id="${CSS.escape(p.id)}"]`)?.classList.remove('updated'); }
  const d = $('#detail');
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

main().catch((e) => { $('#count').textContent = `Could not load data/index.json: ${e.message}`; });

// A picture that won't load is taken out rather than left as a broken icon (cards handle their own covers).
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img?.tagName !== 'IMG' || !img.closest('dialog')) return;
  (img.closest('.d-shots a') ?? img).remove();
}, true);
