// A reader's copy: the script as one web page that works with no internet, where a reader taps a
// line, writes a note, and sends back a small notes file. Opening that file adds the notes to the
// script as note lines. Pure.
import { creditOf } from '../model/ast';
import type { Block, Script } from '../model/ast';
import { autoHeads, isPrinted, profileOf } from '../model/formats';
import type { Profile } from '../model/formats';
import { gameWritten } from '../model/game';
import type { GameData } from '../model/game';
import { printed } from '../pagination/paginate';

export interface ReaderNote { blockId: string; line: string; note: string }
export interface ReaderNotes { scriptId: string; title: string; reader: string; at: string; notes: ReaderNote[] }

const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The lines a reader sees: what prints, as it prints, each with the id of its block. Notes are never shown. */
export function readerLines(list: readonly Block[], format: Profile, game?: GameData): { id: string; kind: string; text: string }[] {
  // A game script's links and conditions stand in its words here; a condition goes with the line it is about.
  const own = format.id === 'game', blocks = own ? gameWritten(list, game) : list, P: Profile = own ? { ...format, auto: {} } : format;
  const heads = autoHeads(blocks, P);
  const out: { id: string; kind: string; text: string }[] = [];
  let wait = '';
  let omitted = false;
  for (const b of blocks) {
    if (b.type === 'scene') omitted = !!b.omitted;
    if (!isPrinted(P, b.type)) continue;
    if (b.type === 'scene' && b.omitted) { out.push({ id: b.id, kind: 'scene', text: 'OMITTED' }); continue; }
    if (omitted && b.type !== 'section') continue;
    const text = printed(b, false, P, heads.get(b.id)).trim();
    if (own && b.id.endsWith('-note')) { const last = out[out.length - 1]; if (last && b.id === `${last.id}-note`) last.text += `\n${text}`; else wait = `${text}\n`; continue; }
    if (text || wait) out.push({ id: b.id, kind: b.type, text: wait + text });
    wait = '';
  }
  return out;
}

