// The writing page: one editable area with a <div> per block. The browser handles typing inside a
// block; Enter, Tab, Backspace at an edge, paste, undo and element changes are handled here, and the
// page is read back into blocks. The blocks are the truth; the page is only how they are shown.
import { BLOCK_TYPES, activeRevision, editBlock, makeBlock as plainBlock, uid } from '../model/ast';
import type { Block, BlockType } from '../model/ast';
import { normalizeDual, toggleDual } from '../model/dual';
import { SCREENPLAY, isLyric } from '../model/formats';
import type { Profile } from '../model/formats';
import { isBreak, splitChapter } from '../model/book';
import { becomes, cutAt, marked, proseBlocks, smarten } from '../model/prose';
import { cycle as cycleType, tab as tabRule } from '../model/rules';
import { parseFountain } from '../formats/fountain';
import { fromRuns, joinRuns } from '../formats/emphasis';
import type { Run } from '../formats/emphasis';
import { expand, isTrigger } from '../features/shortcuts';
import type { Shortcut } from '../features/shortcuts';

export type ChangeKind = 'type' | 'enter' | 'join' | 'set' | 'dual' | 'replace' | 'insert' | 'paste' | 'structure' | 'undo' | 'load';
export interface Caret { i: number; o: number }
interface State { blocks: Block[]; caret: Caret; side: unknown }

/** A new line written in the editor: during a revision it carries that revision's mark. */
const makeBlock: typeof plainBlock = (type, text = '', extra = {}) => {
  const r = activeRevision();
  return plainBlock(type, text, r ? { revisionSetId: r, ...extra } : extra);
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** For a value inside a quoted attribute: an id read from a file or from sync is never trusted as markup. */
const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const isSpeechType = (t: BlockType) => t === 'character' || t === 'paren' || t === 'dialogue';

/** `prose`: emphasis is shown in the line, the marks faint beside it. Every letter of the text is still in the page. */
function html(b: Block, prose = false): string {
  const dual = b.dualGroup && b.dualSide ? ` data-dg="${escAttr(b.dualGroup)}" data-side="${b.dualSide === 'R' ? 'R' : 'L'}"` : '';
  return `<div class="b" data-t="${escAttr(b.type)}" data-id="${escAttr(b.id)}"${dual}>${b.text ? (prose ? marked(b.text) : esc(b.text)) : '<br>'}</div>`;
}

/** The paragraphs of a pasted page. The page is only read: nothing in it is shown, run or fetched. */
function richBlocks(markup: string): Block[] {
  const doc = new DOMParser().parseFromString(markup, 'text/html'), out: Block[] = [];
  let runs: Run[] = [], type: BlockType = 'action';
  const close = () => {
    const text = fromRuns(joinRuns(runs.map((r) => ({ ...r, text: r.text.replace(/[\s\u00a0]+/g, ' ') })))).replace(/ {2,}/g, ' ').trim();
    runs = [];
    if (text) { const b = type === 'action' ? proseBlocks(text) : [makeBlock(type, text.replace(/[*_]/g, ''))]; out.push(...(b.length === 1 ? b : [makeBlock('action', text)])); }
  };
  const walk = (n: Node, look: Omit<Run, 'text'>) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) { runs.push({ ...look, text: c.nodeValue ?? '' }); continue; }
      if (c.nodeType !== 1) continue;
      const el = c as HTMLElement, tag = el.tagName;
      if (/^(?:SCRIPT|STYLE|TITLE|HEAD|TEMPLATE|NOSCRIPT)$/.test(tag)) continue;
      if (tag === 'BR') { close(); continue; }
      const fs = el.style?.fontStyle, fw = el.style?.fontWeight, td = el.style?.textDecoration ?? '';
      const own: Omit<Run, 'text'> = { ...look };
      if (/^(?:I|EM)$/.test(tag) || fs === 'italic') own.italic = true; else if (fs === 'normal') delete own.italic;
      if (/^(?:B|STRONG)$/.test(tag) && fw !== 'normal' && fw !== '400' || fw === 'bold' || Number(fw) >= 600) own.bold = true; else if (fw === 'normal' || fw === '400') delete own.bold;
      if (tag === 'U' || /underline/.test(td)) own.underline = true;
      if (!/^(?:P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|SECTION|ARTICLE|TR|TABLE|PRE|HR)$/.test(tag)) { walk(el, own); continue; }
      close();
      const was = type;
      if (tag === 'HR') { out.push(makeBlock('transition')); continue; }
      if (/^H[12]$/.test(tag)) type = 'scene'; else if (/^H[3-6]$/.test(tag)) type = 'shot'; else if (tag === 'BLOCKQUOTE') type = 'dialogue';
      walk(el, /^H/.test(tag) ? {} : own);
      close();
      type = was;
    }
  };
  walk(doc.body, {});
  close();
  return out;
}

export class EditorCore {
  private root!: HTMLElement;
  private blocks: Block[] = [];
  private undoList: State[] = [];
  private redoList: State[] = [];
  private cur: State | null = null;
  private lastPush = 0;
  private lastKind: ChangeKind | '' = '';
  private caretPos: Caret = { i: 0, o: 0 };
  /** The format of the open script: what Enter makes next, and whether dual dialogue is on offer. */
  profile: Profile = SCREENPLAY;
  /** Text shortcuts to fill in while typing (empty when they are switched off). Set by src/ui/kit.ts. */
  shortcuts: readonly Shortcut[] = [];
  /** Whether quotes and dashes typed in a book become the printed ones, and in which language's way. Set by src/ui/book.ts. */
  smart: { lang?: string } | null = null;
  private afterEnter = false;
  /** Where a shortcut was last filled in: the line, its words then, and the caret (see fillShortcut). */
  private filled: { id: string; text: string; o: number } | null = null;
  /** Pairs of marks just opened for what is typed next (Italic with nothing chosen), the outer one first: the line, where it begins, and how much of the line stands behind it. */
  private pairs: { id: string; from: number; m: string; tail: number }[] = [];
  /** The script without marks that hold nothing yet, for whoever stores or prints it meanwhile. */
  private bare: { of: readonly Block[]; blocks: Block[] } | null = null;
  private syncTimer = 0;
  /** The line the caret stood in, alone, just before the input now being handled (see syncOne). */
  private oneLine: HTMLElement | null = null;
  private offs: (() => void)[] = [];

  /** Called after every change to the script, and when the caret moves. */
  onChange: (kind: ChangeKind) => void = () => {};
  onCaret: (c: Caret) => void = () => {};
  /**
   * What stands beside the words and is undone with them, in one row of steps: the page planner's
   * layouts and drawings (src/ui/actions.ts, setPlan). Never changed in place. The editor only carries it.
   */
  side: unknown = undefined;
  onSide: (side: unknown, was: unknown) => void = () => {};
  /**
   * Set for a game script (src/ui/story.ts). `next`: the kind of line Enter makes after this one, where
   * it depends on the story and not only on the kind; `on` says to go on even from an empty line.
   * `step`: Tab on a choice puts it inside the one above, or out again; false where Tab does what it always does.
   * `carry`: lines were cut or copied and put in elsewhere; what stands beside them goes with them (old id → new id).
   */
  story: { next: (i: number) => { type: BlockType; on?: boolean } | null; step: (i: number, back: boolean) => boolean; carry: (ids: ReadonlyMap<string, string>) => void } | null = null;
  /** The whole lines last copied or cut here, to know them again when they are put back in. */
  private held: { text: string; blocks: Block[] } | null = null;
  private sideJoin = '';
  /** Set by the screen: keeps the caret in sight above the bars. */
  revealer: (jump?: boolean) => void = () => {};
  /** Set by the screen: takes note of what is in sight; what it answers puts that back where it was, after the lines have moved. */
  holder: () => (() => void) | null = () => null;

