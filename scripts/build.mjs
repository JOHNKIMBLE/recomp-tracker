#!/usr/bin/env node
// Builds data/projects.json: the catalog of recompilation projects plus each one's latest
// version and release date.
//
//   catalog  = community list (CC BY 4.0, wangxiaoxiang5599/recompiled-games-list)
//            + data/extras.json (projects we add ourselves)
//            + data/overrides.json (per-id fixes: homepage, docs, releaseRepo, hidden...)
//   releases = GitHub GraphQL (batched), Gitea/Forgejo and GitLab REST for off-GitHub hosts.
//
// Needs GITHUB_TOKEN (Actions provides one; locally: GITHUB_TOKEN=$(gh auth token) node scripts/build.mjs).
// SEED_FILE=path reads a local copy of the seed list instead of downloading it.
import { readFileSync, writeFileSync } from 'node:fs';

const SEED_URL = 'https://raw.githubusercontent.com/wangxiaoxiang5599/recompiled-games-list/main/data/recompiled-games.json';
const TOKEN = process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error('GITHUB_TOKEN is required');
const UA = { 'user-agent': 'recomp-tracker-build' };

const safeHttps = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw Object.assign(new Error(`${url}: HTTP ${res.status}`), { status: res.status });
  return res.json();
}

// ---------- catalog ----------
const seed = process.env.SEED_FILE ? readJson(process.env.SEED_FILE) : await getJson(SEED_URL);
if (!Array.isArray(seed) || seed.length < 50) throw new Error('seed list looks wrong; refusing to overwrite');
const extras = readJson('data/extras.json');
const overrides = readJson('data/overrides.json');

const byId = new Map();
for (const r of seed) byId.set(r.id, { ...r, source: 'seed' });
for (const r of extras) byId.set(r.id, { ...byId.get(r.id), ...r, source: 'extra' });
for (const [id, o] of Object.entries(overrides)) if (byId.has(id)) byId.set(id, { ...byId.get(id), ...o });
const rows = [...byId.values()].filter((r) => !r.hidden);

// ---------- where to look for releases ----------
function parseRepo(url) {
  if (!url) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const [owner, name] = u.pathname.replace(/^\/+/, '').replace(/\.git$/, '').split('/');
  if (!owner || !name) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'github.com') return { kind: 'github', owner, name };
  if (host === 'gitlab.com') return { kind: 'gitlab', host, path: u.pathname.replace(/^\/+|\/+$|\.git$/g, '').split('/-/')[0] };
  return { kind: 'gitea', host, owner, name }; // Gitea/Forgejo/Codeberg; probed, ignored if it isn't one
}

// ---------- images ----------
// First real picture in a README: screenshots/GIFs become the cover, logos get shown on a backdrop.
// Badges, sponsor buttons and stat widgets are skipped.
const JUNK_IMG = /shields\.io|badgen|badge|\/workflows\/|actions\/workflow|travis-ci|codecov|discord(app)?\.com\/api|ko-fi|buymeacoffee|patreon|paypal|liberapay|opencollective|star-history|contrib\.rocks|visitor|hits\.|komarev|readme-stats|vercel\.app\/api|repobeats|forthebadge|\.svg(\?|#|$)/i;
const LOGO_IMG = /logo|icon|banner-small|emblem/i;

function readmeImages(text, rawBase) {
  const found = { shot: null, logo: null };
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
    return { ogImage: meta('og:image') ?? meta('twitter:image') ?? meta('twitter:image:src'), icon };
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
  nameWithOwner url homepageUrl isArchived pushedAt stargazerCount
  openGraphImageUrl usesCustomOpenGraphImage owner { avatarUrl }
  defaultBranchRef { name }
  readmeA: object(expression: "HEAD:README.md") { ... on Blob { text } }
  readmeB: object(expression: "HEAD:readme.md") { ... on Blob { text } }
  latestRelease { tagName name publishedAt url }
  releases(first: 1, orderBy: {field: CREATED_AT, direction: DESC}) { nodes { tagName name publishedAt url isPrerelease } }
  refs(refPrefix: "refs/tags/", first: 1, orderBy: {field: TAG_COMMIT_DATE, direction: DESC}) {
    nodes { name target { ... on Commit { committedDate } ... on Tag { tagger { date } target { ... on Commit { committedDate } } } } }
  }`;

async function githubBatch(repos) {
  const q = 'query {' + repos.map((r, i) => `r${i}: repository(owner: ${JSON.stringify(r.owner)}, name: ${JSON.stringify(r.name)}) {${GH_FIELDS}}`).join('\n') + '}';
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { ...UA, authorization: `bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: q }),
    });
    if (res.ok) {
      const body = await res.json();
      const errs = new Map((body.errors ?? []).map((e) => [e.path?.[0], e]));
      return repos.map((_, i) => ({ data: body.data?.[`r${i}`] ?? null, error: errs.get(`r${i}`) ?? null }));
    }
    if (attempt >= 3) throw new Error(`GitHub GraphQL HTTP ${res.status}: ${await res.text()}`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
}