// The page's own script. It holds no words of the script: the title and the lines are read from the
// page itself, and everything it shows is set as text, never as HTML.
const PAGE_JS = `(function () {
  var d = document, body = d.body, id = body.getAttribute('data-id'), title = body.getAttribute('data-title');
  var notes = {}, key = 'scriptwright-notes-' + id, open = null;
  var who = d.getElementById('who'), count = d.getElementById('count'), all = d.getElementById('all'), said = d.getElementById('said'), raw = d.getElementById('raw');
  // The notes are kept in two places. A browser sometimes hands a page that was just reloaded an
  // empty localStorage for a moment (seen in Chrome with a page opened from a file); the tab's own
  // sessionStorage is not caught out that way. The newer of the two is used.
  var touched = false;
  function read(where) { try { var j = JSON.parse(window[where].getItem(key) || 'null'); return j && typeof j === 'object' ? j : null; } catch (e) { return null; } }
  function keep() {
    touched = true;
    var t = JSON.stringify({ who: who.value, all: all.value, notes: notes, at: new Date().getTime() });
    try { localStorage.setItem(key, t); } catch (e) { /* no storage here */ }
    try { sessionStorage.setItem(key, t); } catch (e) { /* no storage here */ }
  }
  function tally() {
    var n = 0, k;
    for (k in notes) if (notes[k]) n++;
    if (all.value.replace(/\\s+/g, '')) n++;
    count.textContent = n === 1 ? '1 note' : n + ' notes';
  }
  function show(p) {
    var old = p.nextSibling && p.nextSibling.className === 'said' ? p.nextSibling : null;
    var t = notes[p.getAttribute('data-id')];
    if (old) old.parentNode.removeChild(old);
    p.className = p.className.replace(/ noted/g, '') + (t ? ' noted' : '');
    if (t) { var s = d.createElement('div'); s.className = 'said'; s.textContent = t; p.parentNode.insertBefore(s, p.nextSibling); }
  }
  function shut() { if (open) { open.box.parentNode.removeChild(open.box); show(open.p); open = null; } }
  function edit(p) {
    shut();
    var old = p.nextSibling && p.nextSibling.className === 'said' ? p.nextSibling : null;
    if (old) old.parentNode.removeChild(old);
    var box = d.createElement('div'), ta = d.createElement('textarea'), ok = d.createElement('button'), no = d.createElement('button');
    box.className = 'box'; ta.rows = 3; ta.placeholder = 'Your note on this line'; ta.value = notes[p.getAttribute('data-id')] || '';
    ok.type = 'button'; ok.textContent = 'Keep the note'; ok.className = 'go';
    no.type = 'button'; no.textContent = 'Remove';
    ok.onclick = function () { var t = ta.value.replace(/^\\s+|\\s+$/g, ''); if (t) notes[p.getAttribute('data-id')] = t; else delete notes[p.getAttribute('data-id')]; keep(); tally(); shut(); };
    no.onclick = function () { delete notes[p.getAttribute('data-id')]; keep(); tally(); shut(); };
    box.appendChild(ta); box.appendChild(ok); box.appendChild(no);
    p.parentNode.insertBefore(box, p.nextSibling);
    open = { p: p, box: box };
    ta.focus();
  }
  var ps = d.querySelectorAll('p[data-id]'), i;
  for (i = 0; i < ps.length; i++) ps[i].onclick = function () { edit(this); };
  function fill(had) {
    who.value = had.who || ''; all.value = had.all || '';
    notes = had.notes && typeof had.notes === 'object' ? had.notes : {};
    for (var n = 0; n < ps.length; n++) show(ps[n]);
    tally();
  }
  function kept() {
    var a = read('localStorage'), b = read('sessionStorage');
    return a && b ? ((b.at || 0) > (a.at || 0) ? b : a) : a || b;
  }
  var had = kept();
  if (had) fill(had);
  // Nothing found: look once more shortly, unless the reader has started writing by then.
  else setTimeout(function () { var late = touched ? null : kept(); if (late) fill(late); }, 500);
  who.oninput = keep; all.oninput = function () { keep(); tally(); };
  tally();
  d.getElementById('send').onclick = function () {
    shut();
    var list = [], k, p;
    for (i = 0; i < ps.length; i++) { p = ps[i]; k = p.getAttribute('data-id'); if (notes[k]) list.push({ blockId: k, line: p.textContent, note: notes[k] }); }
    var whole = all.value.replace(/^\\s+|\\s+$/g, '');
    if (whole) list.push({ blockId: '', line: '', note: whole });
    if (!list.length) { said.textContent = 'There are no notes yet. Tap a line to write one.'; return; }
    var name = who.value.replace(/^\\s+|\\s+$/g, '') || 'A reader';
    var text = JSON.stringify({ about: 'Notes on a script, for its writer. In Scriptwright: menu, Open a file, and pick this file.', app: 'scriptwright', kind: 'reader-notes', v: 1, scriptId: id, title: title, reader: name, at: new Date().toISOString(), notes: list }, null, 1);
    var file = (title + ' - notes from ' + name).replace(/[\\\\/:*?"<>|\\u0000-\\u001f]/g, ' ').replace(/\\s+/g, ' ').slice(0, 90) + '.txt';
    raw.value = text; raw.parentNode.style.display = 'block';
    function down() {
      try {
        var a = d.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
        a.href = url; a.download = file; body.appendChild(a); a.click(); body.removeChild(a);
        said.textContent = 'Saved as "' + file + '". Send that file to the writer.';
      } catch (e) { said.textContent = 'This browser could not save a file. Copy the text below and send it to the writer instead.'; }
    }
    try {
      var f = new File([text], file, { type: 'text/plain' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: file }).then(function () { said.textContent = 'Shared. Thank you.'; }, down);
        return;
      }
    } catch (e) { /* fall through to a plain download */ }
    down();
  };
})();`;

