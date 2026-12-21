// The script as a word-processor file (RTF) and as a web page (HTML): Courier, the screenplay's
// margins, bold, italic and underline. For sending to someone who has no screenwriting app. Pure.
import type { Script } from '../model/ast';
import { SCREENPLAY, TEXT_LEFT, autoHeads, profileOf } from '../model/formats';
import type { El, Profile } from '../model/formats';
import { scenes as findScenes } from '../model/rules';
import { LAYOUT, PAPER } from '../pagination/paginate';
import { toRuns } from './emphasis';
import type { Run } from './emphasis';
import { xmlSafe } from './xml';

type Kind = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot' | 'section' | 'centered';
interface Line {
  kind: Kind; runs: Run[]; number?: string;
  /** Formats that print the name beside the speech: the name, and the cue's number where they are counted. */
  who?: string; no?: string;
  /** A name with nothing said under it, in such a format. */
  alone?: boolean;
}

const CENTERED = /^>\s*([\s\S]*?)\s*<$/;
/** What is printed, line by line, with its emphasis. Notes, synopses and page breaks are left out. */
function printable(script: Script, P: Profile = SCREENPLAY): Line[] {
  const numbers = new Map(P.sceneNumbers ? findScenes(script.blocks).map((s) => [s.id, s.n]) : []);
  const heads = autoHeads(script.blocks, P);
  const out: Line[] = [];
  let omitted = false;
  // The name waiting for its speech, and the count of cues in this scene (a comic page).
  let who: string | null = null, cue = 0;
  const alone = () => { if (who !== null) { out.push({ kind: 'character', runs: [{ text: who }], alone: true }); who = null; } };
  for (const b of script.blocks) {
    if (b.type === 'scene') { omitted = !!b.omitted; cue = 0; }
    if (b.type !== 'paren' && b.type !== 'dialogue' && b.type !== 'note') alone();
    if (b.type === 'note' || b.type === 'synopsis' || b.type === 'pageBreak') continue;
    if (b.type === 'scene' && b.omitted) { out.push({ kind: 'scene', runs: [{ text: 'OMITTED' }], number: numbers.get(b.id) }); continue; }
    if (omitted && b.type !== 'section') continue;
    const centered = b.type === 'action' && CENTERED.test(b.text);
    const el = (P.el as Partial<Record<string, El>>)[b.type];
    const upper = P === SCREENPLAY ? b.type === 'scene' || b.type === 'character' || b.type === 'transition' || b.type === 'shot' : !!el?.caps;
    let text = (centered ? b.text.replace(CENTERED, '$1') : b.text).replace(/\[\[[\s\S]*?\]\]/g, '');
    if (b.type === 'character') text = text.replace(/\^\s*$/, '');
    if (b.type === 'section') text = text.replace(/^#+\s*/, '');
    let runs = toRuns(text.trim()).map((r) => (upper ? { ...r, text: r.text.toUpperCase() } : r));
    const head = heads.get(b.id);
    if (head) runs = runs.some((r) => r.text.trim()) ? [{ text: `${head}: ` }, ...runs] : [{ text: head }];
    if (!runs.some((r) => r.text.trim())) continue;
    if (P.beside && b.type === 'character') { who = runs.map((r) => r.text).join('') + ':'; continue; }
    if (b.type === 'paren' || (el?.parens && !centered)) runs = /^\(.*\)$/.test(runs.map((r) => r.text).join('')) ? runs : [{ text: '(' }, ...runs, { text: ')' }];
    const line: Line = { kind: centered ? 'centered' : (b.type as Kind), runs, number: b.type === 'scene' ? numbers.get(b.id) : undefined };
    if (who !== null) { line.who = who; who = null; if (P.number === 'scene') line.no = String(++cue); }
    out.push(line);
  }
  alone();
  return out;
}
const titleLines = (s: Script): string[] => [s.titlePage.title || s.title, s.titlePage.credit, ...s.titlePage.author.split('\n'), ...s.titlePage.source.split('\n')].map((l) => l.trim()).filter(Boolean);
const footLines = (s: Script): string[] => [...s.titlePage.draft.split('\n'), ...s.titlePage.contact.split('\n')].map((l) => l.trim()).filter(Boolean);

// ---------- RTF ----------
const rtfText = (t: string): string => {
  let out = '';
  // Control characters mean nothing in a script and can cut an RTF file short where it is read.
  for (const ch of xmlSafe(t)) {
    const c = ch.codePointAt(0)!;
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (ch === '\n') out += '\\line ';
    else if (c < 128) out += ch;
    else if (c < 65536) out += `\\u${c > 32767 ? c - 65536 : c}?`;
    else { const v = c - 0x10000; out += `\\u${(0xd800 + (v >> 10)) - 65536}?\\u${(0xdc00 + (v & 0x3ff)) - 65536}?`; }
  }
  return out;
};
const rtfRuns = (runs: Run[], bold = false): string => runs.map((r) => {
  const on = `${bold || r.bold ? '\\b' : ''}${r.italic ? '\\i' : ''}${r.underline ? '\\ul' : ''}`;
  return on ? `{${on} ${rtfText(r.text)}}` : rtfText(r.text);
}).join('');
const tw = (inches: number) => Math.round(inches * 1440);

/** The paragraph settings of one kind of line in a format other than the screenplay. */
function rtfPara(P: Profile, kind: Kind, right: number): string {
  if (kind === 'centered') return `\\sb240\\li0\\ri0\\qc`;
  const el = P.el[kind];
  const li = el.align ? 0 : tw(el.left - TEXT_LEFT);
  const ri = el.align ? 0 : Math.max(0, tw(right - el.left - el.width / 10));
  return `\\sb${el.before * 240}\\li${li}\\ri${ri}${el.align === 'center' ? '\\qc' : el.align === 'right' ? '\\qr' : ''}`
    + `${kind === 'scene' || kind === 'section' || kind === 'character' ? '\\keepn' : ''}${el.newPage ? '\\pagebb' : ''}${el.double ? '\\sl-480\\slmult0' : ''}`;
}

export function writeRtf(script: Script): string {
  const paper = PAPER[script.paper];
  const P = profileOf(script.format);
  const right = Math.min(LAYOUT.right, paper.w - 1);
  // Indents are measured from the left margin (1.5 inches).
  const li = (x: number) => tw(x - 1.5), ri = (chars: number, x: number) => Math.max(0, tw(right - x - chars / 10));
  const para: Record<Kind, string> = {
    scene: `\\sb480\\li0\\ri0\\keepn`, action: `\\sb240\\li0\\ri0`, shot: `\\sb480\\li0\\ri0\\keepn`, section: `\\sb480\\li0\\ri0\\keepn`,
    character: `\\sb240\\li${li(LAYOUT.character)}\\ri0\\keepn`, paren: `\\sb0\\li${li(LAYOUT.paren)}\\ri${ri(25, LAYOUT.paren)}\\keepn`,
    dialogue: `\\sb0\\li${li(LAYOUT.dialogue)}\\ri${ri(35, LAYOUT.dialogue)}`, transition: `\\sb240\\li0\\ri0\\qr`, centered: `\\sb240\\li0\\ri0\\qc`,
  };
  const out = [`{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fmodern\\fprq1 Courier Prime;}{\\f1\\fmodern\\fprq1 Courier New;}}`,
    `\\paperw${tw(paper.w)}\\paperh${tw(paper.h)}\\margl${tw(1.5)}\\margr${tw(paper.w - right)}\\margt${tw(1)}\\margb${tw(1)}\\f0\\fs24\\sl-240\\slmult0`,
    `{\\info{\\title ${rtfText(script.titlePage.title || script.title)}}}`];
  const title = titleLines(script);
  if (script.titlePage.title || script.titlePage.author) {
    out.push(`\\pard\\qc\\sb3600 {\\b\\ul ${rtfText((title[0] ?? '').toUpperCase())}}\\par`);
    for (const l of title.slice(1)) out.push(`\\pard\\qc\\sb240 ${rtfText(l)}\\par`);
    const foot = footLines(script);
    if (foot.length) out.push(`\\pard\\sb2880 ${foot.map(rtfText).join('\\line ')}\\par`);
    out.push('\\page');
  }
  if (P !== SCREENPLAY) {
    // Any other format: every kind of line set out by the format's profile, as on the printed page.
    const name = tw(P.el.character.left - TEXT_LEFT), speech = tw(P.el.dialogue.left - TEXT_LEFT);
    for (const l of printable(script, P)) {
      const el = l.kind === 'centered' ? P.el.action : P.el[l.kind];
      const on = `${el.bold ? '\\b' : ''}${el.italic ? '\\i' : ''}${el.underline ? '\\ul' : ''}`;
      const words = on ? `{${on} ${rtfRuns(l.runs)}}` : rtfRuns(l.runs);
      if (l.who !== undefined) out.push(`\\pard\\sb240\\li${speech}\\fi-${speech}\\ri0\\tx${name}\\tx${speech} ${l.no ? rtfText(l.no) + '.' : ''}\\tab ${rtfText(l.who)}\\tab ${words}\\par`);
      else if (l.alone) out.push(`\\pard\\sb240\\li${name}\\ri0\\keepn ${words}\\par`);
      else out.push(`\\pard${rtfPara(P, l.kind, right)} ${words}\\par`);
    }
    out.push('}');
    return out.join('\n');
  }
  for (const l of printable(script)) {
    const heavy = l.kind === 'scene' || l.kind === 'section';
    out.push(`\\pard${para[l.kind]} ${l.number ? rtfText(l.number) + '\\tab ' : ''}${rtfRuns(l.runs, heavy)}\\par`);
  }
  out.push('}');
  return out.join('\n');
}

// ---------- HTML ----------
const esc = (t: string) => xmlSafe(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const htmlRuns = (runs: Run[]): string => runs.map((r) => {
  let t = esc(r.text).replace(/\n/g, '<br>');
  if (r.underline) t = `<u>${t}</u>`;
  if (r.italic) t = `<i>${t}</i>`;
  if (r.bold) t = `<b>${t}</b>`;
  return t;
}).join('');

/** The style sheet lines for a format other than the screenplay, from its profile. */
function formatCss(P: Profile): string {
  const kinds: Kind[] = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot', 'section'];
  const rules = kinds.map((k) => {
    const el = P.el[k as Exclude<Kind, 'centered'>];
    return `.${k} { margin: ${el.before * 12}pt 0 0 ${el.align ? '0' : `calc(var(--in) * ${+(el.left - TEXT_LEFT).toFixed(2)})`}; max-width: ${el.align ? 'none' : `${el.width / 10}in`}; text-align: ${el.align ?? 'left'}; font-weight: ${el.bold ? 'bold' : 'normal'}; font-style: ${el.italic ? 'italic' : 'normal'}; text-decoration: ${el.underline ? 'underline' : 'none'};${el.double ? ' line-height: 24pt;' : ''} }`;
  });
  const name = +(P.el.character.left - TEXT_LEFT).toFixed(2), speech = +(P.el.dialogue.left - TEXT_LEFT).toFixed(2);
  rules.push(`main { --in: 1in; }`, `.cue { position: relative; margin: 12pt 0 0; padding-left: calc(var(--in) * ${speech}); max-width: ${P.el.dialogue.width / 10}in; }`,
    `.cue .who { position: absolute; left: calc(var(--in) * ${name}); }`, `.cue .n { position: absolute; left: 0; }`,
    `@media (max-width: 700px) { main { --in: 9vw; } .cue .who { position: static; display: block; margin-left: calc(var(--in) * ${name - speech}); } }`,
    `@media print { ${kinds.filter((k) => P.el[k as Exclude<Kind, 'centered'>].newPage).map((k) => `.${k}`).join(', ') || '.none'} { page-break-before: always; } main > p:first-of-type { page-break-before: avoid; } }`);
  return rules.join('\n');
}

export function writeHtml(script: Script): string {
  const title = titleLines(script), foot = footLines(script);
  const P = profileOf(script.format);
  const body = P === SCREENPLAY
    ? printable(script).map((l) => `<p class="${l.kind}">${l.number ? `<span class="no">${esc(l.number)}</span>` : ''}${htmlRuns(l.runs)}</p>`).join('\n')
    : printable(script, P).map((l) => (l.who !== undefined
      ? `<p class="cue">${l.no ? `<span class="n">${esc(l.no)}.</span>` : ''}<span class="who">${esc(l.who)}</span> ${l.kind === 'paren' ? `<i>${htmlRuns(l.runs)}</i>` : htmlRuns(l.runs)}</p>`
      : `<p class="${l.kind}">${htmlRuns(l.runs)}</p>`)).join('\n');
  const head = script.titlePage.title || script.titlePage.author
    ? `<header><h1>${esc((title[0] ?? '').toUpperCase())}</h1>${title.slice(1).map((l) => `<p>${esc(l)}</p>`).join('')}${foot.length ? `<address>${foot.map(esc).join('<br>')}</address>` : ''}</header>\n`
    : '';
  const small = P === SCREENPLAY
    ? `@media (max-width: 700px) { main { padding: 24px 16px; } .character { margin-left: 35%; } .paren { margin-left: 25%; } .dialogue { margin-left: 15%; max-width: 70%; } .no { position: static; margin-right: 1ch; } header { min-height: 60vh; padding-top: 20vh; } }`
    : `${formatCss(P)}\n@media (max-width: 700px) { main { padding: 24px 16px; } header { min-height: 60vh; padding-top: 20vh; } }`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(script.titlePage.title || script.title)}</title>
<style>
body { margin: 0; background: #f4f1ea; color: #111; }
main { box-sizing: border-box; max-width: 8.5in; margin: 0 auto; padding: 1in 1in 1in 1.5in; background: #fff; font: 12pt/1 "Courier Prime", "Courier New", Courier, monospace; line-height: 12pt; }
p { margin: 12pt 0 0; white-space: pre-wrap; }
header { min-height: 9in; text-align: center; padding-top: 2.6in; box-sizing: border-box; position: relative; }
h1 { font: inherit; font-weight: bold; text-decoration: underline; margin: 0 0 36pt; }
address { position: absolute; left: 0; bottom: 0; text-align: left; font-style: normal; }
.scene, .shot, .section { margin-top: 24pt; font-weight: bold; position: relative; }
.no { position: absolute; left: -0.75in; }
.character { margin-left: 2.2in; }
.paren { margin: 0 0 0 1.6in; max-width: 2.5in; }
.dialogue { margin: 0 0 0 1in; max-width: 3.5in; }
.transition { text-align: right; }
.centered { text-align: center; }
${small}
@media print { body { background: none; } main { padding: 0; max-width: none; } header { page-break-after: always; } .scene, .character { page-break-after: avoid; } @page { margin: 1in 1in 1in 1.5in; } }
</style></head>
<body><main>
${head}${body}
</main></body></html>
`;
}
