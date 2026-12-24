// The book as plain text, Markdown, a word-processor file (RTF) and a web page. Pure.
import type { Script } from '../model/ast';
import { langOf } from '../model/book';
import { rtfRuns, rtfText } from '../formats/rich';
import { encode } from '../formats/xml';
import type { Run } from '../formats/emphasis';
import { aboutWords, slug } from './pages';
import { bookUnits, runsText, titleWords, unitName } from './text';
import { PAPER } from '../pagination/paginate';

/** Signs Markdown would read as marks, and a line that would become a list or a heading, kept as they were typed. */
const mdText = (t: string): string => t.replace(/[\\`*_[\]<>]/g, '\\$&');
const mdRuns = (runs: readonly Run[]): string => runs.map((r) => {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(r.text)!, s = r.bold && r.italic ? '***' : r.bold ? '**' : r.italic || r.underline ? '*' : '';
  return m[2] ? `${m[1]}${s}${mdText(m[2])}${s}${m[3]}` : r.text;
}).join('').replace(/^(\s*)([#+>~-])(?=\s|$)/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2'); // "1986. It was" begins a list; 1986\. does not

export function bookMarkdown(script: Script): string {
  const t = titleWords(script), out: string[] = [`# ${mdText(t.title)}`, ...(t.subtitle ? [`*${mdText(t.subtitle)}*`] : []), ...(t.author ? [`by ${mdText(t.author)}`] : [])];
  for (const u of bookUnits(script)) {
    if (u.role !== 'loose') out.push(`${u.kind === 'part' ? '#' : '##'} ${mdText(unitName(u)) || 'Untitled'}`);
    let verse: string[] = [];
    const close = () => { if (verse.length) out.push(verse.map((v) => `> ${v}`).join('  \n')); verse = []; };
    for (const l of u.lines) {
      if (l.kind === 'verse') { verse.push(mdRuns(l.runs)); continue; }
      close();
      if (l.kind === 'break') out.push('* * *');
      else if (l.kind === 'sub') out.push(`### ${mdRuns(l.runs)}`);
      else if (l.kind === 'quote') out.push(`> ${mdRuns(l.runs)}`);
      else if (l.runs.length) out.push(mdRuns(l.runs));
    }
    close();
  }
  return `${out.join('\n\n')}\n`;
}
/** The words alone, with an empty line between paragraphs. */
export function bookText(script: Script): string {
  const t = titleWords(script), out: string[] = [t.title.toUpperCase(), ...(t.subtitle ? [t.subtitle] : []), ...(t.author ? [`by ${t.author}`] : [])];
  for (const u of bookUnits(script)) {
    if (u.role !== 'loose') out.push(`\n\n${unitName(u)}`);
    let was = '';
    for (const l of u.lines) {
      const text = runsText(l.runs);
      if (l.kind === 'break') out.push('* * *');
      else if (l.kind === 'verse' && was === 'verse') out[out.length - 1] += `\n    ${text}`;
      else if (l.kind === 'verse') out.push(`    ${text}`);
      else if (text) out.push(text);
      was = l.kind;
    }
  }
  return `${out.join('\n\n')}\n`;
}

const tw = (inches: number) => Math.round(inches * 1440);
/** The manuscript once more, for word processors that do not read Word files. */
export function bookRtf(script: Script): string {
  const book = script.book, t = titleWords(script), paper = PAPER[script.paper], units = bookUnits(script).filter((u) => u.role !== 'copyright'), parts = units.some((u) => u.kind === 'part');
  const contact = [t.author, ...t.contact].filter((l, i, a) => l && a.indexOf(l) === i);
  const words = (r: readonly Run[]) => rtfRuns(book?.under ? r.map((x) => (x.italic ? { ...x, italic: undefined, underline: true } : x)) : [...r]);
  const out = [`{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0${book?.courier ? '\\fmodern\\fprq1 Courier New' : '\\froman\\fprq2 Times New Roman'};}}`,
    '{\\stylesheet{\\s0 Normal;}{\\s1\\qc\\outlinelevel0 heading 1;}{\\s2\\qc\\outlinelevel1 heading 2;}{\\s3 heading 3;}}',
    `\\paperw${tw(paper.w)}\\paperh${tw(paper.h)}\\margl1440\\margr1440\\margt1440\\margb1440\\headery720\\f0\\fs24\\sl-480\\slmult0`,
    `{\\info{\\title ${rtfText(t.title)}}${t.author ? `{\\author ${rtfText(t.author)}}` : ''}}`];
  // The details at the left and the word count at the right stand in one row.
  out.push(`{\\trowd\\cellx5760\\cellx${tw(paper.w - 2)}\\pard\\intbl\\sl-280\\slmult0 ${contact.map(rtfText).join('\\line ')}\\cell\\pard\\intbl\\qr\\sl-280\\slmult0 ${rtfText(aboutWords(script.blocks))}\\cell\\row}`, `\\pard\\qc\\sb3600\\sl-480\\slmult0 ${rtfText(t.title)}\\par`);
  for (const l of [t.subtitle, t.author ? `by ${t.author}` : '']) if (l) out.push(`\\pard\\qc\\sl-480\\slmult0 ${rtfText(l)}\\par`);
  const text = `\\sect\\sectd\\pgnrestart\\pgnstarts1{\\header\\pard\\qr ${slug(t) ? `${rtfText(slug(t))} / ` : ''}{\\field{\\*\\fldinst PAGE}{\\fldrslt 1}}\\par}`;
  const P = '\\pard\\sl-480\\slmult0';
  // A dedication and an epigraph before the story are pages that are not counted: page 1 is the first page of the text.
  const quiet = units.findIndex((u) => u.role !== 'dedication' && u.role !== 'epigraph'), begins = quiet < 0 ? units.length : quiet;
  units.forEach((u, i) => {
    if (i === begins) out.push(text);
    let fresh = i !== begins;
    if (!u.silent) { out.push(`${P}\\s${u.kind === 'part' || !parts ? 1 : 2}\\qc\\keepn${fresh ? '\\pagebb' : ''}\\sb3360\\sa480 ${rtfText(u.label)}${u.label && u.title.length ? '\\line ' : ''}${words(u.title)}\\par`); fresh = false; }
    // The lines of a dedication stand in the middle, a third of the way down.
    let low = i < begins ? '\\sb3600' : '';
    for (const l of u.lines) {
      if (l.kind === 'page') { fresh = true; continue; }
      const br = fresh ? '\\pagebb' : '';
      if (l.kind === 'gap') continue;
      fresh = false;
      if (l.kind === 'break') out.push(`${P}${br}\\qc\\keepn #\\par`);
      else out.push(`${P}${br}${low}${l.kind === 'p' && u.role === 'dedication' ? '\\qc' : l.kind === 'p' ? '\\fi720' : l.kind === 'centre' ? '\\qc' : l.kind === 'sub' ? '\\s3\\keepn' : '\\li720\\ri720'} ${l.kind === 'sub' ? rtfRuns([...l.runs], true) : words(l.runs)}\\par`);
      low = '';
    }
  });
  out.push('}');
  return out.join('\n');
}

const htmlRuns = (runs: readonly Run[]): string => runs.map((r) => {
  let t = encode(r.text).replace(/\n/g, '<br>');
  if (r.underline) t = `<u>${t}</u>`;
  if (r.italic) t = `<em>${t}</em>`;
  if (r.bold) t = `<strong>${t}</strong>`;
  return t;
}).join('');
/** One page for a browser: contents at the top, then the book. It asks for nothing from the internet. */
export function bookHtml(script: Script): string {
  const t = titleWords(script), units = bookUnits(script), listed = units.map((u, i) => ({ u, i })).filter(({ u }) => !u.silent && unitName(u));
  const body = units.map((u, i) => {
    const head = u.silent ? '' : u.label && u.title.length ? `<h2><small>${encode(u.label)}</small> ${htmlRuns(u.title)}</h2>` : unitName(u) ? `<h2>${u.title.length ? htmlRuns(u.title) : encode(u.label)}</h2>` : '';
    return `<section id="s${i}"${u.role === 'dedication' ? ' class="dedication"' : ''}>${head}\n${u.lines.map((l) => (l.kind === 'page' || l.kind === 'gap' ? '' : l.kind === 'break' ? '<p class="break">* * *</p>' : l.kind === 'sub' ? `<h3>${htmlRuns(l.runs)}</h3>` : `<p class="${l.kind}${l.flush ? ' first' : ''}">${htmlRuns(l.runs)}</p>`)).filter(Boolean).join('\n')}\n</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="${langOf(script.book).id}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${encode(t.title)}</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0; background: Canvas; color: CanvasText; font: 1.125rem/1.6 Georgia, "Times New Roman", serif; }
main { max-width: 34em; margin: 0 auto; padding: 8vh 1.25rem 15vh; }
header, h2, .break, .centre, .dedication { text-align: center; }
header { margin-bottom: 4em; } h1 { font-size: 2.2em; font-weight: normal; line-height: 1.15; margin: 0 0 .5em; } header p { margin: .3em 0; }
nav { margin: 0 0 5em; } nav ol { list-style: none; padding: 0; } nav li { margin: .35em 0; } nav .part { margin-top: 1em; font-style: italic; }
h2 { font-size: 1.6em; font-weight: normal; line-height: 1.25; margin: 5em 0 2em; } h2 small { display: block; font-size: .6em; letter-spacing: .1em; text-transform: uppercase; margin-bottom: .6em; }
h3 { margin: 2em 0 .5em; font-size: 1em; } p { margin: 0; } .p { text-indent: 1.5em; } .p.first { text-indent: 0; }
.quote, .verse { margin: 0 1.6em; } .p + .quote, .p + .verse, .quote + .p, .verse + .p { margin-top: 1em; } .break { margin: 1.4em 0; } .centre { margin: 1em 0; } .dedication { margin: 5em 0; font-style: italic; }
@media print { h2 { page-break-before: always; } }
</style></head>
<body><main>
<header><h1>${encode(t.title)}</h1>${t.subtitle ? `<p><em>${encode(t.subtitle)}</em></p>` : ''}${t.author ? `<p>${encode(t.author)}</p>` : ''}</header>
${listed.length > 1 ? `<nav aria-label="Contents"><ol>${listed.map(({ u, i }) => `<li${u.kind === 'part' ? ' class="part"' : ''}><a href="#s${i}">${encode(unitName(u))}</a></li>`).join('')}</ol></nav>\n` : ''}${body}
</main></body></html>
`;
}