const CSS = `body { margin: 0; background: #f4f1ea; color: #111; font: 16px/1.4 system-ui, sans-serif; }
#bar { position: sticky; top: 0; z-index: 2; background: #fffdf8; border-bottom: 1px solid #d8d2c4; padding: 10px 14px; }
#bar b { display: block; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#bar small { color: #555; }
#bar div { display: flex; gap: 8px; margin-top: 8px; align-items: center; }
input, textarea { box-sizing: border-box; width: 100%; padding: 11px 12px; border: 1px solid #b9b2a2; border-radius: 10px; font: inherit; background: #fff; color: #111; }
#who { flex: 1; min-width: 0; height: 46px; }
button { min-height: 46px; padding: 0 16px; border-radius: 12px; border: 1px solid #b9b2a2; background: #fff; color: #111; font: inherit; font-weight: 600; }
button.go, #send { background: #a8522f; border-color: #a8522f; color: #fff; flex: none; }
main { box-sizing: border-box; max-width: 46em; margin: 0 auto; padding: 18px 14px 40px; background: #fff; font: 15px/1.3 "Courier Prime", "Courier New", Courier, monospace; }
h1 { font: inherit; font-weight: bold; text-align: center; text-decoration: underline; margin: 24px 0 4px; }
.by { text-align: center; margin: 0 0 28px; }
p { margin: 12px 0 0; padding: 4px 6px; border-radius: 6px; white-space: pre-wrap; overflow-wrap: anywhere; cursor: pointer; border-left: 4px solid transparent; }
p.noted { border-left-color: #a8522f; background: #fbf1ea; }
.scene, .shot, .section { margin-top: 26px; font-weight: bold; }
.character { margin-left: 34%; margin-bottom: 0; }
.paren { margin: 0 0 0 24%; }
.dialogue { margin: 0 12% 0 14%; }
.transition { text-align: right; }
[data-fmt=stage] .character { margin-left: 0; text-align: center; }
[data-fmt=stage] .dialogue, [data-fmt=radio] .dialogue, [data-fmt=comic] .dialogue { margin: 0 0 0 8%; }
[data-fmt=stage] .action { margin-left: 20%; font-style: italic; }
[data-fmt=stage] .section, [data-fmt=sitcom] .section, [data-fmt=stage] .scene { text-align: center; text-decoration: underline; }
[data-fmt=radio] .character, [data-fmt=comic] .character { margin-left: 0; font-weight: bold; }
[data-fmt=radio] .paren, [data-fmt=comic] .paren { margin-left: 8%; }
.said, .box { margin: 4px 0 0 10px; padding: 8px 10px; border-radius: 10px; background: #fbf1ea; font: 15px/1.35 system-ui, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere; }
.box button { margin: 8px 8px 0 0; }
#end { max-width: 46em; margin: 0 auto; padding: 14px; }
#end label { display: block; font-weight: 600; margin-bottom: 6px; }
#said { font-weight: 600; margin: 10px 0; }
#rawbox { display: none; }
@media print { #bar, #end, .box { display: none; } body { background: none; } }`;

/**
 * The reader's copy as one web page: no internet, no other files. Every word of the script goes in
 * as escaped text; the page's script is the same for every script.
 */
