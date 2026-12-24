// Fountain: the plain-text screenplay format (fountain.io), in and out.
import { creditOf, makeBlock, uid } from '../model/ast';
import type { Block, Script, TitlePage } from '../model/ast';
import { SCENE_RE, speechAt } from '../model/rules';

const TP_KEYS: Record<string, keyof TitlePage> = {
  title: 'title', credit: 'credit', author: 'author', authors: 'author', source: 'source',
  'draft date': 'draft', date: 'draft', contact: 'contact',
};

const isUpperLine = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();

export interface FountainDoc { titlePage: Partial<TitlePage>; blocks: Block[] }

export function parseFountain(text: string): FountainDoc {
  let src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const blocks: Block[] = [];
  const tp: Partial<TitlePage> = {};
  // Boneyard (/* … */) is kept as notes so nothing the writer had is lost.
  const bone: string[] = [];
  src = src.replace(/\/\*([\s\S]*?)\*\//g, (_m, inner: string) => { bone.push(inner.trim()); return `\n[[\u0000${bone.length - 1}]]\n`; });
  // A note may run over several lines: hold its line breaks aside while the lines are read.
  src = src.replace(/\[\[([\s\S]*?)\]\]/g, (m) => m.replace(/\n/g, '\u0001'));
  const lines = src.split('\n');
  let i = 0;
  // Title page: "Key: value" lines at the very top, up to the first blank line.
  if (lines.length && /^[A-Za-z][A-Za-z ]*:/.test(lines[0]) && !SCENE_RE.test(lines[0] + ' ')) {
    let key: keyof TitlePage | null = null;
    while (i < lines.length && lines[i].trim() !== '') {
      const ln = lines[i];
      const m = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/.exec(ln);
      if (m && !/^\s/.test(ln)) {
        key = TP_KEYS[m[1].trim().toLowerCase()] ?? null;
        if (key) tp[key] = m[2].trim();
      } else if (key) tp[key] = (tp[key] ? tp[key] + '\n' : '') + ln.trim();
      i++;
    }
  }
  const blankBefore = (k: number) => k === 0 || lines[k - 1].trim() === '';
  const blankAfter = (k: number) => k + 1 >= lines.length || lines[k + 1].trim() === '';
  const unbone = (s: string) => s.replace(/\[\[\u0000(\d+)\]\]/g, (_m, n: string) => bone[+n]);

  /** Action: this line and the ones straight under it. Answers the last line used. */
  function action(k: number, first: string): number {
    const out = [first.replace(/\s+$/, '')];
    while (k + 1 < lines.length && lines[k + 1].trim() !== '') {
      const nx = lines[k + 1].trim();
      if (/^\[\[.*\]\]$/.test(nx) || nx[0] === '#' || /^={3,}$/.test(nx)) break;
      out.push(lines[k + 1].replace(/\s+$/, ''));
      k++;
    }
    blocks.push(makeBlock('action', out.join('\n').replace(/^\s+/, '')));
    return k;
  }

  for (; i < lines.length; i++) {
    const raw = lines[i];
    const s = raw.trim();
    if (!s) continue;
    if (/^={3,}$/.test(s)) { blocks.push(makeBlock('pageBreak')); continue; }
    if (/^\[\[[\s\S]*\]\]$/.test(s) && s.indexOf(']]') === s.length - 2) {
      blocks.push(makeBlock('note', unbone(s).replace(/^\[\[|\]\]$/g, '').trim()));
      continue;
    }
    if (s[0] === '#') { blocks.push(makeBlock('section', s.replace(/^#+\s*/, ''))); continue; }
    if (s[0] === '=') { blocks.push(makeBlock('synopsis', s.replace(/^=\s*/, ''))); continue; }
    // Scene headings: forced with ".", or starting INT/EXT with a blank line before.
    if ((s[0] === '.' && s[1] !== '.' && s.length > 1) || (SCENE_RE.test(s + ' ') && blankBefore(i))) {
      let h = s[0] === '.' ? s.slice(1) : s;
      const num = /\s*#([^#]+)#\s*$/.exec(h);
      if (num) h = h.slice(0, num.index);
      blocks.push(makeBlock('scene', h.trim(), num ? { sceneNumber: num[1].trim() } : {}));
      continue;
    }
    if (s[0] === '!') { i = action(i, raw.replace(/^\s*!/, '')); continue; }
    if (/^>.*<$/.test(s)) { blocks.push(makeBlock('action', `> ${s.slice(1, -1).trim()} <`)); continue; }
    if (s[0] === '>') { blocks.push(makeBlock('transition', s.slice(1).trim())); continue; }
    if (isUpperLine(s) && /(TO:|FADE OUT\.|FADE TO BLACK\.|FADE IN:)$/.test(s) && blankBefore(i) && blankAfter(i)) {
      blocks.push(makeBlock('transition', s));
      continue;
    }
    // A cue: "@Name", or an upper-case line with a blank before and words right under it.
    const forced = s[0] === '@';
    const cue = forced ? s.slice(1).trim() : s;
    const bare = cue.replace(/\^\s*$/, '').replace(/\([^)]*\)/g, '').trim();
    if ((forced || (isUpperLine(bare) && blankBefore(i))) && !blankAfter(i)) {
      const dual = /\^\s*$/.test(cue);
      const from = blocks.length;
      blocks.push(makeBlock('character', cue.replace(/\s*\^\s*$/, '')));
      let said: string[] = [];
      const flush = () => { if (said.length) { blocks.push(makeBlock('dialogue', said.join('\n'))); said = []; } };
      for (i = i + 1; i < lines.length && lines[i].trim() !== ''; i++) {
        const d = lines[i].trim();
        if (/^\(.*\)$/.test(d)) { flush(); blocks.push(makeBlock('paren', d)); }
        else said.push(d);
      }
      flush();
      if (dual) {
        // A caret makes this speech the right-hand side of the speech just before it.
        const prev = from > 0 ? speechAt(blocks, from - 1) : null;
        if (prev && prev[1] === from && !blocks[prev[0]].dualGroup) {
          const g = uid();
          for (let k = prev[0]; k < from; k++) { blocks[k].dualGroup = g; blocks[k].dualSide = 'L'; }
          for (let k = from; k < blocks.length; k++) { blocks[k].dualGroup = g; blocks[k].dualSide = 'R'; }
        }
      }
      continue;
    }
    i = action(i, raw);
  }
  for (const b of blocks) {
    if (b.type !== 'note') b.text = b.text.replace(/\[\[\u0000(\d+)\]\]/g, (_m, n: string) => `[[${bone[+n]}]]`);
    b.text = b.text.replace(/\u0001/g, '\n');
  }
  return { titlePage: tp, blocks };
}

export function writeFountain(script: Pick<Script, 'titlePage' | 'blocks'> & Partial<Pick<Script, 'format'>>): string {
  const out: string[] = [];
  const tp = script.titlePage;
  const rows: [string, string][] = [['Title', tp.title], ['Credit', creditOf(tp)], ['Author', tp.author], ['Source', tp.source], ['Draft date', tp.draft], ['Contact', tp.contact]];
  let any = false;
  for (const [k, raw] of rows) {
    const v = (raw || '').trim();
    if (!v) continue;
    any = true;
    const parts = v.split('\n');
    if (parts.length === 1) out.push(`${k}: ${v}`);
    else { out.push(`${k}:`); for (const x of parts) out.push('    ' + x.trim()); }
  }
  if (any) out.push('');
  let prev: Block | null = null;
  // The words of a book keep their small letters: they are not headings in capitals.
  const book = script.format === 'book';
  for (const b of script.blocks) {
    const x = b.text.replace(/\s+$/, '');
    const inSpeech = b.type === 'paren' || b.type === 'dialogue';
    const afterSpeech = prev && (prev.type === 'character' || prev.type === 'paren' || prev.type === 'dialogue');
    if (prev && !(inSpeech && afterSpeech) && out.length && out[out.length - 1] !== '') out.push('');
    switch (b.type) {
      case 'scene': {
        const u = book ? x : x.toUpperCase();
        out.push((SCENE_RE.test(u + ' ') ? u : '.' + u) + (b.sceneNumber ? ` #${b.sceneNumber}#` : ''));
        break;
      }
      case 'shot': out.push('!' + (book || script.format === 'game' ? x : x.toUpperCase())); break;
      case 'action': {
        const centered = /^>\s*(.*?)\s*<$/.exec(x);
        if (centered) { out.push(`> ${centered[1]} <`); break; }
        const ls = x.split('\n');
        const first = ls[0].trim();
        // Lines that would read as something else are forced to stay action.
        const looks = SCENE_RE.test(first + ' ') || (isUpperLine(first) && ls.length === 1) || /^[.!@#=>~[]/.test(first);
        out.push((looks ? '!' : '') + ls.join('\n'));
        break;
      }
      case 'character': {
        const n = book ? x : x.toUpperCase();
        const noExt = x.replace(/\([^)]*\)/g, '');
        const needAt = !/[A-Z]/.test(n.replace(/\([^)]*\)/g, '')) || noExt !== noExt.toUpperCase();
        out.push((needAt ? '@' + x : n) + (b.dualSide === 'R' ? ' ^' : ''));
        break;
      }
      case 'paren': {
        let t = x.trim();
        if (t[0] !== '(') t = '(' + t;
        if (t[t.length - 1] !== ')') t += ')';
        out.push(t);
        break;
      }
      case 'dialogue': out.push(x.split('\n').map((l) => (l.trim() ? l : '  ')).join('\n')); break;
      case 'transition': {
        const tu = x.toUpperCase().trim();
        out.push(/TO:$/.test(tu) ? tu : '> ' + (book ? x.trim() : tu));
        break;
      }
      case 'note': out.push(`[[${x}]]`); break;
      case 'section': out.push('# ' + x); break;
      case 'synopsis': out.push('= ' + x); break;
      case 'pageBreak': out.push('==='); break;
    }
    prev = b;
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
