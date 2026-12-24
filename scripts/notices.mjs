// Is a project over, and what does it say about that itself?
//  movedNotice()  reads a README/description for "discontinued", "moved to", "no longer maintained"...
//  takedown()     turns GitHub's "access blocked" answer into who, when and a link to the notice
import { squash } from './infer.mjs';

const MOVED = /no longer (the current project|maintained|developed|being (developed|maintained|updated)|supported|updated|actively (developed|maintained))|(project|repo(sitory)?|development) (is|has been|was) (discontinued|deprecated|abandoned|archived|superseded|retired)|(project|repo(sitory)?|development) (has )?moved (in)?to|project has moved\b|(continues|goes on|lives on|carries on) (as|at|in)\b|superseded by|\bis (now )?(discontinued|deprecated|unmaintained)\b|merged (in)?to\b.{0,40}\b(project|repo)/gi;
const plain = (t) => t.replace(/<[^>]*>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[!\w+\]/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>|]+/g, ' ').replace(/\s+/g, ' ').trim();

// A notice only counts when it's about the project itself. "XSEmu Core is discontinued" is one part of
// XSEmu, "inspired by MailHog, which is no longer maintained" is another tool, and "the original author's
// project is no longer maintained" is what a fork says about the project it carries on.
function aboutItself(before, match, names) {
  const lead = plain(before).split(/(?<=[.!?:])\s+(?=\S)/).pop().replace(/^[^\p{L}\p{N}]+/u, '');
  const subject = /[.!?:]$/.test(lead) ? '' : lead; // the match starts a sentence of its own
  if (!subject) return true;
  if (/\b(original|upstream|which|author|earlier|older|old|previous|inspired|they|these|those|branch|version|builds)\b/i.test(subject)) return false;
  if (/^(this|the|our|project|work|development|maintenance|support|it)$/i.test(subject) || /^(work|development|maintenance|support|it)\b/i.test(subject)) return true;
  if (/\b(this|the|our)\s+(\S+\s+){0,2}(project|repo|repository|port|recomp\w*|build|decomp\w*|fork|game|app|tool)\b/i.test(`${subject} ${match}`)) return true;
  const s = squash(subject.replace(/\s+(is|has|was|are|been|now|currently)\b.*$/i, '').replace(/\s+(is|has|was)$/i, ''));
  return s.length >= 3 && names.some((n) => squash(n).includes(s));
}

// The paragraph around a match: a heading, a callout and the text below it are separate ones.
function paragraph(text, at) {
  const lines = text.split('\n'), kind = (l) => (/^\s*$|^\s*>\s*$|^\s*>?\s*\[!\w+\]\s*$/.test(l) ? '' : /^\s*>?\s*#/.test(l) ? 'h' : /^\s*>/.test(l) ? 'q' : 'p');
  let i = 0, pos = 0;
  while (pos + lines[i].length < at) pos += lines[i++].length + 1;
  const k = kind(lines[i]); let a = i, b = i;
  if (k !== 'h') { while (a > 0 && kind(lines[a - 1]) === k) a--; while (b < lines.length - 1 && kind(lines[b + 1]) === k) b++; }
  const start = lines.slice(0, a).join('\n').length + (a ? 1 : 0);
  return { start, end: start + lines.slice(a, b + 1).join('\n').length };
}

export function movedNotice(readme, description, name = '') {
  const [d, r] = [notice('', description, name), notice(readme, '', name)];
  return d && r ? { ...d, links: [...d.links, ...r.links], to: d.to ?? r.to, quote: r.quote ?? d.quote } : d ?? r;
}
function notice(readme, description, name) {
  const head = String(readme ?? '').replace(/<!--[\s\S]*?-->/g, '').slice(0, 2500);
  const names = [name, plain(head.match(/^\s*#\s+(.+)$/m)?.[1] ?? '')].filter(Boolean);
  for (const [text, isDesc] of [[String(description ?? ''), true], [head, false]]) {
    for (const m of text.matchAll(MOVED)) {
      // In a README it has to be an actual notice: a > callout, a heading or bold text, not prose,
      // a table row or a bullet list ("Switch build (unmaintained)").
      const from = text.lastIndexOf('\n', m.index) + 1;
      if (!isDesc) {
        const end = text.indexOf('\n', m.index), line = text.slice(from, end < 0 ? undefined : end);
        if (!/^\s*(>|#)/.test(line) && !/\*\*[^*]*$/.test(text.slice(from, m.index)) && !/^\W*this (project|repo)/i.test(plain(line))) continue;
      }
      const para = paragraph(text, m.index);
      if (!aboutItself(text.slice(para.start, m.index), m[0], names)) continue;
      const after = text.slice(Math.max(0, m.index - 300), m.index + 900);
      const links = [...after.matchAll(/https?:\/\/[^\s)<>"'\]*]+/g)].map((x) => x[0].replace(/[.,;:]+$/, ''));
      // Where it went, only when the notice says "moved to / superseded by / continues in <link>".
      const rest = text.slice(m.index, m.index + 400);
      const to = rest.match(/\b(?:moved\s+(?:in)?to|superseded by|replaced by|continues?\s+(?:\w+\s+){0,3}(?:in|at|on|as)|goes on as)\b[^.\n]{0,90}?\n?[^.\n]{0,90}?(https?:\/\/[^\s)<>"'\]*]+)/i)?.[1].replace(/[.,;:]+$/, '') ?? null;
      const said = plain(text.slice(para.start, para.end)).split(/(?<=[.!?])\s+/), at = said.findIndex((x) => x.toLowerCase().includes(plain(m[0]).toLowerCase()));
      const quote = (at >= 0 ? said[at] : '').slice(0, 220).trim();
      return { phrase: m[0], links, to, quote: quote.length > 12 ? quote.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+([,.])/g, '$1') : null };
    }
  }
  return null;
}

const CLAIMANT = [[/take-?two|rockstar/, 'Take-Two Interactive'], [/bandai/, 'Bandai Namco'], [/nintendo/, 'Nintendo'], [/sega/, 'Sega'], [/sony|playstation/, 'Sony'], [/capcom/, 'Capcom'], [/square-?enix/, 'Square Enix'], [/konami/, 'Konami'], [/microsoft|xbox/, 'Microsoft'], [/ubisoft/, 'Ubisoft'], [/electronic-?arts|\bea\b/, 'Electronic Arts']];
export function takedown(block) {
  if (block?.reason !== 'dmca') return null;
  const file = String(block.html_url ?? '').toLowerCase().split('/').pop();
  return { on: block.created_at?.slice(0, 10), by: CLAIMANT.find(([re]) => re.test(file))?.[1], url: /^https:\/\/github\.com\/github\/dmca\//.test(block.html_url ?? '') ? block.html_url : undefined };
}