export function readersCopy(script: Script): string {
  const P = profileOf(script.format);
  const title = script.titlePage.title || script.title;
  const by = [creditOf(script.titlePage), ...script.titlePage.author.split('\n')].map((l) => l.trim()).filter(Boolean);
  const body = readerLines(script.blocks, P, script.game).map((l) => `<p class="${esc(l.kind)}" data-id="${esc(l.id)}">${esc(l.text)}</p>`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} (reader's copy)</title>
<style>
${CSS}
</style></head>
<body data-id="${esc(script.id)}" data-title="${esc(title)}" data-fmt="${esc(P.id)}">
<div id="bar"><b>${esc(title)}</b><small>Tap any line to write a note on it. <span id="count">0 notes</span></small>
<div><input id="who" placeholder="Your name" aria-label="Your name"><button id="send" type="button">Send my notes</button></div></div>
<main>
<h1>${esc(title.toUpperCase())}</h1>
<div class="by">${by.map(esc).join('<br>')}</div>
${body}
</main>
<div id="end">
<label for="all">A note on the whole script</label>
<textarea id="all" rows="4" placeholder="What stayed with you, what lost you"></textarea>
<div id="said" role="status"></div>
<div id="rawbox"><label for="raw">Your notes as text, if the file did not save: copy all of it and send it to the writer</label><textarea id="raw" rows="5" readonly></textarea></div>
</div>
<script>
${PAGE_JS}
</script>
</body></html>
`;
}

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** A reader's notes file read back, or null when the text is not one. */
export function parseReaderNotes(text: string): ReaderNotes | null {
  if (!/^\s*\{/.test(text.slice(0, 40))) return null;
  let j: unknown;
  try { j = JSON.parse(text); } catch { return null; }
  if (!isObj(j) || j.app !== 'scriptwright' || j.kind !== 'reader-notes' || !str(j.scriptId) || !Array.isArray(j.notes)) return null;
  const notes = j.notes.filter(isObj).map((n) => ({ blockId: str(n.blockId), line: str(n.line), note: str(n.note).trim() })).filter((n) => n.note);
  return { scriptId: str(j.scriptId), title: str(j.title), reader: str(j.reader).replace(/\s+/g, ' ').trim().slice(0, 60) || 'A reader', at: str(j.at), notes };
}

const norm = (t: string): string => t.replace(/\s+/g, ' ').trim().toLowerCase();
const cut = (t: string, n: number): string => { const s = t.replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

export interface NotesAdded {
  blocks: Block[];
  /** Notes put after their line: found by the line's id, and found by its words because the id was gone. */
  placed: number; byText: number;
  /** Notes whose line is no longer in the script: gathered at the end. */
  lost: number;
  /** A note on the whole script, put at the end. */
  whole: number;
  /** Notes that were already in the script (the same file opened twice). */
  already: number;
}

/**
 * Adds a reader's notes to the script as note lines, each after the line it is about (after the
 * whole speech, so a name is never parted from what is said). `make` makes a new note block.
 */
export function addReaderNotes(blocks: readonly Block[], file: ReaderNotes, P: Profile, make: (text: string) => Block, game?: GameData): NotesAdded {
  const at = new Map(blocks.map((b, i) => [b.id, i]));
  const shown = new Map<string, number[]>();
  for (const l of readerLines(blocks, P, game)) { const k = norm(l.text); shown.set(k, [...(shown.get(k) ?? []), at.get(l.id)!]); }
  const have = new Set(blocks.filter((b) => b.type === 'note').map((b) => b.text));
  /** The last line of the speech (and of a side-by-side pair) that line i belongs to. */
  const speechEnd = (i: number): number => {
    let j = i;
    if (blocks[j].type === 'character' || blocks[j].type === 'paren' || blocks[j].type === 'dialogue') while (j + 1 < blocks.length && (blocks[j + 1].type === 'paren' || blocks[j + 1].type === 'dialogue')) j++;
    const g = blocks[j].dualGroup;
    if (g) while (j + 1 < blocks.length && blocks[j + 1].dualGroup === g) j++;
    return j;
  };
  const after = new Map<number, Block[]>();
  const end: Block[] = [];
  const used = new Set<number>();
  const r: NotesAdded = { blocks: [], placed: 0, byText: 0, lost: 0, whole: 0, already: 0 };
  const add = (list: Block[], text: string): boolean => { if (have.has(text)) { r.already++; return false; } have.add(text); list.push(make(text)); return true; };
  for (const n of file.notes) {
    if (!n.blockId && !n.line) { if (add(end, `${file.reader}, on the whole script: ${n.note}`)) r.whole++; continue; }
    let i = at.get(n.blockId);
    const found = i !== undefined;
    if (i === undefined) {
      const same = shown.get(norm(n.line)) ?? [];
      i = same.find((x) => !used.has(x)) ?? same[0];
    }
    if (i === undefined) { if (add(end, `${file.reader}, on a line that is no longer in the script (“${cut(n.line, 70)}”): ${n.note}`)) r.lost++; continue; }
    used.add(i);
    const j = speechEnd(i);
    const list = after.get(j) ?? [];
    if (add(list, `${file.reader}: ${n.note}`)) { if (found) r.placed++; else r.byText++; }
    if (list.length) after.set(j, list);
  }
  blocks.forEach((b, i) => { r.blocks.push(b, ...(after.get(i) ?? [])); });
  r.blocks.push(...end);
  return r;
}

/** What to say after the notes went in. */
export function notesSaid(file: ReaderNotes, r: NotesAdded): string {
  const n = r.placed + r.byText + r.lost + r.whole;
  if (!n) return r.already ? `${file.reader}’s notes are already in the script.` : 'There were no notes in that file.';
  const parts = [`${n === 1 ? '1 note' : `${n} notes`} from ${file.reader} added`];
  if (r.byText) parts.push(`${r.byText} found by ${r.byText === 1 ? 'its line’s' : 'their lines’'} words`);
  if (r.lost) parts.push(`${r.lost} at the end because ${r.lost === 1 ? 'its line is' : 'their lines are'} gone`);
  return `${parts.join(', ')}. Undo takes them out.`;
}
