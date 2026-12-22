// Details read out of a project's own README, release files and file list, for its card and details panel.
// Everything here is best effort: when the text isn't clear, leave the field empty rather than guess.

const strip = (t) => String(t ?? '')
  .replace(/<!--[\s\S]*?-->/g, ' ').replace(/^\s*(```|~~~)[\s\S]*?^\s*\1/gm, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)|!\[[^\]]*\]\[[^\]]*\]/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&[lg]t;/g, ' ');
const tidy = (t) => t.replace(/[*_`~]{1,3}(?=\S)|(?<=\S)[*_`~]{1,3}/g, '').replace(/\s+/g, ' ').replace(/^[\s>#\-*+•:|\d.)]+(?=\D)/, '').replace(/\s+([.,;:!?])/g, '$1').trim();
const clip = (t, n) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n)).replace(/[,;:\s–-]+$/, '') + '…');
const sentences = (t) => t.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
const latin = (t) => (t.match(/[A-Za-z]/g) ?? []).length > t.replace(/\s/g, '').length * 0.6;

// ---------- the opening line, for projects with no description anywhere else ----------
export function readmeIntro(readme) {
  for (const block of strip(readme).split(/\n\s*\n/)) {
    if (/^\s*(#|\||>|[-*+]\s|\d+\.\s|[=-]{3,})/.test(block)) continue;
    const t = tidy(block);
    if (t.length < 40 || !latin(t) || /^(table of contents|warning|note|important|disclaimer|download|join|click|latest|english)\b/i.test(t) || /https?:\/\//.test(t.slice(0, 30))) continue;
    let out = '';
    for (const s of sentences(t)) { if (out && (out + ' ' + s).length > 220) break; out = out ? `${out} ${s}` : s; if (out.length > 90) break; }
    return clip(out, 240);
  }
  return null;
}

// ---------- what you have to bring ----------
const COPY = /\b(?:ROMs?|ISOs?|dump(?:s|ed)?|disc|disk|cartridge|copy|game (?:files|data|assets)|original (?:game|files|assets|data)|assets|XEX|NSP|XCI|PKG|WAD|installation)\b/i;
const NEED = /\b(?:you(?:'ll| will)? (?:also |still )?(?:need|must (?:own|have|provide|supply|dump))|(?:must|have to|should) (?:provide|supply|own|bring|dump|use) (?:your|a|the)|requires? (?:a|an|your|the|you)\b|(?:is|are) required\b|bring your own|supply your own|provide your own|not included|no (?:game )?(?:assets|roms?|game files|copyrighted)[^.]{0,30}(?:included|provided|distributed)|does not (?:include|contain|ship|distribute))/i;
const BUILDING = /\b(?:cmake|compiler|visual studio|msvc|clang|gcc|python|node(?:\.js)?|rust|cargo|sdk|devkit\w*|docker|toolchain|make|ninja|git|submodules?|to (?:build|compile)|building|pull requests?|licen[sc]es?|contribut\w+)\b/i;
export function readmeNeeds(readme) {
  let best = null, score = 0;
  // One entry per paragraph or list item: READMEs wrap sentences over several lines.
  const paras = strip(readme).slice(0, 30000).replace(/^[ \t]*>[ \t]?/gm, '').replace(/([^\n])\n(?![ \t]*(?:\n|[-*+•#|]|\d+[.)]\s|\[!))/g, '$1 ').split(/\n/);
  for (const raw of paras) {
    if (/^\s*#/.test(raw)) continue;
    for (const s0 of sentences(raw)) {
      const s = tidy(s0);
      if (s.length < 25 || s.length > 260 || /^[a-z]/.test(s) || /\b(?:of|the|a|and|contains?|with|this|or|to|see)[.:]?$/i.test(s) || !NEED.test(s) || !COPY.test(s) || BUILDING.test(s) || /\|/.test(s) || !latin(s)) continue;
      // "You need your own legally dumped US ROM" beats "no assets are included".
      const n = 1 + 3 * /\byou\b|\brequires?\b|\bbring your own\b/i.test(s) + 2 * /\b(?:legal(?:ly)?|own(?:ed)?)\b/i.test(s) + 2 * /\b(?:US|USA|NTSC|PAL|EUR?|Europe|Japan(?:ese)?|JP|v?1\.[0-2]|revision|region|Steam|GOG|update)\b/.test(s) - 2 * /\bnot (?:include|contain|ship|distribute)|\bno\b/i.test(s);
      if (n > score) { best = s; score = n; }
    }
  }
  return score >= 3 ? (/[.!?)]$/.test(best) ? best : best.replace(/[:,;]$/, '') + '.') : null;
}

// ---------- what it's made with ----------
const TECH = [
  ['Vulkan', /\bVulkan\b/], ['Direct3D 12', /\b(?:Direct ?3D ?|DirectX ?|D3D|DX)12\b/i], ['Direct3D 11', /\b(?:Direct ?3D ?|DirectX ?|D3D|DX)11\b/i],
  ['Metal', /\bMetal\b(?! (?:Gear|Slug|Sonic|Max|Arms|Mario|Fight|Storm|Warriors|Fatigue|Saga|Marines|Torrent|Gods|Head|Wolf|Black|Combat|Jacket|Mutant))(?=[^.\n]{0,60}\b(?:Vulkan|D3D|Direct|OpenGL|renderer|backend|API|macOS|Mac)\b)|\b(?:Vulkan|D3D1[12]|Direct3D(?: 1[12])?|OpenGL)\b[^.\n]{0,30}\bMetal\b/], ['OpenGL', /\bOpenGL\b(?! ES)/],
];
const KITS = [
  ['N64Recomp', /\bN64 ?Recomp\b|\bN64ModernRuntime\b/i], ['RT64', /\bRT64\b/], ['libultraship', /\blibultraship\b/i], ['XenonRecomp', /\bXenonRecomp\b/i], ['ReXGlue', /\bReXGlue\b/i],
  ['Aurora', /\bencounter\/aurora\b|\bAurora\b(?=[^.\n]{0,50}\b(?:GX|GameCube|renderer|library|layer)\b)/], ['PSXRecomp', /\bpsxrecomp\b/i], ['snesrecomp', /\bsnesrecomp\b/i], ['PS2Recomp', /\bPS2Recomp\b/i], ['DolRecomp', /\bdolrecomp\b/i], ['OpenRA', /\bOpenRA engine\b|\bOpenRA mod\b/i],
  ['Godot', /\bGodot\b/], ['Unity', /\bUnity(?: ?3D| engine| \d{4}|\b(?= project))/], ['Unreal Engine', /\bUnreal Engine\b|\bUE5\b/], ['raylib', /\braylib\b/i], ['SDL3', /\bSDL ?3\b/i], ['SDL2', /\bSDL ?2\b/i],
];
export function readmeTech(readme, topics = []) {
  const t = strip(readme).slice(0, 40000) + '\n' + topics.join(' ');
  const pick = (list) => list.filter(([, re]) => {
    const m = re.exec(t);
    return m && !/\b(?:no|not|without|instead of|unlike|planned|todo|future|replac\w+)\b[^.\n]{0,30}$/i.test(t.slice(Math.max(0, m.index - 40), m.index));
  }).map(([n]) => n);
  return { gfx: pick(TECH), kits: pick(KITS).slice(0, 4) };
}

// ---------- screenshots, a video and the project's own docs ----------
const NOT_A_SHOT = /badge|shields\.io|logo|icon|banner|avatar|sponsor|ko-?fi|patreon|paypal|discord|star-history|contrib\.rocks|\.svg(?:\?|$)|flag|qr|button|download[-_]|get[-_]it|img\.youtube|ytimg|flathub|visitor|counter|opencollective|crowdin|weblate|codecov|travis|appveyor|workflows\/|progress|[-_]brand|diagram|chart/i;
export function readmeShots(readme, rawBase) {
  const out = [];
  for (const m of String(readme ?? '').matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)[^)]*\)|<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    let src = (m[1] ?? m[2] ?? '').trim();
    if (!src || src.startsWith('data:') || NOT_A_SHOT.test(src) || NOT_A_SHOT.test(m[0].match(/^!\[([^\]]*)\]/)?.[1] ?? '')) continue;
    const w = +(m[0].match(/\bwidth\s*=\s*["']?(\d+)(?!\d*%)/i)?.[1] ?? 999);
    if (w < 180) continue;
    try { src = new URL(src.replace(/^\.?\//, ''), rawBase).href; } catch { continue; }
    if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\//.test(src)) src += src.includes('?') ? '&raw=true' : '?raw=true';
    if (/^https:/.test(src) && !out.includes(src)) out.push(src);
    if (out.length >= 6) break;
  }
  return out;
}
export function readmeVideo(readme) {
  const m = String(readme ?? '').match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/i);
  return m ? `https://www.youtube.com/watch?v=${m[1]}` : null;
}
const DOC_LABEL = /^(?:(?:the |our |full |official |project |online )*(?:documentation|docs|wiki|user (?:guide|manual)|manual|faq|setup guide|install(?:ation)? guide|getting started|compatibility(?: list)?|troubleshooting))$/i;
export function readmeDocs(readme, repoUrl, branch) {
  for (const m of String(readme ?? '').matchAll(/(?<!!)\[([^\]\n]{2,50})\]\(\s*<?([^)\s>]+)[^)]*\)/g)) {
    if (!DOC_LABEL.test(tidy(m[1])) || m[2].startsWith('#')) continue;
    try {
      const u = new URL(m[2], `${repoUrl}/blob/${branch}/`).href;
      if (/^https:/.test(u)) return u;
    } catch { /* not a link */ }
  }
  return null;
}

