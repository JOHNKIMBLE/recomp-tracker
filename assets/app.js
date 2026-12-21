const $ = (s, el = document) => el.querySelector(s);
const STAGE_ORDER = ['Working', 'Beta', 'Early', 'Unconfirmed', 'Offline', 'Taken down'];
const DEAD = new Set(['Offline', 'Taken down']);
const DAY = 86400000;

// One color per platform, loosely after each console's own hardware/branding.
const CONSOLE_COLORS = {
  'N64': '#f2c23a', 'GameCube': '#7b6cf6', 'Wii': '#9fe3ff', 'Wii U': '#18a8e0', 'Switch': '#ff3c3c',
  'PS1': '#c9c3b8', 'PS2': '#3a5bd9', 'PS3': '#9aa3ad', 'PS4': '#2f6fe0', 'PSP': '#e070c8',
  'Xbox': '#2fbf4a', 'Xbox 360': '#9be15d', 'Xbox Series': '#1fd16b', 'Other': '#ff9f5a',
};
const colorFor = (c) => CONSOLE_COLORS[c] ?? '#c0b6a8';
function isDark(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 150;
}

const ICONS = {
  github: '<svg viewBox="0 0 16 16"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>',
  code: '<svg viewBox="0 0 16 16"><path d="M5.7 3.3 1 8l4.7 4.7 1-1L3 8l3.7-3.7-1-1Zm4.6 0-1 1L13 8l-3.7 3.7 1 1L15 8l-4.7-4.7Z"/></svg>',
  web: '<svg viewBox="0 0 16 16"><path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0Zm5.9 7h-2.5a12 12 0 0 0-1.1-4.9A6 6 0 0 1 13.9 7ZM8 2c.7.9 1.4 2.6 1.5 5h-3C6.6 4.6 7.3 2.9 8 2ZM5.7 2.1A12 12 0 0 0 4.6 7H2.1a6 6 0 0 1 3.6-4.9ZM2.1 9h2.5c.1 1.9.5 3.6 1.1 4.9A6 6 0 0 1 2.1 9ZM8 14c-.7-.9-1.4-2.6-1.5-5h3c-.1 2.4-.8 4.1-1.5 5Zm2.3-.1c.6-1.3 1-3 1.1-4.9h2.5a6 6 0 0 1-3.6 4.9Z"/></svg>',
  docs: '<svg viewBox="0 0 16 16"><path d="M2 1h8l4 4v10H2V1Zm2 2v10h8V6H9V3H4Zm1 5h6v1.5H5V8Zm0 2.5h6V12H5v-1.5Z"/></svg>',
  dl: '<svg viewBox="0 0 16 16"><path d="M7 1h2v7.6l2.6-2.6L13 7.4 8 12.4 3 7.4 4.4 6 7 8.6V1ZM2 13h12v2H2v-2Z"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u ?? '') ? u : null);
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
function ago(iso) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - Date.parse(iso)) / DAY);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d}d ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${(d / 365).toFixed(1)}y ago`;
}
const isFresh = (p) => p.released && Date.now() - Date.parse(p.released) < 7 * DAY;

const state = { all: [], console: '', view: localStorage.getItem('view') || 'shelf' };

/* ---------------- split-flap board ---------------- */
const FLAP_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-';
function flap(text, len, cls = '') {
  const t = text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').padEnd(len).slice(0, len);
  return `<span class="flap ${cls}">${[...t].map((ch) => `<i data-ch="${esc(ch)}">${esc(ch)}</i>`).join('')}</span>`;
}
function renderBoard() {
  const latest = state.all.filter((p) => p.released && !DEAD.has(p.stage)).sort((a, b) => b.released.localeCompare(a.released)).slice(0, 7);
  $('#board').innerHTML = latest.map((p) => {
    const d = new Date(p.released);
    const date = `${d.toLocaleString('en', { month: 'short' })} ${String(d.getDate()).padStart(2, '0')}`;
    const href = safeUrl(p.releaseUrl) ?? safeUrl(p.url) ?? '#';
    return `<li><a class="board-row" href="${esc(href)}" target="_blank" rel="noopener" title="${esc(p.game)} — ${esc(p.project)}">
      ${flap(p.game, 40)}${flap(p.version ?? '', 12, 'v')}${flap(date, 6)}${flap(p.stage, 7, `s-${p.stage}`)}</a></li>`;
  }).join('');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
function tickClock() {
  $('#clock').textContent = new Date().toLocaleString('en', { weekday: 'short', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }).toUpperCase();
}

/* ---------------- counters + chips ---------------- */
function renderCounters() {
  const live = state.all.filter((p) => !DEAD.has(p.stage));
  const tiles = [
    ['Projects', live.length],
    ['Playable', live.filter((p) => p.stage === 'Working').length],
    ['This week', state.all.filter(isFresh).length, 'hot'],
  ];
  $('#counters').innerHTML = tiles.map(([l, n, c]) => `<div><dt>${l}</dt><dd class="${c ?? ''}" data-n="${n}">0</dd></div>`).join('');
  for (const dd of document.querySelectorAll('#counters dd')) {
    const n = +dd.dataset.n, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 900); dd.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}
function renderChips() {
  const counts = new Map();
  for (const p of state.all) counts.set(p.console, (counts.get(p.console) ?? 0) + 1);
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  $('#consoles').innerHTML =
    `<button type="button" class="chip" data-console="" style="--c:var(--amber)" aria-pressed="${!state.console}">All <small>${state.all.length}</small></button>` +
    list.map(([c, n]) => `<button type="button" class="chip" data-console="${esc(c)}" style="--c:${colorFor(c)}" aria-pressed="${state.console === c}">${esc(c)} <small>${n}</small></button>`).join('');
}

/* ---------------- shelf ---------------- */
function linksFor(p) {
  const out = [];
  const repo = safeUrl(p.url);
  if (repo) out.push(`<a href="${esc(repo)}" target="_blank" rel="noopener">${/github\.com/.test(repo) ? ICONS.github + 'GitHub' : ICONS.code + 'Source'}</a>`);
  const home = safeUrl(p.homepage);
  if (home && home !== repo) out.push(`<a href="${esc(home)}" target="_blank" rel="noopener">${ICONS.web}Website</a>`);
  if (safeUrl(p.docs)) out.push(`<a href="${esc(p.docs)}" target="_blank" rel="noopener">${ICONS.docs}Docs</a>`);
  if (safeUrl(p.releaseUrl)) out.push(`<a class="dl" href="${esc(p.releaseUrl)}" target="_blank" rel="noopener">${ICONS.dl}Download</a>`);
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
  $('.spine-console', el).textContent = p.console;
  $('.spine-method', el).textContent = p.method;

  const art = $('.art', el);
  art.href = safeUrl(p.homepage) ?? safeUrl(p.url) ?? '#';
  art.setAttribute('aria-label', `${p.game} — ${p.project}`);
  $('.gen', el).dataset.mark = p.console;
  $('.gen-title', el).textContent = p.game;
  const img = $('.art img', el);
  if (safeUrl(p.cover)) {
    if (p.coverFit === 'logo') art.classList.add('logo');
    img.addEventListener('load', () => img.classList.add('in'), { once: true });
    img.addEventListener('error', () => { img.remove(); art.classList.remove('logo'); }, { once: true });
    img.src = p.cover;
  } else img.remove();

  const st = $('.sticker', el);
  if (p.version) { st.textContent = p.version; st.title = p.versionFrom === 'tag' ? 'Newest git tag (no release)' : 'Latest release'; if (p.prerelease) st.classList.add('pre'); }
  else { st.textContent = 'no release'; st.classList.add('none'); }
  if (isFresh(p)) $('.fresh', el).hidden = false;

  $('.title', el).textContent = p.game;
  $('.proj', el).textContent = p.project + (p.stars ? `  ★ ${p.stars >= 1000 ? (p.stars / 1000).toFixed(1) + 'k' : p.stars}` : '');
  const ico = $('.ico', el);
  if (safeUrl(p.icon)) {
    ico.addEventListener('load', () => ico.classList.add('in'), { once: true });
    ico.addEventListener('error', () => ico.remove(), { once: true });
    ico.src = p.icon;
  } else ico.remove();

  const note = $('.note', el);
  if (p.note) { note.textContent = p.note; note.title = 'Click to expand'; } else note.remove();
  $('.stage', el).textContent = p.stage + (p.archived ? ' · archived' : '');
  const when = $('.when', el);
  if (p.released) { when.textContent = `${fmtDate(p.released)} · ${ago(p.released)}`; when.title = p.released; }
  else if (p.lastCommit) when.textContent = `updated ${ago(p.lastCommit)}`;
  $('.links', el).innerHTML = linksFor(p);
  return el;
}

function filtered() {
  const q = $('#q').value.trim().toLowerCase();
  const method = $('#f-method').value, stage = $('#f-stage').value, age = $('#f-age').value, live = $('#f-live').checked;
  const now = Date.now();
  return state.all.filter((p) => {
    if (live && DEAD.has(p.stage) && !stage) return false;
    if (state.console && p.console !== state.console) return false;
    if (method && p.method !== method) return false;
    if (stage && p.stage !== stage) return false;
    if (age === 'none' && p.released) return false;
    if (age && age !== 'none' && (!p.released || now - Date.parse(p.released) > +age * DAY)) return false;
    if (q && !p._search.includes(q)) return false;
    return true;
  });
}
const SORTS = {
  released: (a, b) => (b.released ?? '').localeCompare(a.released ?? '') || (b.lastCommit ?? '').localeCompare(a.lastCommit ?? ''),
  game: (a, b) => a.game.localeCompare(b.game),
  stars: (a, b) => (b.stars ?? -1) - (a.stars ?? -1),
  stage: (a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || (b.released ?? '').localeCompare(a.released ?? ''),
};

function render() {
  const list = filtered().sort((a, b) => SORTS[$('#sort').value](a, b) || a.game.localeCompare(b.game));
  const shelf = $('#shelf');
  shelf.className = `shelf ${state.view === 'list' ? 'list' : ''}`;
  shelf.replaceChildren(...list.map(card));
  $('#empty').hidden = list.length > 0;
  $('#count').textContent = `${list.length} of ${state.all.length} on the shelf`;
  for (const b of document.querySelectorAll('.chip')) b.setAttribute('aria-pressed', String(b.dataset.console === state.console));
  for (const b of document.querySelectorAll('.view button')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
  writeUrl();
}

/* ---------------- URL state ---------------- */
function readUrl() {
  const p = new URLSearchParams(location.hash.slice(1));
  $('#q').value = p.get('q') ?? '';
  state.console = p.get('console') ?? '';
  $('#f-method').value = p.get('method') ?? '';
  $('#f-stage').value = p.get('stage') ?? '';
  $('#f-age').value = p.get('age') ?? '';
  $('#sort').value = SORTS[p.get('sort')] ? p.get('sort') : 'released';
  $('#f-live').checked = p.get('all') !== '1';
}
function writeUrl() {
  const p = new URLSearchParams();
  const set = (k, v) => v && p.set(k, v);
  set('q', $('#q').value.trim());
  set('console', state.console);
  set('method', $('#f-method').value);
  set('stage', $('#f-stage').value);
  set('age', $('#f-age').value);
  if ($('#sort').value !== 'released') p.set('sort', $('#sort').value);
  if (!$('#f-live').checked) p.set('all', '1');
  history.replaceState(null, '', p.toString() ? `#${p}` : location.pathname + location.search);
}