  // ---------- reading the page back ----------
  private textOf(el: Node): string {
    let s = '';
    const walk = (n: Node) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeName === 'BR') { if (c.nextSibling) s += '\n'; }
        else if (c.nodeType === 1) { if (c.nodeName === 'DIV' && s && !s.endsWith('\n')) s += '\n'; walk(c); }
      }
    };
    walk(el);
    return s.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
  }

  /** Whether something inside a line belongs there: its words, the <br> of an empty one, and in a book the marked words. */
  private fine(c: Node): boolean {
    return c.nodeType === 3 || (c.nodeName === 'BR' && !c.nextSibling) || (!!this.profile.prose && c.nodeName === 'SPAN' && (c as Element).classList.contains('em'));
  }
  /** In a book: shows the emphasis of a line anew where its marks have changed. Never in the middle of a composition. */
  private dress(el: HTMLElement, text: string): void {
    if (!this.profile.prose || !text || (!/[*_]/.test(text) && !el.firstElementChild)) return;
    const want = marked(text);
    if (el.innerHTML === want) return;
    const c = this.getCaret(), here = c && c.el === el && c.collapsed;
    el.innerHTML = want;
    if (here) this.setCaretIn(el, Math.min(c.o, text.length));
  }

  /** Reads every block from the page, repairing anything the browser added. True when the script changed. */
  private sync(): boolean {
    if (!this.root) return false;
    const byId = new Map(this.blocks.map((b) => [b.id, b]));
    const seen = new Set<string>();
    const out: Block[] = [];
    let changed = false;
    const sel = this.getCaret();
    for (let n of Array.from(this.root.childNodes)) {
      if (n.nodeType === 3) {
        // Text typed straight into the page, outside any block: wrap it into an action block.
        if (!n.nodeValue!.trim()) { this.root.removeChild(n); continue; }
        const d = document.createElement('div');
        d.className = 'b'; d.setAttribute('data-t', 'action'); d.setAttribute('data-id', uid());
        this.root.insertBefore(d, n); d.appendChild(n); n = d; changed = true;
      }
      if (n.nodeType !== 1 || n.nodeName === 'BR') { this.root.removeChild(n); continue; }
      const el = n as HTMLElement;
      if (!el.classList.contains('b')) el.className = 'b';
      let id = el.getAttribute('data-id');
      if (!id || seen.has(id)) {
        id = uid(); el.setAttribute('data-id', id);
        // A copy the browser made carries the first one's marks: they are not its own.
        for (const a of Array.from(el.attributes)) if (a.name.startsWith('data-') && !['data-id', 'data-t', 'data-dg', 'data-side'].includes(a.name)) el.removeAttribute(a.name);
        el.removeAttribute('style');
      }
      seen.add(id);
      let t = el.getAttribute('data-t') as BlockType;
      if (!BLOCK_TYPES.includes(t)) { t = 'action'; el.setAttribute('data-t', t); }
      let flat = true;
      for (let c = el.firstChild; c; c = c.nextSibling) if (!this.fine(c)) { flat = false; break; }
      const x = this.textOf(el);
      if (!flat) {
        // The browser sometimes wraps text in <span>, <font> or <b>: flatten it, keeping the caret.
        const here = sel && sel.el === el;
        el.textContent = x;
        if (!x) el.innerHTML = '<br>';
        if (here) this.setCaretIn(el, Math.min(sel.o, x.length));
        this.dress(el, x);
      } else if (!el.firstChild) el.innerHTML = '<br>';
      const dg = isSpeechType(t) ? el.getAttribute('data-dg') || undefined : undefined;
      const side = dg ? ((el.getAttribute('data-side') as 'L' | 'R' | null) ?? undefined) : undefined;
      const old = byId.get(id);
      if (old && old.type === t && old.text === x && old.dualGroup === dg && old.dualSide === side) out.push(old);
      else {
        out.push(old ? editBlock(old, { type: t, text: x, dualGroup: dg, dualSide: side }) : makeBlock(t, x, dg && side ? { dualGroup: dg, dualSide: side } : {}));
        changed = true;
      }
    }
    if (out.length !== this.blocks.length) changed = true;
    if (!out.length) {
      const b = makeBlock('action', '');
      this.root.innerHTML = html(b, !!this.profile.prose);
      out.push(b);
      changed = true;
    }
    this.blocks = out;
    if (changed) this.fixDual();
    return changed;
  }

  /** Drops dual marks that no longer make a pair, on the blocks and on the page. */
  private fixDual(): void {
    const fixed = normalizeDual(this.blocks);
    if (fixed === this.blocks) return;
    fixed.forEach((b, i) => {
      if (b === this.blocks[i]) return;
      const el = this.root.children[i] as HTMLElement | undefined;
      if (el) { el.removeAttribute('data-dg'); el.removeAttribute('data-side'); el.style.cssText = ''; }
    });
    this.blocks = fixed;
  }

  // ---------- the caret ----------
  private blockEl(node: Node | null): HTMLElement | null {
    while (node && node !== this.root) {
      if (node.nodeType === 1 && node.parentNode === this.root) return node as HTMLElement;
      node = node.parentNode;
    }
    return null;
  }
  private indexOf(el: Element): number {
    // The caret is nearly always in the line it was in last: look there before searching them all.
    const near = this.caretPos.i;
    for (const k of [near, near + 1, near - 1]) if (this.root.children[k] === el) return k;
    return Array.prototype.indexOf.call(this.root.children, el);
  }

  private getCaret(): { el: HTMLElement; i: number; o: number; collapsed: boolean } | null {
    const s = window.getSelection();
    if (!s || !s.rangeCount || !this.root) return null;
    const r = s.getRangeAt(0);
    let el = this.blockEl(r.startContainer);
    if (!el) {
      if (r.startContainer !== this.root) return null;
      el = this.root.children[Math.min(r.startOffset, this.root.children.length - 1)] as HTMLElement;
      if (!el) return null;
      return { el, i: this.indexOf(el), o: 0, collapsed: r.collapsed };
    }
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    return { el, i: this.indexOf(el), o: pre.toString().length, collapsed: r.collapsed };
  }
  private setCaretIn(el: Element, o: number): void {
    const s = window.getSelection();
    if (!s) return;
    const r = document.createRange();
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = o;
    let node: Node | null;
    while ((node = w.nextNode())) {
      const len = node.nodeValue!.length;
      if (left <= len) { r.setStart(node, left); r.collapse(true); s.removeAllRanges(); s.addRange(r); return; }
      left -= len;
    }
    // No text to stand in. An empty line holds only its <br>: the caret goes before it, never after.
    // After it, a word that arrives as a composition (a phone keyboard, handwriting) starts twice
    // in Chromium, and its first letter is doubled.
    const last = el.lastChild;
    if (last && last.nodeName === 'BR') r.setStartBefore(last);
    else r.selectNodeContents(el);
    r.collapse(last?.nodeName === 'BR');
    s.removeAllRanges(); s.addRange(r);
  }
  private setCaret(i: number, o: number): void {
    const el = this.root.children[i];
    if (!el) return;
    this.setCaretIn(el, o);
    this.caretPos = { i, o };
  }

  // ---------- undo ----------
  private state(): State { return { blocks: this.blocks.slice(), caret: { ...this.caretPos }, side: this.side }; }
  /** Marks a change: the state before it goes on the undo list, joined with the last one while typing continues. */
  private changed(kind: ChangeKind): void {
    const now = Date.now();
    if (this.cur && (kind !== 'type' || this.lastKind !== 'type' || now - this.lastPush > 1200)) {
      this.undoList.push(this.cur);
      if (this.undoList.length > 300) this.undoList.shift();
      this.lastPush = now;
    }
    this.lastKind = kind;
    this.redoList = [];
    this.sideJoin = '';
    this.cur = this.state();
    this.onChange(kind);
  }
  /** Puts something new beside the words as one step of undo. Steps with the same `join`, close together, are one. */
  setSide(side: unknown, join = ''): void {
    this.flush();
    const now = Date.now();
    if (this.cur && !(join && join === this.sideJoin && now - this.lastPush < 1200)) {
      this.undoList.push(this.cur);
      if (this.undoList.length > 300) this.undoList.shift();
    }
    this.lastPush = now; this.lastKind = ''; this.sideJoin = join;
    this.redoList = [];
    this.side = side;
    this.cur = this.state();
  }
  /** Puts something beside the words without a step of its own: it goes with what was done last. */
  amendSide(side: unknown): void { this.flush(); this.side = side; this.cur = this.state(); }
  private restore(st: State): void {
    this.sideJoin = '';
    if (st.side !== this.side) { const was = this.side; this.side = st.side; this.onSide(st.side, was); }
    // Only what stands beside the words changed: the page and the caret stay as they are.
    if (st.blocks.length === this.blocks.length && st.blocks.every((b, i) => b === this.blocks[i])) { this.cur = this.state(); this.lastKind = ''; return; }
    const was = this.blocks;
    this.blocks = st.blocks.slice();
    this.render();
    let i = Math.min(st.caret.i, this.blocks.length - 1), o = Math.min(st.caret.o, this.blocks[i].text.length);
    if (this.profile.prose) {
      // In a book the caret goes to what changed, as in a word processor, however far off the last change was made.
      let a = 0, z = 0;
      while (a < was.length && a < this.blocks.length && was[a] === this.blocks[a]) a++;
      while (z < was.length - a && z < this.blocks.length - a && was[was.length - 1 - z] === this.blocks[this.blocks.length - 1 - z]) z++;
      const last = Math.max(a, this.blocks.length - 1 - z);
      if (a < this.blocks.length && (i < a || i > last)) {
        i = a;
        const x = was[a]?.id === this.blocks[a].id ? was[a].text : '', y = this.blocks[a].text;
        let e = 0;
        while (e < y.length && e < x.length && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
        o = y.length - e;
      }
    }
    this.setCaret(i, o);
    this.cur = this.state();
    this.lastKind = '';
    this.onChange('undo');
    this.onCaret(this.caretPos);
    this.revealer();
  }
  undo(): boolean { this.flush(); this.pairs = []; const st = this.undoList.pop(); if (!st) return false; this.redoList.push(this.state()); this.restore(st); return true; }
  redo(): boolean { this.flush(); this.pairs = []; const st = this.redoList.pop(); if (!st) return false; this.undoList.push(this.state()); this.restore(st); return true; }
  /** Whether the next step back (-1) or forward (1) leaves the words alone: while drawing, only those are on offer. */
  besideNext(dir: -1 | 1): boolean {
    const list = dir < 0 ? this.undoList : this.redoList, st = list[list.length - 1];
    return !!st && st.side !== this.side && st.blocks.length === this.blocks.length && st.blocks.every((b, i) => b === this.blocks[i]);
  }
  canUndo(): boolean { return this.undoList.length > 0; }
  canRedo(): boolean { return this.redoList.length > 0; }

  // ---------- drawing ----------
  private render(): void { const prose = !!this.profile.prose; this.root.innerHTML = this.blocks.map((b) => html(b, prose)).join(''); }
  /** The same lines, drawn again: the format has changed how they look. */
  redraw(): void {
    if (!this.root || !this.blocks.length) return;
    const c = this.getCaret();
    this.render();
    if (c) this.go(c.i, c.o);
  }
  private make(i: number): Element { const t = document.createElement('div'); t.innerHTML = html(this.blocks[i], !!this.profile.prose); return t.firstElementChild!; }
  private replaceEl(i: number): void { this.root.replaceChild(this.make(i), this.root.children[i]); }
  private insertEl(i: number): void { this.root.insertBefore(this.make(i), this.root.children[i] ?? null); }

  /** Reads the page now if a read is waiting. */
  flush(): void {
    window.clearTimeout(this.syncTimer); this.syncTimer = 0;
    if (this.sync()) this.changed('type');
  }

  // ---------- editing ----------
  private at(): { i: number; o: number } {
    this.flush();
    const c = this.getCaret();
    if (c) this.caretPos = { i: c.i, o: c.o };
    this.caretPos.i = Math.max(0, Math.min(this.caretPos.i, this.blocks.length - 1));
    this.stood();
    return { ...this.caretPos };
  }
  /** Undoing the next change puts the caret back where it stands now. */
  private stood(): void { if (this.cur) this.cur.caret = { ...this.caretPos }; }

  // ---------- marks opened for what is typed next (a book) ----------
  /** Remembers a pair that was just put in at `from`, so that it is never left behind with nothing in it. */
  openPair(i: number, from: number, m: string): void {
    const b = this.blocks[i];
    if (b) this.pairs = [...this.pairs.filter((p) => p.id === b.id), { id: b.id, from, m, tail: b.text.length - from - 2 * m.length }];
  }
  /** Where the words of a pair begin and end now, or null when it is no longer there. */
  private pairIn(text: string, p: { from: number; m: string; tail: number }): { a: number; z: number } | null {
    const a = p.from + p.m.length, z = text.length - p.tail - p.m.length;
    return z >= a && text.slice(p.from, a) === p.m && text.slice(z, z + p.m.length) === p.m ? { a, z } : null;
  }
  /** A line with its open pairs finished: an empty one is gone, and spaces at the ends of the words stand outside the marks. `o` is a place in the line, before and after. */
  private closed(text: string, id: string, o: number): { text: string; o: number } {
    for (const p of this.pairs.slice().reverse()) {
      const w = p.id === id ? this.pairIn(text, p) : null, n = p.m.length;
      if (!w) continue;
      const mid = text.slice(w.a, w.z), core = mid.trim(), lead = core ? mid.length - mid.trimStart().length : 0, trail = core ? mid.length - lead - core.length : mid.length;
      const was = text.length;
      text = `${text.slice(0, p.from)}${core ? `${mid.slice(0, lead)}${p.m}${core}${p.m}` : ''}${mid.slice(mid.length - trail)}${text.slice(w.z + n)}`;
      if (o >= w.z) o = Math.max(o, w.z + n) + text.length - was;
      else if (o > p.from) o = !core ? Math.max(p.from, o - n) : o - w.a < lead ? o - n : o > w.z - trail ? o + n : o;
      // What stands behind an outer pair is counted from the end, which has not changed.
    }
    return { text, o };
  }
  /** Finishes the pairs that were opened: the caret is leaving them, or the script is wanted as it is. */
  endPairs(): void {
    if (!this.pairs.length) return;
    this.flush();
    const id = this.pairs[0].id, i = this.blocks.findIndex((b) => b.id === id), b = this.blocks[i];
    if (!b) { this.pairs = []; return; }
    const c = this.getCaret(), here = !!c && c.i === i && document.activeElement === this.root, r = this.closed(b.text, id, here ? c!.o : this.caretPos.i === i ? this.caretPos.o : 0);
    this.pairs = [];
    if (r.text === b.text) return;
    const last = this.undoList[this.undoList.length - 1];
    this.blocks = this.blocks.slice();
    this.blocks[i] = editBlock(b, { text: r.text });
    this.replaceEl(i);
    if (here) this.setCaret(i, r.o); else if (this.caretPos.i === i) this.caretPos = { i, o: r.o };
    // Opening it was a step of undo with nothing to show for it now.
    if (last && last.blocks.length === this.blocks.length && last.blocks.every((x, k) => x === this.blocks[k] || (k === i && x.id === id && x.text === r.text))) this.undoList.pop();
    this.cur = this.state();
    this.onChange('set');
  }
  /** Whether the caret is still between the marks that were opened. */
  private inPairs(c: Caret): boolean {
    return this.pairs.some((p) => { const b = this.blocks[c.i], w = b?.id === p.id ? this.pairIn(b.text, p) : null; return !!w && c.o >= w.a && c.o <= w.z; });
  }
  private done(kind: ChangeKind, reveal = false): void {
    this.changed(kind);
    this.onCaret(this.caretPos);
    if (reveal) this.revealer();
  }

  private enter(): void {
    this.endPairs();
    const c = this.at();
    const i = c.i, b = this.blocks[i], x = b.text, o = Math.min(c.o, x.length);
    const own = this.story?.next(i) ?? null, stepBack = own?.on ? undefined : own && !x.trim() ? own.type : this.profile.emptyEnter[b.type];
    // A sung line goes on to the next one; Enter on one with no words ends the song.
    const sung = isLyric(this.profile, b);
    if (sung && !x.replace('~', '').trim()) { this.blocks[i] = editBlock(b, { text: '' }); this.replaceEl(i); this.setCaret(i, 0); this.done('set'); return; }
    if (!x.trim() && stepBack) { this.setTypeAt(i, stepBack); return; }
    const prose = !!this.profile.prose, into = prose && b.type === 'action' && o === x.length ? becomes(x) : null;
    if (into) {
      // "***" is a break, "Chapter Four" a chapter. Undo gives back the words as they were typed.
      this.blocks.splice(i, 1, editBlock(b, into), makeBlock(this.profile.enter[into.type]));
      this.replaceEl(i); this.insertEl(i + 1);
      this.setCaret(i + 1, 0);
      this.done('enter', true);
      return;
    }
    const dual = b.dualGroup && b.dualSide ? { dualGroup: b.dualGroup, dualSide: b.dualSide } : {};
    if (prose && b.type === 'scene' && o === x.length && this.blocks[i + 1]?.type === 'action' && !this.blocks[i + 1].text) {
      // The title is written and an empty paragraph waits under it: that is where the text begins.
      this.setCaret(i + 1, 0);
      this.onCaret(this.caretPos);
      this.revealer();
      return;
    }
    if (o === 0 && x) {
      // Enter at the start: an empty block of the same kind above.
      this.blocks.splice(i, 0, makeBlock(b.type, '', b.type === 'character' ? {} : dual));
      this.insertEl(i);
      this.setCaret(i + 1, 0);
      this.fixDual();
      this.done('enter');
      return;
    }
    const [cutL, cutR] = prose ? cutAt(x, o) : [x.slice(0, o), x.slice(o)];
    // In prose the space at the cut stays behind, so that Backspace gives back exactly what was there.
    let left = cutL.replace(/[ \u00a0]+$/, '') + (prose && cutL && cutR && (/[ \u00a0]$/.test(cutL) || /^[ \u00a0]/.test(cutR)) ? ' ' : ''), right = cutR.replace(/^[ \u00a0]+/, '');
    // Enter just before a parenthetical's closing bracket ends the parenthetical, bracket and all.
    if (b.type === 'paren' && !prose && /^\)?\s*$/.test(right)) { left = x.replace(/\s+$/, ''); right = ''; }
    // What follows a heading cut in two is the start of its text, not another heading.
    const headed = prose && (b.type === 'scene' || b.type === 'section' || b.type === 'shot');
    const nt = (right && !headed) || sung ? b.type : headed && right ? 'action' : own?.type ?? this.profile.enter[b.type];
    if (sung) right = `~${right}`;
    if (!right && !isSpeechType(nt) && b.dualSide === 'L') {
      // The left speech of a dual is finished: go on in the right one.
      const g = b.dualGroup;
      const k = this.blocks.findIndex((q) => q.dualGroup === g && q.dualSide === 'R');
      if (k >= 0) { this.setCaret(k, this.blocks[k].text.length); this.onCaret(this.caretPos); this.revealer(); return; }
    }
    if (left !== x) { this.blocks[i] = editBlock(b, { text: left }); this.replaceEl(i); }
    this.blocks.splice(i + 1, 0, makeBlock(nt, right, isSpeechType(nt) ? dual : {}));
    this.insertEl(i + 1);
    this.setCaret(i + 1, sung ? 1 : 0);
    this.done('enter', true);
  }

  private join(i: number): boolean {
    // Joins block i+1 onto block i.
    if (i < 0 || i >= this.blocks.length - 1) return false;
    const a = this.blocks[i], b = this.blocks[i + 1], o = a.text.length;
    if (this.profile.prose) {
      // As in a word processor: a break, or an empty line, goes by itself, and what stands beside it stays what it is.
      const gone = (a.type === 'transition' && isBreak(a.text)) || a.type === 'pageBreak' || (!a.text && a.type !== 'scene' && a.type !== 'section') ? i : (b.type === 'transition' && isBreak(b.text)) || b.type === 'pageBreak' ? i + 1 : -1;
      if (gone >= 0) {
        this.blocks.splice(gone, 1);
        this.root.removeChild(this.root.children[gone]);
        this.setCaret(i, gone === i ? 0 : o);
        this.done('join');
        return true;
      }
      // A chapter never swallows its first paragraph into its title: the caret only goes up to it.
      if ((a.type === 'scene' || a.type === 'section') && b.text.length > 60) { this.setCaret(i, o); this.onCaret(this.caretPos); return true; }
    }
    this.blocks.splice(i, 2, editBlock(a, { text: a.text + b.text }));
    this.root.removeChild(this.root.children[i + 1]);
    this.replaceEl(i);
    this.setCaret(i, o);
    this.fixDual();
    this.done('join');
    return true;
  }

  private setTypeAt(i: number, t: BlockType): void {
    this.endPairs();
    const b = this.blocks[i];
    if (!b || b.type === t) { this.onCaret(this.caretPos); return; }
    let x = b.text;
    if (this.profile.prose) { /* nothing goes in brackets by itself */ }
    else if (t === 'paren') { const tx = x.trim(); if (tx && !tx.startsWith('(')) x = `(${tx})`; }
    else if (b.type === 'paren') x = x.replace(/^\s*\(\s*/, '').replace(/\s*\)\s*$/, '');
    const keepDual = isSpeechType(t) && b.type !== 'character' && t !== 'character';
    this.blocks[i] = editBlock(b, {
      type: t, text: x,
      dualGroup: keepDual ? b.dualGroup : undefined, dualSide: keepDual ? b.dualSide : undefined,
      sceneNumber: t === 'scene' ? b.sceneNumber : undefined,
    });
    const hadFocus = document.activeElement === this.root;
    this.replaceEl(i);
    const o = x !== b.text ? (t === 'paren' && x ? x.length - 1 : x.length) : Math.min(this.caretPos.o, x.length);
    if (hadFocus) this.setCaret(i, o); else this.caretPos = { i, o };
    this.fixDual();
    this.done('set');
  }
  setType(t: BlockType): void {
    const c = this.at(), b = this.blocks[c.i];
    if (this.profile.prose && b.text.trim() && b.type !== t && !(b.type === 'transition' && isBreak(b.text))) {
      // A break and a chapter go into the text where the caret is; only a short line becomes one itself.
      if (t === 'transition') { this.breakAt(c.i, c.o); return; }
      if (t === 'scene' && (b.text.length > 80 || /[.!?…”"’]$/.test(b.text.trim()))) { this.chapterAt(c.i, c.o); return; }
    }
    this.setTypeAt(c.i, t);
  }
  /** A break between scenes at the caret, with the caret in what comes after it. */
  private breakAt(i: number, o: number): void {
    const b = this.blocks[i], [l, r] = cutAt(b.text, o), left = l.trimEnd(), right = r.trimStart();
    const next = this.blocks[i + 1], fresh = !right && !(next && next.type === 'action');
    const put = !left ? [makeBlock('transition'), b] : [left === b.text ? b : editBlock(b, { text: left }), makeBlock('transition'), ...(right ? [makeBlock(b.type, right)] : fresh ? [makeBlock('action')] : [])];
    this.blocks.splice(i, 1, ...put);
    this.root.removeChild(this.root.children[i]);
    put.forEach((_, k) => this.insertEl(i + k));
    this.setCaret(left ? i + 2 : i + 1, 0);
    this.done('enter', true);
  }
  /** A new chapter that begins at the caret. Answers whether there was one to begin. */
  chapterAt(i: number, o: number): boolean {
    const [l] = cutAt(this.blocks[i]?.text ?? '', o), cut = l.length === o;
    const r = splitChapter(this.blocks, i, o, (type, text) => makeBlock(type, text), (b, text) => editBlock(b, { text }));
    if (!r) return false;
    if (!cut) { const k = r.blocks.findIndex((b) => b.id === r.id), [a, z] = cutAt(this.blocks[i].text, o); if (r.blocks[k - 1] && r.blocks[k + 1]) { r.blocks[k - 1] = editBlock(r.blocks[k - 1], { text: a.trimEnd() }); r.blocks[k + 1] = editBlock(r.blocks[k + 1], { text: z.trimStart() }); } }
    const at = r.blocks.findIndex((b) => b.id === r.id);
    if (!r.blocks[at + 1] || r.blocks[at + 1].type === 'scene' || r.blocks[at + 1].type === 'section') r.blocks.splice(at + 1, 0, makeBlock('action'));
    this.blocks = r.blocks;
    this.render();
    this.setCaret(at, 0);
    this.done('enter', true);
    return true;
  }
  cycle(dir: number): void { const c = this.at(); this.setTypeAt(c.i, cycleType(this.blocks[c.i].type, dir)); }

  tab(back: boolean): void {
    const c = this.at(), b = this.blocks[c.i];
    if (this.profile.prose || this.story?.step(c.i, back)) return; // a book sets its own first-line indents
    const r = tabRule(b.type, !b.text.trim(), back);
    if ('set' in r) { this.setTypeAt(c.i, r.set); return; }
    const dual = b.dualGroup && b.dualSide ? { dualGroup: b.dualGroup, dualSide: b.dualSide } : {};
    this.blocks.splice(c.i + 1, 0, makeBlock(r.add, r.add === 'paren' ? '()' : '', dual));
    this.insertEl(c.i + 1);
    this.setCaret(c.i + 1, r.add === 'paren' ? 1 : 0);
    this.done('enter');
  }

  /** Dual dialogue on or off for the speech the caret is in. Answers null when the caret is not in a speech. */
  toggleDual(): boolean | null {
    if (!this.profile.dual) return null;
    const c = this.at();
    const r = toggleDual(this.blocks, c.i);
    if (!r) return null;
    this.blocks = r.blocks;
    this.render();
    if (r.caret !== undefined) this.setCaret(r.caret, 0);
    else this.setCaret(c.i, Math.min(c.o, this.blocks[c.i].text.length));
    this.done('dual', true);
    return r.on;
  }

  /** Makes the line of speech the caret is in sung, or spoken again. Answers null when it is not in a speech. */
  toggleLyric(): boolean | null {
    if (!this.profile.lyric) return null;
    const c = this.at(), b = this.blocks[c.i];
    if (b.type !== 'dialogue') return null;
    const on = !isLyric(this.profile, b);
    this.blocks[c.i] = editBlock(b, { text: on ? `~${b.text.trimStart()}` : b.text.replace(/^\s*~\s*/, '') });
    this.replaceEl(c.i);
    this.setCaret(c.i, Math.max(0, Math.min(this.blocks[c.i].text.length, c.o + (on ? 1 : -1))));
    this.done('set');
    return on;
  }

  /** Replaces the text of the block the caret is in (a picked suggestion). */
  replace(text: string): void {
    const c = this.at();
    this.blocks[c.i] = editBlock(this.blocks[c.i], { text });
    this.replaceEl(c.i);
    this.setCaret(c.i, text.length);
    this.done('replace');
  }

  /** Replaces the whole script as one step of undo. The caret stays with its block when it still exists. */
  setAll(list: Block[], kind: ChangeKind = 'structure'): void {
    this.flush();
    this.pairs = [];
    this.stood();
    const was = this.blocks, at = this.caretPos, put = this.root ? this.holder() : null;
    this.blocks = normalizeDual(list.length ? list.slice() : [makeBlock('scene', '')]);
    this.render();
    this.caretPos = this.nearest(was, at);
    if (document.activeElement === this.root) this.setCaret(this.caretPos.i, this.caretPos.o);
    put?.();
    this.done(kind);
  }
  /**
   * Where the caret goes when the lines have changed under it: with its line when that is still there;
   * otherwise to what came in its line's place, or to what now follows there, or to the end of what is before.
   */
  private nearest(was: readonly Block[], c: Caret): Caret {
    const now = new Map(this.blocks.map((b, i) => [b.id, i])), same = now.get(was[c.i]?.id);
    if (same !== undefined) return { i: same, o: Math.min(c.o, this.blocks[same].text.length) };
    let a = c.i - 1, z = c.i + 1;
    while (a >= 0 && !now.has(was[a].id)) a--;
    while (z < was.length && !now.has(was[z].id)) z++;
    const p = a < 0 ? -1 : now.get(was[a].id)!, q = z < was.length ? now.get(was[z].id)! : this.blocks.length;
    if (p + 1 < this.blocks.length && (q > p || z < was.length)) return { i: q > p ? p + 1 : q, o: 0 };
    const i = Math.max(0, Math.min(p, this.blocks.length - 1));
    return { i, o: this.blocks[i].text.length };
  }

  /** Puts blocks after the caret's block (or in its place when it is empty). */
  insert(list: Block[]): void {
    if (!list.length) return;
    const c = this.at();
    let i = c.i;
    if (!this.blocks[i].text.trim()) { this.blocks.splice(i, 1); i--; }
    this.blocks.splice(i + 1, 0, ...list);
    this.blocks = normalizeDual(this.blocks);
    this.render();
    const last = i + list.length;
    this.setCaret(last, this.blocks[last].text.length);
    this.done('insert', true);
  }

  private paste(text: string): void {
    text = text.replace(/\r\n?/g, '\n');
    if (this.pasteHeld(text)) return;
    if (!/\n/.test(text.trim())) { document.execCommand('insertText', false, text.replace(/\n/g, ' ')); return; }
    if (this.profile.prose) { this.pasteProse(proseBlocks(text)); return; }
    const rev = activeRevision();
    const got = parseFountain(text).blocks.map((b) => (rev ? { ...b, revisionSetId: rev } : b));
    if (!got.length) return;
    const c = this.at();
    const b = this.blocks[c.i], o = Math.min(c.o, b.text.length);
    const left = b.text.slice(0, o), right = b.text.slice(o);
    const list: Block[] = [];
    if (left) list.push(editBlock(b, { text: left }));
    list.push(...got);
    if (right) list.push(makeBlock(b.type, right));
    this.blocks.splice(c.i, 1, ...list);
    this.blocks = normalizeDual(this.blocks);
    this.render();
    const end = c.i + list.length - (right ? 2 : 1);
    this.setCaret(end, this.blocks[end].text.length);
    this.done('paste', true);
  }

  /** Formatted text from a word processor or a web page: its slanted and bold words keep their look. True when it was put in here. */
  private pasteRich(markup: string, text: string): boolean {
    if (!markup || !/<(?:i|em|b|strong|u|h[1-6]|blockquote)\b|font-(?:style|weight)/i.test(markup) || this.pasteHeld(text.replace(/\r\n?/g, '\n'))) return !!markup && !!this.held && norm(this.held.text) === norm(text);
    const got = richBlocks(markup);
    if (!got.length) return false;
    if (got.length === 1 && got[0].type === 'action') document.execCommand('insertText', false, got[0].text); else this.pasteProse(got);
    return true;
  }
  /** Paragraphs put in at the caret: the first goes on from the words before it, and the words after it follow the last. */
  private pasteProse(got: Block[]): void {
    if (!got.length) return;
    const rev = activeRevision(), c = this.at(), b = this.blocks[c.i], [l, r] = cutAt(b.text, Math.min(c.o, b.text.length));
    const list = got.map((x) => (rev ? { ...x, revisionSetId: rev } : x)), plain = (x: Block) => x.type === 'action';
    if (l && plain(list[0])) list[0] = editBlock(b, { text: l + list[0].text });
    else if (l) list.unshift(editBlock(b, { text: l }));
    const last = list.length - 1, end = list[last].text.length;
    if (r && plain(list[last])) list[last] = { ...list[last], text: list[last].text + r };
    else if (r) list.push(makeBlock(b.type, r));
    this.blocks.splice(c.i, 1, ...list);
    this.render();
    this.setCaret(c.i + last, end);
    this.done('paste', true);
  }

  /**
   * Lines of a game script or a book that were copied or cut here come back as what they were: their kinds, and
   * what stands beside them. A line that was cut keeps its id, so it is the same line in another place.
   */
  private pasteHeld(text: string): boolean {
    const h = this.held;
    if (!h || (!this.story && !this.profile.prose) || norm(h.text) !== norm(text)) return false;
    const c = this.at(), there = new Set(this.blocks.map((b) => b.id)), ids = new Map<string, string>(), rev = activeRevision();
    const list = h.blocks.map((b) => {
      const id = there.has(b.id) ? uid() : b.id, n: Block = editBlock({ ...b, id }, { text: b.text });
      if (id !== b.id) { ids.set(b.id, id); delete n.takes; delete n.sceneNumber; }
      if (rev) n.revisionSetId = rev;
      return n;
    });
    const here = this.blocks[c.i], empty = !here.text.trim(), at = empty ? c.i : c.i + 1;
    this.blocks.splice(at, empty ? 1 : 0, ...list);
    this.blocks = normalizeDual(this.blocks);
    this.render();
    const end = at + list.length - 1;
    this.setCaret(end, this.blocks[end].text.length);
    if (ids.size) this.story?.carry(ids);
    this.done('paste', true);
    return true;
  }
  /** Keeps the whole lines that are chosen. `cut`: takes them out, as whole lines. True when the lines were taken out here. */
  private hold(text: string, cut: boolean): boolean {
    this.held = null;
    if (!this.story && !this.profile.prose) return false;
    this.flush();
    const r = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null, a = r && this.blockEl(r.startContainer), z = r && this.blockEl(r.endContainer);
    if (!r || !a || !z) return false;
    const from = this.indexOf(a), pre = document.createRange();
    let to = this.indexOf(z);
    pre.selectNodeContents(a); pre.setEnd(r.startContainer, r.startOffset);
    if (pre.toString()) return false;
    pre.selectNodeContents(z); pre.setEnd(r.endContainer, r.endOffset);
    const last = pre.toString().length;
    // Chosen up to the start of a line: that line is not part of it.
    if (last === 0 && to > from && this.blocks[to].text) to--;
    else if (last < this.blocks[to].text.length) return false;
    this.held = { text, blocks: this.blocks.slice(from, to + 1) };
    if (!cut) return false;
    this.blocks.splice(from, to - from + 1);
    if (!this.blocks.length) this.blocks.push(makeBlock('action', ''));
    this.render();
    const i = Math.min(from, this.blocks.length - 1);
    this.setCaret(i, 0);
    this.done('join');
    return true;
  }

  // ---------- the PC's menus and shortcuts ----------
  /** What is chosen on the page: the line it starts in and the letters, and whether it runs over more than one line. Null outside the page. */
  selection(): { i: number; from: number; to: number; many: boolean } | null {
    const s = window.getSelection();
    if (!this.root || !s || !s.rangeCount || !this.root.contains(s.anchorNode) || !this.root.contains(s.focusNode)) return null;
    const c = this.getCaret();
    if (!c) return null;
    const r = s.getRangeAt(0), many = !!r.toString() && this.blockEl(r.endContainer) !== c.el;
    return { i: c.i, from: c.o, to: many ? c.o : c.o + r.toString().length, many };
  }
  /** Chooses letters of one line, with the keyboard's place on the page. */
  select(i: number, from: number, to: number): void {
    this.root.focus({ preventScroll: true });
    this.setCaret(i, from);
    const s = window.getSelection(), el = this.root.children[i];
    if (!s || !el || to <= from) return;
    const at = { node: s.anchorNode!, o: s.anchorOffset };
    this.setCaretIn(el, to);
    const end = { node: s.anchorNode!, o: s.anchorOffset };
    s.setBaseAndExtent(at.node, at.o, end.node, end.o);
  }
  /** Changes the words of one line as one step of undo, and chooses letters in it afterwards. */
  rewrite(i: number, text: string, from: number, to: number): void {
    this.flush();
    if (!this.blocks[i]) return;
    // Only the caret goes somewhere else: out of the marks at the end of slanted words.
    if (this.blocks[i].text === text) { this.select(i, from, to); this.settle(); return; }
    this.blocks[i] = editBlock(this.blocks[i], { text });
    this.replaceEl(i);
    this.select(i, from, to);
    this.done('replace');
  }
  /** Notes where the caret should be without showing the page (it is hidden behind another view). */
  place(i: number): void {
    this.flush();
    i = Math.max(0, Math.min(i, this.blocks.length - 1));
    this.caretPos = { i, o: this.blocks[i].text.length };
    this.stood();
    this.onCaret({ ...this.caretPos });
  }
  /** Takes note of where the caret is now: the browser tells of a move a moment late, and a shortcut may come first. */
  settle(): void { this.onSelection(); }
  /** Gives the keyboard back to the page, with the caret where it was and nothing scrolled. */
  refocus(): void {
    if (!this.root || !this.root.offsetParent || this.hasFocus()) return;
    const { i, o } = this.caretPos;
    this.root.focus({ preventScroll: true });
    this.setCaret(Math.min(i, this.blocks.length - 1), o);
  }
  /** Puts text in at the caret, the way pasting does. */
  pasteText(text: string): void { this.root.focus({ preventScroll: true }); if (text) this.paste(text); }

  // ---------- events ----------
  private onBeforeInput = (e: InputEvent): void => {
    const tp = e.inputType;
    // A plain caret inside one line, before anything changes: then typing or rubbing out can only touch that line.
    const sel = window.getSelection();
    this.oneLine = !!sel && sel.rangeCount > 0 && sel.isCollapsed ? this.blockEl(sel.getRangeAt(0).startContainer) : null;
    if (tp === 'historyUndo') { e.preventDefault(); this.undo(); return; }
    if (tp === 'historyRedo') { e.preventDefault(); this.redo(); return; }
    if (tp === 'insertParagraph' || tp === 'insertLineBreak') {
      if (e.cancelable) { e.preventDefault(); this.enter(); }
      else this.afterEnter = true; // the browser splits the block itself: put right in onInput
      return;
    }
    if (/^format/.test(tp)) { e.preventDefault(); return; }
    if ((tp === 'deleteContentBackward' || tp === 'deleteContentForward') && e.cancelable) {
      let c = this.getCaret();
      if (!c || !c.collapsed) return;
      this.flush();
      c = this.getCaret();
      if (!c) return;
      if (tp === 'deleteContentBackward' && c.o === 0 && c.i > 0) { e.preventDefault(); this.join(c.i - 1); }
      else if (tp === 'deleteContentForward' && c.o >= this.blocks[c.i].text.length && c.i < this.blocks.length - 1) { e.preventDefault(); this.join(c.i); }
    }
  };

  /**
   * A letter typed or rubbed out inside one line: only that line is read, so a long script types as
   * fast as a short one. Null when it cannot be sure nothing else changed; then the whole page is
   * read, as before. (The whole page is also read before every save.)
   */
  private syncOne(e: Event): boolean | null {
    const el = this.oneLine;
    this.oneLine = null;
    const tp = (e as InputEvent).inputType;
    if (!el || this.afterEnter || !this.root) return null;
    if (tp !== 'insertText' && tp !== 'insertCompositionText' && tp !== 'deleteContentBackward' && tp !== 'deleteContentForward') return null;
    if (this.root.childNodes.length !== this.blocks.length || el.parentNode !== this.root) return null;
    const s = window.getSelection();
    if (!s || !s.rangeCount || !s.isCollapsed || this.blockEl(s.getRangeAt(0).startContainer) !== el) return null;
    const i = this.indexOf(el);
    const old = this.blocks[i];
    if (!old || el.getAttribute('data-id') !== old.id || el.getAttribute('data-t') !== old.type) return null;
    if ((el.getAttribute('data-dg') || undefined) !== (isSpeechType(old.type) ? old.dualGroup : undefined)) return null;
    for (let c = el.firstChild; c; c = c.nextSibling) if (!this.fine(c)) return null;
    if (!el.firstChild) return null;
    const x = this.textOf(el);
    if (x === old.text) return null;
    const out = this.blocks.slice();
    out[i] = editBlock(old, { text: x });
    this.blocks = out;
    return true;
  }

  private onInput = (e: Event): void => {
    const n = this.blocks.length;
    if (this.syncOne(e) ?? this.sync()) {
      if (this.afterEnter || this.blocks.length === n + 1) {
        // The browser made a new block on its own (an Enter it would not let us handle): give it the next kind.
        this.afterEnter = false;
        const c = this.getCaret();
        if (c && c.i > 0 && this.blocks.length === n + 1) {
          const prev = this.blocks[c.i - 1], me = this.blocks[c.i];
          if (me.type === prev.type && !me.text) {
            const t = this.profile.enter[prev.type];
            this.blocks[c.i] = editBlock(me, { type: t, dualGroup: isSpeechType(t) ? me.dualGroup : undefined, dualSide: isSpeechType(t) ? me.dualSide : undefined });
            c.el.setAttribute('data-t', t);
            if (!isSpeechType(t)) { c.el.removeAttribute('data-dg'); c.el.removeAttribute('data-side'); }
            this.fixDual();
          }
        }
        this.changed('enter');
      } else {
        this.autoKind((e as InputEvent).isComposing);
        this.changed('type');
        // Only for a character that was typed: never for a delete, a paste or a word the keyboard is still composing.
        const ie = e as InputEvent;
        if (!ie.isComposing && (ie.inputType === 'insertText' || ie.inputType === 'insertCompositionText')) { this.fillShortcut(ie.data ?? null); this.curl(ie.data); }
        if (!ie.isComposing && this.profile.prose) { const c = this.getCaret(), b = c && this.blocks[c.i]; if (b) this.dress(c.el, b.text); }
      }
    }
    const cc = this.getCaret();
    if (cc) this.caretPos = { i: cc.i, o: cc.o };
    this.onCaret(this.caretPos);
  };

  /**
   * A text shortcut: the letters just typed, followed by a space or a mark, become their phrase.
   * It is a step of undo of its own, so undo gives back the letters exactly as they were typed.
   */
  private fillShortcut(typed: string | null): void {
    if (!this.shortcuts.length) return;
    const c = this.getCaret();
    if (!c || !c.collapsed) return;
    const b = this.blocks[c.i];
    if (!b) return;
    // Only for a space or a mark that was really just put in, and that the caret stands right after.
    // When the browser does not say what was typed (null), the caret's own character is all there is to go by.
    if (typed !== null && (!typed || !isTrigger(typed[typed.length - 1]) || b.text[c.o - 1] !== typed[typed.length - 1])) return;
    // Never the same place twice: a composition that ends just after its letter was handled must not fill again.
    if (this.filled && this.filled.id === b.id && this.filled.text === b.text && this.filled.o === c.o) return;
    const r = expand(b.text, c.o, this.shortcuts);
    if (!r) return;
    // Undo goes back to the letters with the caret after them, where the writer was.
    if (this.cur) this.cur = { ...this.cur, caret: { i: c.i, o: c.o } };
    this.blocks[c.i] = editBlock(b, { text: r.text });
    this.replaceEl(c.i);
    this.setCaret(c.i, r.caret);
    this.filled = { id: b.id, text: r.text, o: r.caret };
    this.changed('replace');
  }

  /**
   * In a book: a straight quote just typed becomes the one a book prints, and two hyphens a dash. It is
   * a step of undo of its own, so Undo gives back what was typed, and then leaves it alone.
   */
  private curl(typed: string | null | undefined): void {
    if (!this.smart || !this.profile.prose || !typed || !/["'\s.,;:!?-]/.test(typed)) return;
    const c = this.getCaret(), b = c && this.blocks[c.i];
    if (!c || !c.collapsed || !b || b.text.slice(Math.max(0, c.o - typed.length), c.o) !== typed) return;
    if (this.filled && this.filled.id === b.id && this.filled.text === b.text && this.filled.o === c.o) return;
    const r = smarten(b.text, c.o - typed.length, c.o, this.smart.lang);
    if (!r) return;
    if (this.cur) this.cur = { ...this.cur, caret: { i: c.i, o: c.o } };
    this.blocks[c.i] = editBlock(b, { text: r.text });
    // Where the line is one piece of text only its letters are changed, so a phone's keyboard keeps its place.
    const only = c.el.childNodes.length === 1 && c.el.firstChild!.nodeType === 3 ? c.el.firstChild as Text : null;
    if (only) only.nodeValue = r.text; else this.replaceEl(c.i);
    this.setCaret(c.i, r.caret);
    this.filled = { id: b.id, text: r.text, o: r.caret };
    this.changed('replace');
  }

  /** Typing "INT. " at the start of an action block makes it a scene heading. */
  private autoKind(composing: boolean): void {
    const c = this.getCaret();
    if (!c) return;
    const b = this.blocks[c.i];
    if (b && this.story && !composing && (b.type === 'action' || b.type === 'shot' || b.type === 'transition') && b.text.length <= 4) {
      // "? " begins a choice and "→ " (or "-> ") a line that says where the story goes.
      const t: BlockType | null = /^\?\s$/.test(b.text) ? 'shot' : /^(→|->|=>)\s$/.test(b.text) ? 'transition' : null;
      if (t && (t !== b.type || t === 'transition')) { this.blocks[c.i] = editBlock(b, { type: t, text: '' }); this.replaceEl(c.i); this.setCaret(c.i, 0); return; }
    }
    if (b && this.profile.prose && !composing && b.type === 'action' && b.text.length <= 4) {
      const t: BlockType | null = /^#\s$/.test(b.text) ? 'scene' : /^##\s$/.test(b.text) ? 'shot' : /^>\s$/.test(b.text) ? 'dialogue' : null;
      if (t) { this.blocks[c.i] = editBlock(b, { type: t, text: '' }); this.replaceEl(c.i); this.setCaret(c.i, 0); return; }
    }
    if (b && this.profile.intExt && b.type === 'action' && b.text.length <= 12 && /^(INT|EXT|EST|I\/E|INT\.?\/EXT)\.\s$/i.test(b.text)) {
      this.blocks[c.i] = editBlock(b, { type: 'scene' });
      c.el.setAttribute('data-t', 'scene');
    }
  }

  private onKey = (e: KeyboardEvent): void => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === 'Tab') { e.preventDefault(); this.tab(e.shiftKey); return; }
    if (mod && !e.shiftKey && k === 'z') { e.preventDefault(); this.undo(); return; }
    if (mod && ((e.shiftKey && k === 'z') || k === 'y')) { e.preventDefault(); this.redo(); return; }
    if (mod && e.shiftKey && k === 'd') { e.preventDefault(); this.toggleDual(); return; }
    if (mod && !e.shiftKey && !e.altKey && /^[1-7]$/.test(e.key)) {
      e.preventDefault();
      this.setType((['scene', 'action', 'character', 'paren', 'dialogue', 'transition', 'shot'] as const)[+e.key - 1]);
    }
  };

  private onSelection = (): void => {
    if (!this.root || document.activeElement !== this.root) return;
    const c = this.getCaret();
    if (!c) return;
    const moved = c.i !== this.caretPos.i || c.o !== this.caretPos.o;
    this.caretPos = { i: c.i, o: c.o };
    this.stood();
    if (moved) this.onCaret(this.caretPos);
    // The caret has gone on from marks that were opened: they are finished behind it.
    if (this.pairs.length && c.collapsed && !this.syncTimer && !this.inPairs(this.caretPos)) this.endPairs();
  };

  // ---------- public ----------
  mount(el: HTMLElement): void {
    this.root = el;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('spellcheck', 'true');
    el.setAttribute('autocapitalize', 'sentences');
    el.setAttribute('translate', 'no');
    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch { /* older engines */ }
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(type, f);
      this.offs.push(() => el.removeEventListener(type, f));
    };
    on('beforeinput', this.onBeforeInput);
    on('input', this.onInput);
    on('keydown', this.onKey);
    // A phone keyboard often types a word as one "composition": when it is done, look once more.
    // A shortcut is filled in only when the composition itself put in a space or a mark (its `data`
    // ends in one): a composition that ends with nothing typed, or is called off, fills nothing.
    on('compositionend', (e) => {
      const typed = e.data ?? '';
      window.setTimeout(() => { if (this.sync()) this.changed('type'); if (typed) { this.fillShortcut(typed); this.curl(typed); } const c = this.profile.prose ? this.getCaret() : null; if (c && this.blocks[c.i]) this.dress(c.el, this.blocks[c.i].text); }, 0);
    });
    on('paste', (e) => { const t = e.clipboardData?.getData('text/plain'); e.preventDefault(); if (this.profile.prose && this.pasteRich(e.clipboardData?.getData('text/html') ?? '', t ?? '')) return; if (t) this.paste(t); });
    on('drop', (e) => e.preventDefault());
    on('blur', () => this.endPairs());
    on('copy', (e) => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || !e.clipboardData) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', s.toString());
      this.hold(s.toString(), false);
    });
    on('cut', (e) => {
      const s = window.getSelection();
      if ((!this.story && !this.profile.prose) || !s || s.isCollapsed || !e.clipboardData) return;
      const text = s.toString();
      if (this.hold(text, true)) { e.preventDefault(); e.clipboardData.setData('text/plain', text); }
    });
    document.addEventListener('selectionchange', this.onSelection);
    this.offs.push(() => document.removeEventListener('selectionchange', this.onSelection));
  }
  unmount(): void { window.clearTimeout(this.syncTimer); for (const f of this.offs) f(); this.offs = []; }

  load(blocks: Block[], side?: unknown): void {
    this.blocks = blocks.slice();
    this.side = side; this.sideJoin = '';
    this.undoList = []; this.redoList = []; this.lastKind = ''; this.pairs = [];
    this.render();
    this.caretPos = { i: 0, o: 0 };
    this.cur = this.state();
    this.onChange('load');
    this.onCaret(this.caretPos);
  }

  /** The script as it is now (reads any typing first). */
  getBlocks(): Block[] {
    this.flush();
    if (!this.pairs.length) return this.blocks;
    // Italic was pressed and nothing is typed yet: the marks are on the page only, never in what is stored.
    if (this.bare?.of !== this.blocks) {
      const id = this.pairs[0].id;
      this.bare = { of: this.blocks, blocks: this.blocks.map((b) => { const t = b.id === id ? this.closed(b.text, id, 0).text : b.text; return t === b.text ? b : editBlock(b, { text: t }); }) };
    }
    return this.bare.blocks;
  }
  peek(): Block[] { return this.blocks; }
  caret(): Caret { return { ...this.caretPos }; }
  current(): Block | undefined { return this.blocks[Math.min(this.caretPos.i, this.blocks.length - 1)]; }
  el(i: number): HTMLElement | null { return (this.root?.children[i] as HTMLElement) ?? null; }
  rootEl(): HTMLElement { return this.root; }
  hasFocus(): boolean { return document.activeElement === this.root; }

  /** Puts the caret in block i (at its end unless o is given) and brings it into view. */
  go(i: number, o?: number): void {
    this.flush();
    i = Math.max(0, Math.min(i, this.blocks.length - 1));
    this.root.focus({ preventScroll: true });
    this.setCaret(i, o ?? this.blocks[i].text.length);
    this.stood();
    this.onCaret(this.caretPos);
    this.revealer(true);
  }
  focus(): void {
    this.root.focus({ preventScroll: true });
    const i = Math.min(this.caretPos.i, this.blocks.length - 1);
    this.setCaret(i, Math.min(this.caretPos.o, this.blocks[i].text.length));
    this.onCaret(this.caretPos);
  }

  /** Where the caret stands in a line with nothing in it: a browser gives no place for it there, and in a centred line it is the middle. */
  private emptyAt(el: Element): DOMRect {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), a = r.left + (parseFloat(s.paddingLeft) || 0), z = r.right - (parseFloat(s.paddingRight) || 0);
    return new DOMRect(s.textAlign === 'center' ? (a + z) / 2 : s.textAlign === 'right' || s.textAlign === 'end' ? z : a, r.top, 0, r.height);
  }
  /** The caret's place on screen. */
  caretRect(): DOMRect | null {
    const s = window.getSelection();
    if (s && s.rangeCount && this.root && this.root.contains(s.anchorNode)) {
      const rects = s.getRangeAt(0).getClientRects();
      if (rects.length) return rects[rects.length - 1];
      const el = this.blockEl(s.anchorNode);
      if (el) return this.emptyAt(el);
    }
    const el = this.el(this.caretPos.i);
    return el ? (this.blocks[this.caretPos.i]?.text ? el.getBoundingClientRect() : this.emptyAt(el)) : null;
  }
}
