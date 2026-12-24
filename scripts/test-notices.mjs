// Real notices, shortened. Run: node scripts/test-notices.mjs
import { movedNotice, takedown } from './notices.mjs';
const cases = [ // name, README, description, over?, moved to
  ['XSEmu', '# XSEmu\n**A Windows launcher.**\n> **XSEmu Core is discontinued.** Development stopped on 7 December 2026 for lack of funding. XSEmu Launcher remains in active development.', '', false],
  ['mailpit', '# Mailpit\nMailpit was originally **inspired** by MailHog which is [no longer maintained](https://github.com/mailhog/MailHog/issues/442) and hasn\'t seen updates.', '', false],
  ['AnotherLetsGoRecomp', '> [!NOTE]\n> **This is a hard fork of [Let\'s Go Recomp](https://github.com/raulzrrs/letsgo-recomp) by raulzrrs.** The original\n> author appears to be inactive and the project no longer maintained, so development continues here.', '', false],
  ['dxx-3ds', '# dxx\n| `stereo-3d` | **DEPRECATED** — superseded by `master`. Kept only for history. |\n\n> [!WARNING]\n> **`stereo-3d` is deprecated.** Stereoscopic 3D was merged into `master`', '', false],
  ['gd-melee-workspace', '# GD\'s Melee\n> The [releases page](https://x.y/z) holds the 0.2 and 0.3 builds of the earlier **C** port (`pc-port`). They still work but are no longer developed; new builds come from the Rust engine.', '', false],
  ['nx2navi', '# NX2navi\n> [!IMPORTANT]\n> **NX2navi is no longer the current project. NX2navi and Triforce have merged and go on as Triforce.**\n> Get Triforce from https://triforceproject.com.', '', true],
  ['mcla-recomp', '# MCLA: a fork of mcla-recomp\n> [!IMPORTANT]\n> **This project has moved to [LARecomp](https://github.com/mzzvxm/LARecomp).** v0.4.0 was the last release.', '', true, 'https://github.com/mzzvxm/LARecomp'],
  ['pocketbase', '**⚠️ The repo has moved to https://ganigeorgiev.com/pocketbase/pocketbase.**\n\n---', '', true, 'https://ganigeorgiev.com/pocketbase/pocketbase'],
  ['gardens-of-kadesh', '# Welcome to the Gardens of Kadesh\n\n**📣⚠️The GoK project is currently on hold, and no longer actively maintained!⚠️**', '', true],
  ['unicorn_overlord_pc', '# Unicorn Overlord\nasks which one to use ([details](#x)).\n\n> **No longer developed.** Older builds are on the releases page.', '', true],
  ['PokemonStadiumRecomp', '# PS\n\n## ⚠️ Project Status: No Longer Maintained\n\n**As of August 2026, this project is no longer maintained.** The repository stays up.', '', true],
  ['refrightened', '# Scooby-Doo: Refrightened\n> **Refrightened is no longer updated.** Development continues in **[FrightWorks](https://github.com/FrightWorks/FrightWorks-no100f)** by Loneranger419.', '', true, 'https://github.com/FrightWorks/FrightWorks-no100f'],
  ['minio', '> [!NOTE]\n> **THIS REPOSITORY IS NO LONGER MAINTAINED.**\n>\n> **Alternatives:**', '', true],
  ['continue', '# C\n## What is Continue?\n> _Note: The `continuedev/continue` repository is no longer actively maintained and is read-only for all users._', '', true],
  ['DKC2Recomp', '', 'Superseded by elliotttate/DKC2Recomp — static recompilation of Donkey Kong Country 2', true],
  ['YuGiOh', '# Yu-Gi-Oh!\n> [!IMPORTANT]\n> **This project has moved.** Development continues in\n> **[Yu-Gi-Oh! Forbidden Memories Recompiled](https://github.com/Unchiga/Yu-Gi-Oh-Forbidden-Memories-Recompiled)**,', '', true, 'https://github.com/Unchiga/Yu-Gi-Oh-Forbidden-Memories-Recompiled'],
  ['pre2_port', '# P\n> **This project has been superseded by [pre2_definitive](https://github.com/missingno7/pre2_definitive)**,', '', true, 'https://github.com/missingno7/pre2_definitive'],
  ['MOHFrontline-GC-RECOMP', '# 🚀 THIS PROJECT HAS MOVED TO GEKKOAOT\n\n### **This repository is archived in spirit and no longer maintained.**', '', true],
  ['freeablo', '# Project is Archived\nIt was fun, but', '', true],
  ['ssx-tricky-pc', '# SSX\n> [!WARNING]\n> **Work in progress, and no longer developed here.** When development stopped', '', true],
];
let bad = 0;
for (const [name, readme, desc, over, to] of cases) {
  const r = movedNotice(readme, desc, name);
  const ok = !!r === over && (to === undefined || r?.to === to);
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name.padEnd(24), r ? `${r.quote} -> ${r.to}` : '-');
}
const t = takedown({ reason: 'dmca', created_at: '2026-12-22T18:17:59Z', html_url: 'https://github.com/github/dmca/blob/master/2026/12/2026-12-22-take-two.md' });
if (t.by !== 'Take-Two Interactive' || t.on !== '2026-12-22' || takedown({ reason: 'tos' })) { bad++; console.log('BAD takedown', t); }
console.log(bad ? `${bad} wrong` : `all ${cases.length + 1} right`);
process.exit(bad ? 1 : 0);
