// data/index.json: the slim list the shelf, home rows and filters load up front.
import { writeFileSync } from 'node:fs';

export const SLIM = ['id', 'game', 'console', 'project', 'url', 'homepage', 'docs', 'cover', 'coverFit', 'icon', 'kind', 'method', 'stage', 'stageGuess', 'os',
  'version', 'released', 'releaseUrl', 'prerelease', 'lastCommit', 'stars', 'rankStars', 'ai', 'archived', 'superseded', 'playableSince', 'games', 'aliases', 'note', 'mods', 'replaces', 'progress',
  'g', 'best', 'score', 'facts', 'gfx', 'mb', 'downloads', 'noBuild', 'lastVersion'];
const empty = (v) => v == null || v === false || v === '' || (Array.isArray(v) && !v.length) || (v?.constructor === Object && !Object.keys(v).length);
const short = (t, n) => (t && t.length > n ? t.slice(0, t.lastIndexOf(' ', n) > n * 0.6 ? t.lastIndexOf(' ', n) : n) + '…' : t);

export function writeIndex(out, generated, ranked) {
  const slim = out.map((p) => {
    const o = {};
    for (const k of SLIM) if (!empty(p[k])) o[k] = p[k];
    if (o.note) o.note = short(o.note, 160);
    if (o.mods) o.mods = o.mods.slice(0, 1);
    if (o.stageGuess) o.stageGuess = 1; // the reason is in the detail file
    if (o.rankStars === o.stars) delete o.rankStars;
    if (o.lastCommit) o.lastCommit = o.lastCommit.slice(0, 10);
    return o;
  });
  // game page -> [title, projects still going], for "12 ways to play" on the cards
  const games = Object.fromEntries(ranked.games.map((g) => [g.slug, [g.title, g.live.length]]));
  writeFileSync('data/index.json', `{"generated":${JSON.stringify(generated)},\n${JSON.stringify({ count: slim.length, games, projects: slim }).slice(1)}\n`);
}
