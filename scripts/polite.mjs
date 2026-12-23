// Requests to code hosts other than GitHub: one at a time per site with a pause between, and no more
// requests to a site once it says "too many" for longer than a minute. Callers keep last run's data then.
const UA = { 'user-agent': 'recomp-tracker (https://johnkimble.github.io/recomp-tracker/)' };
const GAP = { 'gitlab.com': 1500, 'codeberg.org': 1500 }; // ms between requests
const failed = {}, next = {}, closed = new Set((process.env.SKIP_HOSTS ?? '').split(',').filter(Boolean)); // SKIP_HOSTS=gitlab.com leaves a site out of a test run
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const refused = (host) => Object.assign(new Error(`${host} is not taking requests`), { status: 429 });

export async function politeGet(url, { text = false, headers = {}, body } = {}) {
  const host = new URL(url).hostname;
  for (let tries = 0; ; tries++) {
    const at = Math.max(next[host] ?? 0, Date.now());
    next[host] = at + (GAP[host] ?? 200);
    await sleep(Math.max(0, at - Date.now()));
    if (closed.has(host)) throw refused(host);
    let r;
    try { r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(20000), ...(body && { method: 'POST', body }) }); } catch (e) { // no answer at all: twice is enough
      if ((failed[host] = (failed[host] ?? 0) + 1) >= 2) closed.add(host);
      throw e;
    }
    if (r.status === 429) {
      const wait = Number(r.headers.get('retry-after')) || 0;
      if (tries || !wait || wait > 60) {
        if (!closed.has(host)) console.warn(`${host} said "too many requests"${wait ? ` for ${Math.round(wait / 60)} min` : ''}; leaving it alone for this run`);
        closed.add(host);
        throw refused(host);
      }
      next[host] = Date.now() + wait * 1000 + 500;
      continue;
    }
    if (!r.ok) throw Object.assign(new Error(`${url}: HTTP ${r.status}`), { status: r.status });
    if (!text) return r.json();
    return /text\/html/.test(r.headers.get('content-type') ?? '') && !headers.accept ? '' : r.text();
  }
}
export const isClosed = (host) => closed.has(host);

// GitLab's GraphQL answers for up to 100 projects at once; its REST API would need several requests for each.
// `args` picks them: `search: "x"`, `topics: ["x"]` or `fullPaths: [...]`.
const LIST_FIELDS = `fullPath webUrl name description starCount archived createdAt lastActivityAt topics avatarUrl openIssuesCount
  languages { name } releases(first: 1) { count } repository { empty rootRef }`;
const FULL_FIELDS = `fullPath webUrl name description starCount archived createdAt lastActivityAt topics avatarUrl issuesEnabled openIssuesCount
  languages { name }
  releases(first: 1, sort: RELEASED_AT_DESC) { count nodes { tagName releasedAt description links { selfUrl } assets { links { nodes { name } } } } }
  oldest: releases(first: 1, sort: RELEASED_AT_ASC) { nodes { releasedAt } }
  repository { rootRef tree { blobs(first: 100) { nodes { name } } trees(first: 100) { nodes { name } } }
    blobs(paths: ["README.md", "readme.md", "Readme.md", "README.rst", "README.txt", "README", "docs/README.md"]) { nodes { rawTextBlob } } }`;
export async function gitlabProjects(host, args, { full = false } = {}) {
  const j = await politeGet(`https://${host}/api/graphql`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{ projects(${args}) { pageInfo { hasNextPage endCursor } nodes { ${full ? FULL_FIELDS : LIST_FIELDS} } } }` }) });
  if (!j.data?.projects) throw new Error(`${host}: ${j.errors?.[0]?.message ?? 'no answer'}`);
  return { nodes: j.data.projects.nodes, next: j.data.projects.pageInfo.hasNextPage ? j.data.projects.pageInfo.endCursor : null };
}
