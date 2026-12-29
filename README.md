# Recomp Tracker

A static GitHub Pages site listing game recompilation, decompilation and native-port projects, with each one's link, homepage/docs, latest version and release date.

## How it works

- `scripts/build.mjs` builds `data/projects.json`:
  - **Catalog**: the community [recompiled-games-list](https://github.com/wangxiaoxiang5599/recompiled-games-list) (CC BY 4.0), plus [awesome-decomp-games](https://github.com/SubmitGame/awesome-decomp-games) (CC0: every static recomp, plus decomps and source ports that have shipped a release), plus `data/extras.json` (our own additions; a partial entry with just `url` and a few fields patches a listed project), with per-project fixes from `data/overrides.json`.
  - **Versions**: latest release (or newest tag) and its date, from the GitHub GraphQL API in batches of 40, and from the Gitea/Forgejo or GitLab API for projects hosted elsewhere (e.g. Triforce on `git.triforceproject.com`). The repo's own "website" field fills in the homepage link.
  - **Art**: each card's cover is the repo's custom social-preview image, else the website's `og:image`, else the first screenshot/GIF in the README (badges skipped; logos are shown on a backdrop). Icons are the website favicon or the repo owner's avatar. Still bare? Box art from the game's Wikipedia article (cached in `data/wiki-art.json`). With nothing at all, the card gets a generated cover in its console's color. Set `cover`, `coverFit` (`cover`/`logo`) or `icon` in extras/overrides to pick your own.
  - **Mods**: Thunderstore communities and GameBanana game pages whose name matches the project are linked automatically; add your own with `"mods": [{"label": "...", "url": "..."}]`.
- `.github/workflows/refresh.yml` runs the build and publishes the site to the `gh-pages` branch (see Publish).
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

The data is not on `main`. Fetch the published copy first, then preview, or rebuild it:

```sh
bash scripts/publish.sh restore
GITHUB_TOKEN=$(gh auth token) node scripts/build.mjs   # only to rebuild
npx serve .        # or any static server; opening index.html from disk can't fetch the JSON
```

## Publish

The page's code and the hand-edited lists live on `main`. Everything the build writes (the data, the game pages,
the caches) lives on `gh-pages`, which holds a single commit that each refresh replaces, so the repository doesn't
grow. Never push `gh-pages` by hand with history; `bash scripts/publish.sh publish` does it.

- **When it refreshes:** GitHub's schedule asks every hour, and the run stops right away unless the published data is
  over 150 minutes old or `main` has changed since. GitHub starts scheduled jobs late and drops some, so expect one
  about every 3 to 5 hours. A push to `main` that changes the page, scripts or lists also refreshes.
- **Settings:** Pages → Deploy from a branch → `gh-pages` / root. Actions → General → Workflow permissions → Read and write.

## When a source doesn't load

Each list's last good rows are kept in `data/source-cache.json`. If one fails, or comes back under 60% of its usual
size, those rows are used and the run shows a warning; after 14 days a smaller list is believed. A project website
that doesn't load keeps its earlier picture and icon (`data/site-cache.json`), and one on another code host keeps its
last details (`data/forge-cache.json`).

## More sources and licensing

