#!/usr/bin/env bash
# The built site lives on the gh-pages branch as one commit that every refresh replaces, so the repository
# doesn't grow. That branch also carries the data the next build starts from.
#   scripts/publish.sh restore   bring the published data into the working folder (before a build or a preview)
#   scripts/publish.sh publish   replace gh-pages with the page and data in the working folder
set -euo pipefail
cd "$(dirname "$0")/.."
STATE=(data/projects.json data/index.json data/detail data/wiki-art.json data/decomp-progress.json
  data/discovered.json data/forges.json data/forge-links.json data/forge-cache.json data/last-known.json
  data/source-cache.json data/site-cache.json game sitemap.xml)
SITE=(index.html assets .nojekyll "${STATE[@]}")

case "${1:-}" in
  restore)
    git fetch -q --depth 1 origin gh-pages
    # Stop here rather than build without it: that would publish over what we know.
    git cat-file -e FETCH_HEAD:data/projects.json
    for path in "${STATE[@]}"; do
      if git cat-file -e "FETCH_HEAD:$path" 2>/dev/null; then git archive FETCH_HEAD "$path" | tar -x; fi
    done
    echo "restored the data published $(git log -1 --format=%cd --date=iso FETCH_HEAD)"
    ;;
  publish)
    test -s data/projects.json -a -s data/index.json -a -s index.html
    export GIT_INDEX_FILE="$(mktemp -u)"
    for path in "${SITE[@]}"; do
      if [ -e "$path" ]; then git add -f "$path"; fi
    done
    tree=$(git write-tree)
    rm -f "$GIT_INDEX_FILE"
    name="${PUBLISH_NAME:-github-actions[bot]}"
    email="${PUBLISH_EMAIL:-41898282+github-actions[bot]@users.noreply.github.com}"
    commit=$(GIT_AUTHOR_NAME="$name" GIT_AUTHOR_EMAIL="$email" GIT_COMMITTER_NAME="$name" GIT_COMMITTER_EMAIL="$email" \
      git commit-tree "$tree" -m "Published $(date -u +%FT%TZ) from $(git rev-parse HEAD)")
    git push -q -f origin "$commit:refs/heads/gh-pages"
    echo "published ${commit:0:7}"
    ;;
  *) echo "usage: $0 restore|publish" >&2; exit 2 ;;
esac