// ---------- the files in the latest release ----------
const FILE_OS = [
  ['Android', /android|\.apk$|\.aab$/i], ['iOS', /\bios\b|\.ipa$|tvos/i], ['macOS', /mac(?:os|osx)?(?![a-z])|darwin|osx|\.dmg$|apple/i],
  ['Linux', /linux|\.appimage$|\.deb$|\.rpm$|\.flatpak$|steam-?deck/i], ['Windows', /win(?:dows|64|32)?(?![a-z])|\.exe$|\.msi$|\.msix/i],
];
const NOT_A_BUILD = /\.(?:sha\d*|sig|asc|md5|txt|json|ya?ml|blockmap|pdb|sym|zsync|md|csv|xml|html|patch|diff)$|sha\d*sums?|checksum|symbols?|debug|\bsrc\b|source/i;
export function releaseFiles(assets) {
  const files = (assets ?? []).filter((a) => !NOT_A_BUILD.test(a.name)).map((a) => ({ name: a.name, size: a.size ?? 0, os: FILE_OS.find(([, re]) => re.test(a.name))?.[0] ?? null }));
  const mb = {};
  for (const f of files) { // the biggest build per system: small ones are usually updaters or add-ons
    const k = f.os ?? (files.length === 1 ? 'any' : null), n = Math.max(1, Math.round(f.size / 1048576));
    if (k && f.size && n > (mb[k] ?? 0)) mb[k] = n;
  }
  return { files: files.slice(0, 12), mb };
}
