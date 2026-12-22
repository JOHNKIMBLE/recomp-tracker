// Fills gaps the source lists leave: which game a project is for, how far along it is, what it runs on.
// Every rule prefers "don't know" over a guess: a wrong game name also puts a project in the wrong
// "Other ways to play" group. scripts/test-infer.mjs scores the name matcher against curated names.

export const squash = (t) => String(t ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
const plain = (t) => String(t ?? '').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").replace(/[®™]/g, '');
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- game names ----------
// What follows a title when it is really a longer one: "Metal Gear Solid| 2", "Silent Hill|: Homecoming".
const LONGER = /^(?:'s\s+[A-Z]|\s*[\/+]\s*[A-Z0-9]|\s+(?:and|&)\s+(?:the\s+)?[A-Z]|\s*[:\-–—]?\s*(?:\d+(?![\d.]*\s*(?:%|fps|x\b|k\b|-?bit|\+))|[IVX]{1,5}\b)|\s*:\s*[A-Z0-9]|\s+[-–—]\s+[A-Z]|\s+(?!(?:PC|PS\d|PSX|PSP|N64|NES|SNES|GBA|GBC|GB|NDS|DS|Wii|Xbox|Switch|GameCube|Android|iOS|Windows|Linux|Mac\w*|Steam|Native|Static\w*|Recomp\w*|Decomp\w*|Port|USA|US|EU|JP|PAL|NTSC|Remake|The|A|An|In|On|For|To|From|By|With|And|Is|Runs?|Running)\b)(?:&\s*)?[A-Z][\w']*)/;
// "Circle of Doom", "Green Day: Rock Band": the title is the tail of a longer one.
const TAIL_OF = /(?:(?!Port\b|Recomp|Decomp|Version|Remake|Copy|Build|Rewrite|Disassembly)[A-Z][\w']* of (?:the )?|[A-Z0-9][\w'.]*\s*:\s+)$/;
// Mentions of some other project's game, not this one's.
const ASIDE = /\b(?:built (?:on|from)|based on|instead of|derived from|forked from|fork of|similar to|like|unlike|same as|works with|inspired by|part of|sister project of|using)\s+(?:the\s+)?$/i;
const NOT_A_GAME_REPO = /\b(emulators?|sdk|toolkit|toolchain|toolset|framework|librar(y|ies)|recompilers?|decompilers?|launcher|installer|plugin|collection of|multiple games|save (sync|manager|tool)|cloud|seeder|atlas|workflow|template|any game|(ports|games) (for|to|from))\b/i;
const REPO_NOISE = /(?:^|[-_. ])(?:static|native|unofficial|project|the|pc|nx|switch|android|ios|mac|macos|linux|windows|vita|3ds|port|ported|recomp|recompiled|recompilation|decomp|decompiled|decompilation|disasm|disassembly|re|reverse|engineering|remake|n64|nes|snes|gba|gbc|ps1|ps2|ps3|ps4|psx|psp|wii|wiiu|gc|gamecube|xbox|x360|xbox360|saturn|genesis)(?=$|[-_. ])/gi;