- **Recompendium** ([nio03/unricopie](https://github.com/nio03/unricopie)): the build reads its `src/data` YAML files for recomps, ports, decomps, tools and mods, plus each one's requirements text ("What you need" in the details panel). That data is CC BY-SA 4.0, so `data/projects.json` is shared under CC BY-SA 4.0 too.
- **RecompLauncher** ([recomplauncher.com](https://recomplauncher.com)): only which repos its catalog lists, for which game and console. Versions, art and everything else are fetched from the projects themselves.
- **Data files.** `data/index.json` is the slim list the page loads up front: card fields only, descriptions cut to 240 characters, empty fields dropped. `data/detail/0-31.json` hold everything else per project, split by a hash of the id: full description, requirements, other ways to play, release notes, license, language, downloads, community links. Opening a details panel loads one of them. `data/projects.json` is still the complete record in one file, for anyone who wants all of it.
- **Search** ignores accents, case and punctuation, and matches every word you type, so "pokemon" finds "Pokémon" and "zelda ocarina" finds "The Legend of Zelda: Ocarina of Time".
- **Other ways to play** groups projects that share a Recompendium game id or the same cleaned-up title.
- **Following** is stored in your browser's localStorage only. A followed project that ships a new release gets an "UPDATED" badge until you open it.

## More sources (scripts/lists.mjs)

Read on every refresh and merged by repo, after the main catalogs:

| List | Feeds | Kept when |
| --- | --- | --- |
| [awesome-game-decompilations](https://github.com/CharlotteCross1998/awesome-game-decompilations) | Ports & recomps | the repo has a release |
| [awesome-reverse-engineer-anything](https://github.com/maluramichael/awesome-reverse-engineer-anything) (CC BY 4.0) | all tabs | always |
| [awesome-gta6-reverse-engineering](https://github.com/Ahmet-Dedeler/awesome-gta6-reverse-engineering) | GTA VI ports + tools | 25+ stars |
| [ViceLauncher port board](https://github.com/LuckyHead11/ViceLauncher/tree/main/board) | GTA VI ports | GitHub only, 25+ stars, real source code |
| [PortWatch VI](https://portwatch-vi.xyz/) | GTA VI ports and general Xbox Series runtimes | GitHub only, 25+ stars, real source code |
| [awesome-oss-alternatives](https://github.com/RunaCapital/awesome-oss-alternatives) (MIT) | Software & rebuilds | always |
| [Adobe-Alternatives](https://github.com/KenneyNL/Adobe-Alternatives) | Software & rebuilds | always |
| [awesome-open-source-alternatives](https://github.com/diegoleme/awesome-open-source-alternatives) (MIT) | Software & rebuilds | always |
| [awesome-game-remakes](https://github.com/radek-sprta/awesome-game-remakes) | Ports & recomps | a release, 25+ stars, real code, changed in the last 2 years |
| [osgameclones](https://github.com/opengaming/osgameclones) (entries of type "remake") | Ports & recomps | the same bar |

Matching decompilations also get a progress bar from [decomp.dev](https://decomp.dev) (cached in `data/decomp-progress.json`).

## Discovery (scripts/discover.mjs)

Once a week the refresh also searches GitHub for projects no list has yet:

- repos whose build files pull in a recomp toolchain (N64ModernRuntime / N64Recomp, XenonRecomp, ReXGlue, PS2Recomp)
- repos tagged `static-recompilation`, `recompilation`, `decompilation`, `n64recomp`, `xenonrecomp`, `rexglue`, `ps2recomp`, `recomp`, `source-port`, `reimplementation` or `native-port`

A repo is added only if it passes every check: not archived or a template, pushed in the last 12 months, 10+ stars,
15+ commits, a real code base, an owner account older than 60 days, not an empty fork, not a list, and nothing that looks
like a malware lure (bare-executable releases without source, password-protected downloads, download-bait wording,
GTA VI repos from new or small accounts). Rejected repos are kept in `data/discovered.json` with the reason and checked
again after 30 days. Run `node scripts/discover.mjs --recheck` to re-judge everything now.

## Projects outside GitHub (scripts/forges.mjs)

Also once a week:

- **GitLab** and **Codeberg** are searched for recomps, decomps and ports. Codeberg turns its search off when it's busy;
  last week's finds from it stay until it answers again.
- **Self-hosted servers** (Forgejo, Gitea, GitLab) have no search engine, so it starts from links in the READMEs the build
  already reads (`data/forge-links.json`) and then looks at what else is on those servers.
- **Projects that left GitHub** are followed to their new address when the owner moved them under a matching name, or when
  the project's own website links to it. A stranger's re-upload is never followed.

Stars mean less outside GitHub, so a repo needs 3+ of them, or a release (three or more if it has no stars at all), or a link from a project we list, plus
15+ commits, real code and activity in the last 12 months. Mirrors and copies of listed projects are skipped, and so is anything that
looks like a store, a cracked download or a GTA VI lure, or that hands out the original game's files. Results and reasons are in `data/forges.json`.

Requests are paced per site and stop for the run when a site says "too many" (`scripts/polite.mjs`). The build keeps the last
good answer for each of these projects in `data/forge-cache.json`, so a server being down doesn't blank its card.

## Filling the gaps (scripts/infer.mjs)

- **Game names:** a project that only gives its own name gets the game its repo name, description or README heading
  names. If two games are named, or the title looks like part of a longer one ("Metal Gear Solid" in "Metal Gear Solid 2"),
  it keeps its own name. `node scripts/test-infer.mjs -v` scores this against projects whose game a list already gives.
- **Status:** projects no list has rated get an estimate, shown with a `~` and the reason in the details panel.
  "Source only" means there is no release to download. Estimates are not counted in the "Playable" number.
- **Systems:** read from the listed platforms, then release file names, then the description, then the README.
  "Console" means a homebrew port that runs on a console. The rest show up with "Include unknown system".

## Game pages and best picks (`scripts/games.mjs`)

Every game gets a page at `game/<name>/`, with a best pick, the pick per system and per copy you own, and
a table of all its projects. `game/` lists them A to Z and `sitemap.xml` covers them for search engines.

- **Grouping** goes by title once "(Switch 2)", "Recompiled", accents and II/2 are evened out. Remakes that
  share a title are kept apart by year (`REBOOTS`). `FAMILY` joins titles that are really the same game.
- **The pick** scores status first, then stars, downloads of the latest release and recent activity. A
  Windows build leads when there is one.
- `node scripts/games.mjs` redoes the pages and `data/index.json` from `data/projects.json` in a few seconds.
- Star and download counts are rounded on these pages, so small changes don't rewrite thousands of files.

`readmeFacts` in `scripts/infer.mjs` reads the feature tags (controller, widescreen, 60 FPS, mods...) out of
READMEs, skipping any sentence that says "not yet", "planned" and the like. `playableSince` marks projects
that moved up to Working, for the "Just became playable" row.

## Details read from the projects themselves (`scripts/extract.mjs`)

From each README, file list and latest release: an opening description, what you need to bring, graphics
APIs and libraries, up to six screenshots, a video, a docs link, and the release files with their sizes.
A field stays empty when the text isn't clear.

- **Status** is estimated only when no list rates a project (`guessStage` in `infer.mjs`), and shows with a `~`.
- **Runs on** falls back from the lists to release file names, the description, the README, then the repo's
  build files. `Web` covers browser and self-hosted software. `noBuild` means there is nothing to run yet.
- **Projects that end** are kept, hidden by default. When GitHub blocks a repo, the build reads the date and the copyright notice from GitHub's API and shows "Taken down". A repo that's simply gone shows "Offline". `data/last-known.json` keeps the last version, date and stars from before it disappeared.
- To record a shutdown the repo doesn't mention, add `ended` to the project in extras: `{ "stopped": "2026-12-24", "said": "what the developer announced", "source": "https://…", "last": { "version": "0.9.2", "released": "2026-12-23" } }`.
- "Discontinued" and "moved" notices are read from READMEs by `scripts/notices.mjs`, only when they're about the project itself. Check changes with `node scripts/test-notices.mjs`.
- Hand ratings go in `data/overrides.json` as `stage` plus `stageWhy`, and systems as `platforms`.