function fromGithub(d, error) {
  if (!d) {
    const msg = String(error?.message ?? '');
    return { repoState: /block|dmca|unavailable/i.test(msg) ? 'blocked' : 'missing', repoError: msg.slice(0, 160) };
  }
  const [owner, name] = d.nameWithOwner.split('/');
  const readme = readmeImages(d.readmeA?.text ?? d.readmeB?.text ?? '', `https://raw.githubusercontent.com/${owner}/${name}/${d.defaultBranchRef?.name ?? 'HEAD'}/`);
  const out = {
    homepage: d.homepageUrl && !/github\.com\//i.test(d.homepageUrl) ? d.homepageUrl : null,
    archived: d.isArchived, lastCommit: d.pushedAt, stars: d.stargazerCount, repoState: 'ok',
    ogImage: d.usesCustomOpenGraphImage ? d.openGraphImageUrl : null,
    readmeShot: readme.shot, readmeLogo: readme.logo,
    avatar: d.owner?.avatarUrl ? `${d.owner.avatarUrl}${d.owner.avatarUrl.includes('?') ? '&' : '?'}s=64` : null,
  };
  const rel = d.latestRelease ?? d.releases.nodes[0];
  if (rel) {
    return { ...out, version: rel.tagName || rel.name, released: rel.publishedAt, releaseUrl: rel.url, prerelease: !d.latestRelease, versionFrom: 'release' };
  }
  const tag = d.refs.nodes[0];
  if (tag) {
    const t = tag.target;
    return { ...out, version: tag.name, released: t?.committedDate ?? t?.tagger?.date ?? t?.target?.committedDate ?? null, releaseUrl: `${d.url}/releases/tag/${encodeURIComponent(tag.name)}`, versionFrom: 'tag' };
  }
  return out;
}