export function makeNamer(titles) {
  const bySquash = new Map();
  for (const t of titles) { const k = squash(t); if (k.length >= 4 && !bySquash.has(k)) bySquash.set(k, t); }
  const entries = [...bySquash].map(([key, t]) => {
    const body = escRe(plain(t)).replace(/\s*[:\-–—]\s*/g, '\\s*[:\\-–—]?\\s*').replace(/\s+(?:&|and)\s+/gi, '\\s+(?:&|and)\\s+').replace(/ /g, '\\s+');
    return { key, t, words: plain(t).split(/\s+/).length, re: new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu') };
  });

  function inText(raw, skip) {
    const text = plain(raw), flat = squash(text), hits = [];
    for (const e of entries) {
      if (e.key === skip || !flat.includes(e.key)) continue;
      e.re.lastIndex = 0;
      for (let m; (m = e.re.exec(text)); ) {
        const start = m.index, end = start + m[0].length;
        if (!/[A-Z0-9]/.test(m[0][0])) continue; // "prototype" the word, not Prototype the game
        const before = text.slice(0, start);
        // one-word titles are often plain words: want "of X", "for X" or X leading the text
        if (e.words === 1 && !/(?:^|[.!:"'(]\s*|\b(?:of|for|playing|play|run|runs|the)\s+)$/i.test(before)) continue;
        if (ASIDE.test(before) && start > 25) continue;
        const oneWordRunsOn = e.words === 1 && /^\s+(?:in|of|the|to)\s+[A-Z]/.test(text.slice(end));
        hits.push({ e, start, end, cut: oneWordRunsOn || TAIL_OF.test(before) || LONGER.test(text.slice(end)) || /[A-Z][\w']*\s+$/.test(before) && !/(?:^|[.!:]\s*)(?:[A-Z][\w-]*\s+)$/.test(before) && !/\b(?:Of|For|The|Port|Recompilation|Decompilation|Native|Unofficial|Xbox|Nintendo|Sega|Playing|Sony|PC|Disney's|Ubisoft's|Capcom's|Konami's|Sega's)\s+$/i.test(before) });
      }
    }
    // the longest title at a spot wins; a title cut out of a longer unknown one spoils the whole text
    const top = hits.filter((h) => !hits.some((o) => o !== h && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start));
    if (!top.length || top.some((h) => h.cut)) return null;
    const keys = new Set(top.map((h) => h.e.key));
    return keys.size === 1 ? top[0].e.t : null; // two games named: can't tell which
  }

  // { project, url, description, heading } -> title or null
  return function nameFor({ project, url, description, heading }, { hide } = {}) {
    const repo = String(url ?? '').split('/').pop().replace(/([a-z])([A-Z])/g, '$1 $2');
    const k = squash(repo.replace(REPO_NOISE, ' ').replace(REPO_NOISE, ' '));
    if (NOT_A_GAME_REPO.test(description ?? '')) return null;
    if (k.length >= 6 && k !== hide && bySquash.has(k)) {
      // the repo name decides, unless the description spells out a longer or different title
      const said = description ? inText(description, hide) : null;
      if (!description || (said ? squash(said) === k : !squash(description).includes(k))) return bySquash.get(k);
      return said;
    }
    const own = squash(project);
    for (const text of [description, heading]) {
      if (!text) continue;
      const t = inText(text, hide);
      if (t && squash(t) !== own) return t;
    }
    return null;
  };
}

// ---------- status ----------
// Only for projects no list has rated. Returns [stage, why]; the page shows these as estimates.
const NOT_PLAYABLE = /\b(?:not (?:yet |currently |fully )*(?:playable|bootable)|isn'?t (?:yet |fully )*playable|proof[- ]of[- ]concept|(?:is|at|in) (?:a |an |its )?(?:very |still )*early (?:stages?|development|alpha)|early,? (?:partly playable|pre-?alpha)|very early (?:stages?|alpha|development|wip)|pre-?alpha|highly experimental|skeleton|does(?:n'?t| not) (?:yet )?(?:boot|reach|run the playable)|boots? to (?:the )?(?:menu|title|logo)s?(?: screen)?(?! ?(?:and|;|,)))\b/i;
const PLAYABLE = /\b(?:fully playable|playable (?:from )?(?:start|beginning|new game) to (?:finish|(?:the )?(?:end|credits))|(?:can be|is) (?:completed|beaten|finished)|completable|played (?:through )?from (?:start|beginning|the first \w+) to (?:finish|(?:the )?(?:end|credits|final \w+))|(?:whole|entire|full) (?:campaign|game|story) (?:has been|was|can be) (?:played|finished|completed|beaten)|100% playable|playable to (?:completion|the credits|the end))\b/i;
const ROUGH = /\b(?:experimental|work[- ]in[- ]progress|wip|in progress|alpha)\b/i;
const HEDGED = /\b(?:not|isn'?t|n'?t|goal|aims?|until|once|hope|plan|eventually|roadmap|todo)\b[^.\n]{0,60}$/i;
function says(re, text) {
  const m = re.exec(text ?? '');
  return !!m && !HEDGED.test(text.slice(Math.max(0, m.index - 80), m.index));
}
const BUILD_FILE = /win(?:dows|64|32)?(?![a-z])|linux|mac(?:os|osx)?(?![a-z])|android|x64|x86_64|arm64|\.(?:exe|msi|apk|ipa|dmg|appimage|deb|rpm|flatpak|jar|nro|vpk|cia|3dsx|pkg|love|swf|elf)$/i;
const NOT_THE_GAME = /toolchain|wibo|qemu|gcc|compiler|names|symbols|manifest|results|report|(?:sha\d*sums?|checksums?)|\.(?:txt|json|csv|xml|html|md|sig)$/i;
const ELSEWHERE = /https?:\/\/[^\s)"']*(?:itch\.io|moddb\.com|nexusmods|gamejolt|gitlab\.com|codeberg\.org|mega\.nz|mediafire|drive\.google|flathub|store\.steampowered|play\.google|sourceforge)/i;
// The cut-offs come from ~650 projects whose status a list already gives: a stable 1.x build is rated
// Working about 8 times in 10 whether it has 60 downloads or 6,000, so downloads only rule out empty ones.
export function guessStage({ version, versionFrom, prerelease, downloads, releases, assets, homepage, method, description, readme, ageDays }) {
  const intro = `${description ?? ''}\n${String(readme ?? '').slice(0, 3000)}`;
  if (!version) return ['Source only', 'It has no release to download, only source code.'];
  const files = assets ?? [], decomp = method === 'Decompilation';
  const builds = files.filter((f) => BUILD_FILE.test(f) && !NOT_THE_GAME.test(f));
  if (!files.length && (decomp || versionFrom === 'tag') && !homepage && !ELSEWHERE.test(readme ?? '')) return ['Source only', `Its ${versionFrom === 'tag' ? 'version is a git tag' : 'release has no files'}, so there is only source code.`];
  if (decomp && files.length && !builds.length) return ['Source only', 'Its release has tools or data in it, but no game you can run.'];
  if (NOT_PLAYABLE.test(intro)) return ['Early', 'Its own description says it is early or not playable yet.'];
  if (says(PLAYABLE, intro)) return prerelease ? ['Beta', 'It says it is playable, but the latest build is a pre-release.'] : ['Working', 'Its own description says it is playable to the end.'];
  if (/alpha/i.test(version) || files.some((f) => /alpha/i.test(f)) || ROUGH.test(description ?? '')) return ['Beta', 'Its release or description calls it alpha, experimental or in progress.'];
  if (prerelease || /beta|\brc|preview|nightly|dev|test/i.test(version)) return ['Beta', 'The latest build is a pre-release.'];
  if (decomp) return ['Beta', 'It is a decompilation with a build you can download, but nothing says how far along it is.'];
  const major = Number(/^\D{0,12}(\d{1,2})\.\d/.exec(version)?.[1] ?? NaN);
  if (major === 0) return ['Beta', 'It has a release, but the version is still below 1.0.'];
  if (major >= 1 && ageDays >= 7 && ((downloads ?? 0) >= 50 || (releases ?? 0) >= 5)) return ['Working', `It has a stable ${major}.x release${downloads ? ` with ${downloads.toLocaleString('en-US')} downloads` : ''}${releases > 1 ? ` and ${releases} releases so far` : ''}.`];
  return ['Beta', files.length ? 'It has a build to download, but nothing says how complete it is.' : 'It has a release, but nothing says how complete it is.'];
}

// ---------- what it runs on ----------
// Last resort, after listed platforms, release file names and the description: what the README says.
const README_OS = [
  ['Windows', /\bWindows (?:1[01]|7|8|x64|64-bit|only|build|PC|port|user|release)|\bWindows(?=\s*(?:,|\/|and|or|&|\|))|\bfor Windows\b|\bVisual Studio\b|\bMSVC\b|\.exe\b|\bwinget\b|\bDirectX|\bD3D1[12]\b|\bDirect3D 1[12]\b/],
  ['Linux', /\bLinux\b|\bSteam ?Deck\b|\bAppImage\b|\bFlatpak\b|\bapt(?:-get)? install\b/],
  ['macOS', /\bmacOS\b|\bApple [Ss]ilicon\b|\bbrew install\b/],
  ['Android', /\bAndroid\b|\bAPK\b/],
  ['iOS', /\biPhone\b|\biPad\b|\bIPA\b/],
];
const CONSOLE_FILES = /\.(?:nro|nsp|vpk|cia|3dsx|pkg|rpx|wuhb|dol|cdi|elf|xex|pbp)$|(?:^|[-_.])(?:switch|vita|3ds|ps[345]|wiiu|portmaster|knulli|batocera|muos|rocknix|arkos|miyoo|anbernic|rg35xx\w*|r36s?|trimui)(?=[-_.])/i;
const HANDHELD = /\b(?:PortMaster|Knulli|Batocera|muOS|ROCKNIX|ArkOS|Miyoo\w*|Anbernic|RG ?35XX\w*|R36S|TrimUI)\b|[-_](?:r36s?|miyoo\w*|rg35xx\w*|psvita)$/i;
const CONSOLE_TEXT = /\b(?:port|ported|native|natively|running|runs|homebrew)\b[^.\n]{0,40}\b(?:on|for|to)\b[^.\n]{0,24}\b(?:Nintendo Switch|Switch|PS ?Vita|(?:New )?(?:Nintendo )?3DS|PS[2345]|PlayStation [2345]|Wii U?|Dreamcast|Xbox 360|PSP)\b|\b(?:Nintendo Switch|Vita|3DS|PS[2345]|Dreamcast|Wii U?) (?:port|homebrew)\b/i;
export function runsOnConsole({ url, assets, description }) {
  return (assets ?? []).some((a) => CONSOLE_FILES.test(a)) || CONSOLE_TEXT.test(description ?? '') || HANDHELD.test(`${description ?? ''} ${url ?? ''}`) || /[-_](?:nx|vita|3ds|ps4|ps5|dreamcast)$/i.test(String(url ?? ''));
}
export function osFromReadme(readme) {
  const text = String(readme ?? '')
    .replace(/\bWindows (?:95|98|ME|XP|2000|3\.\d+|NT)\b/g, ' ') // the original game's system, not the port's
    .replace(/[^.\n]*\b(?:no|not|isn'?t|un)[- ]?(?:\w+ ){0,3}(?:support(?:ed)?|available|tested)\b[^.\n]*/gi, ' ');
  return README_OS.filter(([, re]) => re.test(text)).map(([os]) => os);
}

// What the repo's own files say, when nothing it wrote does.
const SERVER_TEXT = /\bself[- ]?host(?:ed|able|ing)?\b|\bdocker(?:-compose| compose| run| pull| image|hub)\b|\bdocker\.io\b|\bhelm (?:chart|install)\b|\bweb[- ](?:app|based|interface|ui|server)\b|\b(?:headless )?CMS\b|\bREST API\b|\bKubernetes\b/i;
export function runsAsServer({ files, readme, description }) {
  const has = (re) => (files ?? []).some((f) => re.test(f));
  return has(/^(?:docker-compose|compose)[\w.-]*\.ya?ml$|^dockerfile|^docker$|^helm$|^charts?$|^captain-definition$/i) || SERVER_TEXT.test(`${description ?? ''}\n${String(readme ?? '').slice(0, 12000)}`);
}
export function osFromFiles({ files, assets, language }) {
  const has = (re) => (files ?? []).some((f) => re.test(f));
  if ((assets ?? []).some((a) => /\.jar$/i.test(a)) || (language === 'Java' && has(/^(?:build\.gradle|pom\.xml|gradlew)/i))) return ['Windows', 'Linux', 'macOS'];
  if (has(/\.(?:sln|slnx|vcxproj)$|^vcpkg\.json$/i)) return ['Windows'];
  if (has(/^androidmanifest\.xml$/i)) return ['Android'];
  if (has(/\.xcodeproj$/i)) return ['macOS'];
  return [];
}

// ---------- facts a README states: features, and the exact copy of the game it needs ----------
// Line by line, and only when the line isn't saying the opposite ("no controller support yet").
const NOT_YET = /\b(no|not|non|isn[’']?t|aren[’']?t|doesn[’']?t|don[’']?t|won[’']?t|can[’']?t|cannot|without|lacks?|missing|broken|planned|plan to|todo|to-do|wip|coming soon|roadmap|future|eventually|unsupported|untested|disabled|never|unimplemented|instead of|yet to|not yet)\b|\[ \]|❌|🚧|⏳|✗|✘/i;
const FEATURES = [
  ['Controller', /\b(controllers?|gamepads?|dualsense|dualshock|xinput|joystick)\b[^.|]{0,50}\b(support|supported|works?|working|rumble|remap|bind)|\b(supports?|full|native|sdl)\b[^.|]{0,30}\b(controllers?|gamepads?)\b/i],
  ['Ultrawide', /\bultra-?wide\b|\b(21|32):9\b/i],
  ['Widescreen', /\bwide-?screen\b|\b16:9\b/i],
  ['High frame rate', /\b(120|144|165|240)\+? ?fps\b|\b(high|higher|unlocked|uncapped|unlimited|arbitrary|any)[- ](frame ?-?rates?|fps|refresh)\b|\b(frame ?-?rate|fps) (unlock|interpolation)|\bframe interpolation\b/i],
  ['60 FPS', /\b60 ?(fps|hz|frames)\b/i],
  ['4K', /\b4k\b(?! ?(b|kb|block|page|align))|\b2160p\b/i],
  ['Mod support', /\bmod(ding)?[- ](support|loader|loading|menu|manager|api|sdk)\b|\b(supports?|loads?|install(s|ing)?) (\w+ )?mods\b/i],
  ['HD textures', /\b(hd|custom|replacement|high-?res\w*) textures?\b|\btexture (packs?|replacement)\b/i],
  ['Online play', /\bnetplay\b|\bonline (multi-?player|co-?op|play|matches|lobb\w+)\b|\brollback\b/i],
  ['Ray tracing', /\b(ray|path)[- ]?trac(ing|ed)\b/i],
  ['Steam Deck', /\bsteam ?deck\b/i],
  ['Touch controls', /\btouch(screen)? controls?\b/i],
];
export function readmeFacts(text) {
  const facts = new Set();
  let code = false;
  for (const raw of String(text ?? '').slice(0, 60000).split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) { code = !code; continue; }
    if (code) continue;
    const line = raw.replace(/<[^>]+>|!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ']');
    // judge each sentence or table cell by itself
    for (const part of line.split(/(?<=[.;!?])\s+|\|/)) {
      if (part.length < 4 || part.length > 400 || NOT_YET.test(part)) continue;
      for (const [name, re] of FEATURES) if (!facts.has(name) && re.test(part)) facts.add(name);
    }
  }
  if (facts.has('Ultrawide')) facts.delete('Widescreen');
  if (facts.has('High frame rate')) facts.delete('60 FPS');
  return FEATURES.map(([n]) => n).filter((n) => facts.has(n));
}

// Disc and title ids printed on the game (SLUS-20152, CUSA00900, GALE01), with the region they stand for.
const REGION = { U: 'US', E: 'Europe', P: 'Japan', J: 'Japan', A: 'Asia', H: 'Asia', K: 'Korea' };
export function gameCopies(text, consoleName) {
  const src = String(text ?? '').slice(0, 30000), out = new Map();
  const add = (id, region) => { if (!out.has(id)) out.set(id, region ? `${id} (${region})` : id); };
  if (/^(PS1|PS2|PSP|PS3|Vita|PS4|PS5)/.test(consoleName)) {
    for (const m of src.matchAll(/\b(S[CL])([UEPK])([SMN])[-_ ]?(\d{3})\.?(\d{2})\b/g)) if (/PS1|PS2/.test(consoleName)) add(`${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}`, REGION[m[2]]);
    for (const m of src.matchAll(/\b(U)([CL])([UEJA])([SMX])[-_ ]?(\d{5})\b/g)) if (/PSP/.test(consoleName)) add(`${m[1]}${m[2]}${m[3]}${m[4]}-${m[5]}`, REGION[m[3]]);
    for (const m of src.matchAll(/\b(B[CL]|NP)([UEJAHK])([SMABCDJ])[-_ ]?(\d{5})\b/g)) if (/PS3/.test(consoleName)) add(`${m[1]}${m[2]}${m[3]}-${m[4]}`, REGION[m[2]]);
    for (const m of src.matchAll(/\b(CUSA|PPSA)[-_ ]?(\d{5})\b/g)) if (/PS4|PS5/.test(consoleName)) add(`${m[1]}${m[2]}`);
    for (const m of src.matchAll(/\b(PCS)([ABEFGH])[-_ ]?(\d{5})\b/g)) if (/Vita/.test(consoleName)) add(`${m[1]}${m[2]}${m[3]}`);
  }
  if (/GameCube|Wii/.test(consoleName)) for (const m of src.matchAll(/\b([GRS][A-Z0-9]{2})([EPJK])(\d{2})\b/g)) if (/[A-Z]/.test(m[1].slice(1))) add(m[0], { E: 'US', P: 'Europe', J: 'Japan', K: 'Korea' }[m[2]]);
  // Other games' ids turn up too ("tested with GALE01"): GameCube and Wii ids have to agree on the game.
  if (/GameCube|Wii/.test(consoleName) && new Set([...out.keys()].map((k) => k.slice(1, 3))).size > 1) return [];
  // A long list means a compatibility table, not "you need this one".
  return out.size && out.size <= 4 ? [...out.values()] : [];
}