async function main() {
  const data = await (await fetch('data/projects.json', { cache: 'no-cache' })).json();
  state.all = data.projects.map((p) => ({ ...p, _search: [p.game, p.project, p.console, p.method, p.note, p.version].join(' ').toLowerCase() }));
  const uniq = (k) => [...new Set(state.all.map((p) => p[k]))];
  for (const m of uniq('method').sort()) $('#f-method').append(new Option(m, m));
  for (const s of STAGE_ORDER.filter((s) => uniq('stage').includes(s))) $('#f-stage').append(new Option(s, s));
  $('#gen').textContent = `Last refreshed ${fmtDate(data.generated)} (${ago(data.generated)}).`;

  readUrl();
  renderCounters();
  renderChips();
  renderBoard();
  tickClock(); setInterval(tickClock, 30000);

  let t;
  $('#q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 140); });
  for (const id of ['#f-method', '#f-stage', '#f-age', '#f-live', '#sort']) $(id).addEventListener('change', render);
  $('#consoles').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.console = state.console === b.dataset.console ? '' : b.dataset.console;
    render();
  });
  $('.view').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.view = b.dataset.view;
    localStorage.setItem('view', state.view);
    render();
  });
  $('#shelf').addEventListener('click', (e) => e.target.closest('.note')?.classList.toggle('open'));
  window.addEventListener('hashchange', () => { readUrl(); render(); });
  render();
}

main().catch((e) => { $('#count').textContent = `Could not load data/projects.json: ${e.message}`; });
