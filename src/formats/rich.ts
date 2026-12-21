// The script as a word-processor file (RTF) and as a web page (HTML): Courier, the screenplay's
// margins, bold, italic and underline. For sending to someone who has no screenwriting app. Pure.
import type { Script } from '../model/ast';
import { scenes as findScenes } from '../model/rules';
import { LAYOUT, PAPER } from '../pagination/paginate';
import { toRuns } from './emphasis';
import type { Run } from './emphasis';

type Kind = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot' | 'section' | 'centered';
interface Line { kind: Kind; runs: Run[]; number?: string }

const CENTERED = /^>\s*([\s\S]*?)\s*<$/;
/** What is printed, line by line, with its emphasis. Notes, synopses and page breaks are left out. */
function printable(script: Script): Line[] {
  const numbers = new Map(findScenes(script.blocks).map((s) => [s.id, s.n]));
  const out: Line[] = [];
  let omitted = false;
  for (const b of script.blocks) {
    if (b.type === 'scene') omitted = !!b.omitted;
    if (b.type === 'note' || b.type === 'synopsis' || b.type === 'pageBreak') continue;
    if (b.type === 'scene' && b.omitted) { out.push({ kind: 'scene', runs: [{ text: 'OMITTED' }], number: numbers.get(b.id) }); continue; }
    if (omitted && b.type !== 'section') continue;
    const centered = b.type === 'action' && CENTERED.test(b.text);
    const upper = b.type === 'scene' || b.type === 'character' || b.type === 'transition' || b.type === 'shot';
    let text = (centered ? b.text.replace(CENTERED, '$1') : b.text).replace(/\[\[[\s\S]*?\]\]/g, '');
    if (b.type === 'character') text = text.replace(/\^\s*$/, '');
    if (b.type === 'section') text = text.replace(/^#+\s*/, '');
    let runs = toRuns(text.trim()).map((r) => (upper ? { ...r, text: r.text.toUpperCase() } : r));
    if (!runs.some((r) => r.text.trim())) continue;
    if (b.type === 'paren') runs = /^\(.*\)$/.test(runs.map((r) => r.text).join('')) ? runs : [{ text: '(' }, ...runs, { text: ')' }];
    out.push({ kind: centered ? 'centered' : (b.type as Kind), runs, number: b.type === 'scene' ? numbers.get(b.id) : undefined });
  }
  return out;
}
const titleLines = (s: Script): string[] => [s.titlePage.title || s.title, s.titlePage.credit, ...s.titlePage.author.split('\n'), ...s.titlePage.source.split('\n')].map((l) => l.trim()).filter(Boolean);
const footLines = (s: Script): string[] => [...s.titlePage.draft.split('\n'), ...s.titlePage.contact.split('\n')].map((l) => l.trim()).filter(Boolean);

// ---------- RTF ----------
const rtfText = (t: string): string => {
  let out = '';
  for (const ch of t) {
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

export function writeRtf(script: Script): string {
  const paper = PAPER[script.paper];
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
  for (const l of printable(script)) {
    const heavy = l.kind === 'scene' || l.kind === 'section';
    out.push(`\\pard${para[l.kind]} ${l.number ? rtfText(l.number) + '\\tab ' : ''}${rtfRuns(l.runs, heavy)}\\par`);
  }
  out.push('}');
  return out.join('\n');
}

// ---------- HTML ----------
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const htmlRuns = (runs: Run[]): string => runs.map((r) => {
  let t = esc(r.text).replace(/\n/g, '<br>');
  if (r.underline) t = `<u>${t}</u>`;
  if (r.italic) t = `<i>${t}</i>`;
  if (r.bold) t = `<b>${t}</b>`;
  return t;
}).join('');

export function writeHtml(script: Script): string {
  const title = titleLines(script), foot = footLines(script);
  const body = printable(script).map((l) => `<p class="${l.kind}">${l.number ? `<span class="no">${esc(l.number)}</span>` : ''}${htmlRuns(l.runs)}</p>`).join('\n');
  const head = script.titlePage.title || script.titlePage.author
    ? `<header><h1>${esc((title[0] ?? '').toUpperCase())}</h1>${title.slice(1).map((l) => `<p>${esc(l)}</p>`).join('')}${foot.length ? `<address>${foot.map(esc).join('<br>')}</address>` : ''}</header>\n`
    : '';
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
@media (max-width: 700px) { main { padding: 24px 16px; } .character { margin-left: 35%; } .paren { margin-left: 25%; } .dialogue { margin-left: 15%; max-width: 70%; } .no { position: static; margin-right: 1ch; } header { min-height: 60vh; padding-top: 20vh; } }
@media print { body { background: none; } main { padding: 0; max-width: none; } header { page-break-after: always; } .scene, .character { page-break-after: avoid; } @page { margin: 1in 1in 1in 1.5in; } }
</style></head>
<body><main>
${head}${body}
</main></body></html>
`;
}