// ---------- Gitea / Forgejo / Codeberg ----------
async function fromGitea({ host, owner, name }) {
  const base = `https://${host}/api/v1/repos/${owner}/${name}`;
  try {
    const repo = await getJson(base);
    const out = { homepage: repo.website || null, archived: repo.archived, lastCommit: repo.updated_at, stars: repo.stars_count, repoState: 'ok', avatar: repo.owner?.avatar_url ?? null };
    const text = await fetch(`${base}/raw/README.md`, { headers: UA, signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
    Object.assign(out, (({ shot, logo }) => ({ readmeShot: shot, readmeLogo: logo }))(readmeImages(text, `${repo.html_url}/raw/branch/${repo.default_branch}/`)));
    const rels = await getJson(`${base}/releases?limit=1`).catch(() => []);
    const rel = rels[0];
    if (rel) return { ...out, version: rel.tag_name || rel.name, released: rel.published_at, releaseUrl: rel.html_url, prerelease: rel.prerelease, versionFrom: 'release' };
    return out;
  } catch (e) {
    return { repoState: e.status === 404 ? 'missing' : 'unknown' };
  }
}

// ---------- GitLab ----------
async function fromGitlab({ host, path }) {
  const base = `https://${host}/api/v4/projects/${encodeURIComponent(path)}`;
  try {
    const repo = await getJson(base);
    const out = { archived: repo.archived, lastCommit: repo.last_activity_at, stars: repo.star_count, repoState: 'ok' };
    const rels = await getJson(`${base}/releases?per_page=1`).catch(() => []);
    if (rels[0]) return { ...out, version: rels[0].tag_name, released: rels[0].released_at, releaseUrl: rels[0]._links?.self ?? `${repo.web_url}/-/releases`, versionFrom: 'release' };
    const tags = await getJson(`${base}/repository/tags?per_page=1`).catch(() => []);
    if (tags[0]) return { ...out, version: tags[0].name, released: tags[0].commit?.committed_date, releaseUrl: `${repo.web_url}/-/tags/${tags[0].name}`, versionFrom: 'tag' };
    return out;
  } catch (e) {
    return { repoState: e.status === 404 ? 'missing' : 'unknown' };
  }
}

// ---------- resolve ----------
const targets = rows.map((r) => parseRepo(r.releaseRepo || r.url));
const info = new Array(rows.length).fill(null);

const ghIdx = targets.map((t, i) => (t?.kind === 'github' ? i : -1)).filter((i) => i >= 0);
for (let s = 0; s < ghIdx.length; s += 20) {
  const chunk = ghIdx.slice(s, s + 20);
  const res = await githubBatch(chunk.map((i) => targets[i]));
  chunk.forEach((i, k) => (info[i] = fromGithub(res[k].data, res[k].error)));
  process.stdout.write(`github ${Math.min(s + 20, ghIdx.length)}/${ghIdx.length}\r`);
}
console.log();
for (let i = 0; i < rows.length; i++) {
  const t = targets[i];
  if (t?.kind === 'gitea') info[i] = await fromGitea(t);
  else if (t?.kind === 'gitlab') info[i] = await fromGitlab(t);
}

// The project's own website: its og:image and favicon.
const homepages = rows.map((r, i) => safeHttps(r.homepage ?? info[i]?.homepage));
const site = new Array(rows.length).fill(null);
await pool([...homepages.keys()].filter((i) => homepages[i]), 8, async (i) => { site[i] = await scrapeHomepage(homepages[i]); });
console.log(`scraped ${site.filter(Boolean).length} homepages`);

function pickCover(r, x, w) {
  if (r.cover) return [r.cover, r.coverFit ?? 'cover'];
  if (x.ogImage) return [x.ogImage, 'cover'];
  if (w?.ogImage) return [w.ogImage, 'cover'];
  if (x.readmeShot) return [x.readmeShot, 'cover'];
  if (x.readmeLogo) return [x.readmeLogo, 'logo'];
  return [null, null];
}

const out = rows.map((r, i) => {
  const x = info[i] ?? {};
  const [cover, coverFit] = pickCover(r, x, site[i]);
  return {
    id: r.id,
    game: r.game,
    console: r.console,
    project: r.project,
    url: r.url,
    homepage: r.homepage ?? x.homepage ?? null, // our own value wins over the repo's
    docs: r.docs ?? null,
    cover, coverFit,
    icon: r.icon ?? site[i]?.icon ?? x.avatar ?? null,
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
  };
});

out.sort((a, b) => (b.released ?? '').localeCompare(a.released ?? '') || a.game.localeCompare(b.game));
const generated = new Date().toISOString();
writeFileSync('data/projects.json', JSON.stringify({ generated, count: out.length, projects: out }, null, 1) + '\n');

const n = (f) => out.filter(f).length;
console.log(`${out.length} projects: ${n((p) => p.version)} with a version, ${n((p) => p.versionFrom === 'tag')} from tags only, ${n((p) => p.repoState === 'blocked')} blocked, ${n((p) => p.repoState === 'missing')} missing, ${n((p) => p.homepage)} with a homepage`);
