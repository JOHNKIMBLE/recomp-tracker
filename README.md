# Recomp Tracker

A static GitHub Pages site listing game recompilation, decompilation and native-port projects, with each one's link, homepage/docs, latest version and release date.

## How it works

- `scripts/build.mjs` builds `data/projects.json`:
  - **Catalog**: the community [recompiled-games-list](https://github.com/wangxiaoxiang5599/recompiled-games-list) (CC BY 4.0), plus [awesome-decomp-games](https://github.com/SubmitGame/awesome-decomp-games) (CC0: every static recomp, plus decomps and source ports that have shipped a release), plus `data/extras.json` (our own additions; a partial entry with just `url` and a few fields patches a listed project), with per-project fixes from `data/overrides.json`.
  - **Versions**: latest release (or newest tag) and its date, from the GitHub GraphQL API in batches of 40, and from the Gitea/Forgejo or GitLab API for projects hosted elsewhere (e.g. Triforce on `git.triforceproject.com`). The repo's own "website" field fills in the homepage link.
  - **Art**: each card's cover is the repo's custom social-preview image, else the website's `og:image`, else the first screenshot/GIF in the README (badges skipped; logos are shown on a backdrop). Icons are the website favicon or the repo owner's avatar. Still bare? Box art from the game's Wikipedia article (cached in `data/wiki-art.json`). With nothing at all, the card gets a generated cover in its console's color. Set `cover`, `coverFit` (`cover`/`logo`) or `icon` in extras/overrides to pick your own.
  - **Mods**: Thunderstore communities and GameBanana game pages whose name matches the project are linked automatically; add your own with `"mods": [{"label": "...", "url": "..."}]`.
- `.github/workflows/refresh.yml` runs the build every 6 hours and commits the JSON when something changed.
- `index.html` + `assets/` render it client-side: search, filters, sortable columns, shareable filter URLs.

## Adding a project

Add an entry to `data/extras.json`:

```json
{
  "id": "my-game-recomp",
  "game": "My Game",
  "console": "N64",
  "project": "MyGameRecomp",
  "url": "https://github.com/owner/repo",
  "homepage": "https://mygame.example",
  "docs": "https://mygame.example/docs",
  "releaseRepo": "https://github.com/owner/releases-repo",
  "method": "Static recompilation",
  "stage": "Working",
  "platforms": ["Windows", "Linux"],
  "note": "One line about it."
}
```

`homepage`, `docs` and `releaseRepo` (when releases live in a different repo than the source) are optional. To fix a row from the seed list, put the changed fields in `data/overrides.json` under its `id`; `"hidden": true` drops it.

## Run locally

```sh
GITHUB_TOKEN=$(gh auth token) node scripts/build.mjs
npx serve .        # or any static server; opening index.html from disk can't fetch the JSON
```

## Publish

1. Push to a GitHub repo on `main`.
2. Settings → Pages → Deploy from a branch → `main` / root.
3. Settings → Actions → General → Workflow permissions → Read and write.

## More sources and licensing

- **Recompendium** ([nio03/unricopie](https://github.com/nio03/unricopie)): the build reads its `src/data` YAML files for recomps, ports, decomps, tools and mods, plus each one's requirements text ("What you need" in the details panel). That data is CC BY-SA 4.0, so `data/projects.json` is shared under CC BY-SA 4.0 too.
- **RecompLauncher** ([recomplauncher.com](https://recomplauncher.com)): only which repos its catalog lists, for which game and console. Versions, art and everything else are fetched from the projects themselves.
- **Data files.** `data/index.json` is the slim list the page loads up front: card fields only, descriptions cut to 240 characters, empty fields dropped. `data/detail/0-31.json` hold everything else per project, split by a hash of the id: full description, requirements, other ways to play, release notes, license, language, downloads, community links. Opening a details panel loads one of them. `data/projects.json` is still the complete record in one file, for anyone who wants all of it.
- **Search** ignores accents, case and punctuation, and matches every word you type, so "pokemon" finds "Pokémon" and "zelda ocarina" finds "The Legend of Zelda: Ocarina of Time".
- **Other ways to play** groups projects that share a Recompendium game id or the same cleaned-up title.
- **Following** is stored in your browser's localStorage only. A followed project that ships a new release gets an "UPDATED" badge until you open it.
