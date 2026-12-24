// Final Draft (.fdx) in and out, without losing anything.
//
// How nothing gets lost:
//  - every paragraph Scriptwright did not change is written back exactly as it stood in the file
//    (block.fdx.raw, valid while block.fdx.rawKey still matches);
//  - attributes of a paragraph that Scriptwright has no field for are kept in block.fdx.attrs;
//  - every other part of the file (settings, SmartType lists, revisions table…) is kept whole in
//    script.fdx and written back in the same order.
import { creditOf, emptyTitlePage, makeBlock, newScript, uid } from '../model/ast';
import type { RevisionSet } from '../model/ast';
import type { Block, BlockType, Script, SceneMeta, TitlePage } from '../model/ast';
import { fromRuns, toRuns } from './emphasis';
import type { Run } from './emphasis';
import { encode, encodeAttr, kid, kids, parseXml, textOf } from './xml';
import type { XmlNode } from './xml';

const TYPE_IN: Record<string, BlockType> = {
  'Scene Heading': 'scene', Action: 'action', Character: 'character', Parenthetical: 'paren',
  Dialogue: 'dialogue', Transition: 'transition', Shot: 'shot', Lyrics: 'dialogue',
};
const TYPE_OUT: Partial<Record<BlockType, string>> = {
  scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical',
  dialogue: 'Dialogue', transition: 'Transition', shot: 'Shot', section: 'Outline 1', synopsis: 'General',
};
function typeIn(t: string | undefined): BlockType {
  if (!t) return 'action';
  if (TYPE_IN[t]) return TYPE_IN[t];
  if (/^Outline \d/.test(t)) return 'section';
  return 'action'; // General, Cast List, New Act, End of Act… keep their own name in fdx.attrs.Type
}

const TITLE_MARK = '\u0000title';
const SP = 'SceneProperties.';

// ---------- colours ----------
/** Final Draft writes #RRRRGGGGBBBB. */
function colorIn(c: string): string {
  const m = /^#([0-9a-fA-F]{2})[0-9a-fA-F]{2}([0-9a-fA-F]{2})[0-9a-fA-F]{2}([0-9a-fA-F]{2})[0-9a-fA-F]{2}$/.exec(c);
  return m ? `#${m[1]}${m[2]}${m[3]}`.toUpperCase() : c;
}
function colorOut(c: string): string {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(c);
  return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toUpperCase() : c;
}

// ---------- the key that says "this paragraph is still as the file had it" ----------
interface Para { breakBefore: boolean; main: Block; notes: Block[] }
type Group = { kind: 'para'; para: Para } | { kind: 'dual'; breakBefore: boolean; paras: Para[] } | { kind: 'note'; note: Block };

function paraKey(p: Para, meta: SceneMeta | undefined): string {
  return JSON.stringify([
    p.breakBefore, p.main.type, p.main.text, p.main.sceneNumber ?? '', p.main.revisionSetId ?? '', p.main.dualSide ?? '',
    p.notes.map((n) => n.text),
    p.main.type === 'scene' && meta ? [meta.title ?? '', meta.color ?? '', meta.synopsis ?? ''] : 0,
  ]);
}
const dualKey = (paras: Para[], breakBefore: boolean) => JSON.stringify([breakBefore, paras.map((p) => paraKey(p, undefined))]);

function titleKey(tp: TitlePage): string { return JSON.stringify([tp.title, tp.credit, tp.author, tp.source, tp.draft, tp.contact]); }

// ---------- reading ----------
function runsOf(p: XmlNode): { text: string; revision?: string } {
  const runs: Run[] = [];
  let revision: string | undefined;
  for (const t of kids(p, 'Text')) {
    const style = t.attrs.Style ?? '';
    if (t.attrs.RevisionID && t.attrs.RevisionID !== '0' && !revision) revision = t.attrs.RevisionID;
    runs.push({ text: textOf(t).replace(/\t/g, ' '), bold: /Bold/.test(style), italic: /Italic/.test(style), underline: /Underline/.test(style) });
  }
  return { text: fromRuns(runs).replace(/\r\n?/g, '\n'), revision };
}
const parasText = (node: XmlNode): string => kids(node, 'Paragraph').map((q) => runsOf(q).text).join('\n').trim();

export class FdxError extends Error {}

/** Reads a Final Draft file into a script. */
export function parseFdx(src: string, fallbackTitle = 'Untitled'): Script {
  src = src.replace(/^\uFEFF/, '');
  let root: XmlNode;
  try { root = parseXml(src); } catch (e) { throw new FdxError((e as Error).message); }
  if (root.name !== 'FinalDraft') throw new FdxError('This is not a Final Draft file.');
  const content = kid(root, 'Content');
  if (!content) throw new FdxError('This Final Draft file has no script in it.');

  const blocks: Block[] = [];
  const scenes: Record<string, SceneMeta> = {};
  const raw = (n: XmlNode) => src.slice(n.start, n.end);

  function readPara(p: XmlNode, extra: Partial<Block>, breakBefore: boolean): { para: Para; meta?: SceneMeta } {
    const type = typeIn(p.attrs.Type);
    const { text, revision } = runsOf(p);
    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.attrs)) {
      if (k === 'StartsNewPage' && v === 'Yes') continue;
      if (k === 'Number' && type === 'scene') continue;
      if (k === 'Type' && TYPE_OUT[type] === v) continue;
      attrs[k] = v;
    }
    const main = makeBlock(type, text, extra);
    if (type === 'scene' && p.attrs.Number) main.sceneNumber = p.attrs.Number;
    if (revision) main.revisionSetId = revision;
    let meta: SceneMeta | undefined;
    const sp = kid(p, 'SceneProperties');
    if (sp) {
      for (const [k, v] of Object.entries(sp.attrs)) if (k !== 'Title' && k !== 'Color') attrs[SP + k] = v;
      if (type === 'scene') {
        const m: SceneMeta = { rev: 1, updatedAt: main.updatedAt };
        if (sp.attrs.Title) m.title = sp.attrs.Title;
        if (sp.attrs.Color) m.color = colorIn(sp.attrs.Color);
        const sum = kid(sp, 'Summary');
        const syn = sum ? parasText(sum) : '';
        if (syn) m.synopsis = syn;
        if (m.title || m.color || m.synopsis) meta = m;
      }
    }
    if (Object.keys(attrs).length) main.fdx = { attrs };
    const notes = kids(p, 'ScriptNote').map((sn) => {
      const n = makeBlock('note', parasText(sn));
      if (Object.keys(sn.attrs).length) n.fdx = { attrs: { ...sn.attrs } };
      return n;
    });
    return { para: { breakBefore, main, notes }, meta };
  }

  for (const p of kids(content, 'Paragraph')) {
    const breakBefore = p.attrs.StartsNewPage === 'Yes';
    const dd = kid(p, 'DualDialogue');
    if (dd) {
      const group = uid();
      let side: 'L' | 'R' = 'L';
      let cues = 0;
      const paras: Para[] = [];
      for (const q of kids(dd, 'Paragraph')) {
        if (q.attrs.Type === 'Character') { cues++; if (cues > 1) side = 'R'; }
        const t = typeIn(q.attrs.Type);
        const speech = t === 'character' || t === 'paren' || t === 'dialogue';
        paras.push(readPara(q, speech ? { dualGroup: group, dualSide: side } : {}, false).para);
      }
      if (!paras.length) continue;
      if (breakBefore) blocks.push(makeBlock('pageBreak'));
      if (cues >= 2) {
        const first = paras[0].main;
        first.fdx = { ...(first.fdx ?? {}), raw: raw(p), rawKey: dualKey(paras, breakBefore) };
      } else for (const q of paras) { delete q.main.dualGroup; delete q.main.dualSide; }
      for (const q of paras) blocks.push(q.main, ...q.notes);
      continue;
    }
    const { para, meta } = readPara(p, {}, breakBefore);
    if (breakBefore) blocks.push(makeBlock('pageBreak'));
    if (meta) scenes[para.main.id] = meta;
    para.main.fdx = { ...(para.main.fdx ?? {}), raw: raw(p), rawKey: paraKey(para, meta) };
    blocks.push(para.main, ...para.notes);
  }

  // The title page.
  const tp = emptyTitlePage('');
  tp.credit = '';
  const tpNode = kid(root, 'TitlePage');
  if (tpNode) {
    const c = kid(tpNode, 'Content');
    const lines = (c ? kids(c, 'Paragraph') : []).map((q) => ({ s: runsOf(q).text.trim(), al: q.attrs.Alignment ?? 'Left' })).filter((l) => l.s);
    const contact: string[] = [];
    let wantAuthor = false;
    for (const l of lines) {
      const centered = l.al === 'Center';
      if (centered && !tp.title) tp.title = l.s;
      else if (centered && /^((written|screenplay|teleplay|story|created)\s+)?by$/i.test(l.s)) { tp.credit = l.s; wantAuthor = true; }
      else if (centered && wantAuthor) { tp.author = l.s; wantAuthor = false; }
      else if (centered && /^based on/i.test(l.s)) tp.source = l.s;
      else if (/draft|revis|\b(19|20)\d\d\b/i.test(l.s) && !tp.draft) tp.draft = l.s;
      else contact.push(l.s);
    }
    tp.contact = contact.join('\n');
  }

  const before: string[] = [], after: string[] = [];
  let seenContent = false;
  for (const c of kids(root)) {
    if (c === content) { seenContent = true; continue; }
    const s = c === tpNode ? TITLE_MARK : raw(c);
    (seenContent ? after : before).push(s);
  }

  const title = tp.title || fallbackTitle;
  const script = newScript(title, blocks.length ? blocks : undefined);
  // The file's own revision colours, so its marks show under their own names.
  const revNode = kid(root, 'Revisions');
  if (revNode) {
    const sets: RevisionSet[] = kids(revNode, 'Revision').filter((r) => r.attrs.ID && r.attrs.Name).map((r) => {
      const page = colorIn(r.attrs.PageColor ?? ''), ink = colorIn(r.attrs.Color ?? '');
      return { id: r.attrs.ID, name: r.attrs.Name, color: /^#(?!FFFFFF)[0-9A-F]{6}$/.test(page) ? page : /^#(?!000000)[0-9A-F]{6}$/.test(ink) ? ink : '#8FB8E8' };
    });
    if (sets.length) script.revisions = { sets, active: null };
  }
  script.titlePage = { ...tp, title: tp.title || title };
  script.scenes = scenes;
  script.fdx = { rootAttrs: { ...root.attrs }, before, after };
  if (tpNode) { script.fdx.titleRaw = raw(tpNode); script.fdx.titleKey = titleKey(script.titlePage); }
  return script;
}

// ---------- writing ----------
function attrText(attrs: [string, string][]): string {
  return attrs.map(([k, v]) => ` ${k}="${encodeAttr(v)}"`).join('');
}

function textXml(text: string, revision: string | undefined, indent: string): string {
  return toRuns(text).map((r) => {
    const style = [r.bold && 'Bold', r.italic && 'Italic', r.underline && 'Underline'].filter(Boolean).join('+');
    const a: [string, string][] = [];
    if (revision) a.push(['RevisionID', revision]);
    if (style) a.push(['Style', style]);
    return `${indent}<Text${attrText(a)}>${encode(r.text)}</Text>\n`;
  }).join('');
}

function paraXml(p: Para, meta: SceneMeta | undefined, indent: string): string {
  const b = p.main;
  const keep = b.fdx?.attrs ?? {};
  const type = keep.Type && typeIn(keep.Type) === b.type ? keep.Type : TYPE_OUT[b.type] ?? 'Action';
  const a: [string, string][] = [];
  for (const [k, v] of Object.entries(keep)) if (k !== 'Type' && !k.startsWith(SP)) a.push([k, v]);
  if (b.type === 'scene' && b.sceneNumber) a.push(['Number', b.sceneNumber]);
  if (p.breakBefore) a.push(['StartsNewPage', 'Yes']);
  a.push(['Type', type]);
  a.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const inner = indent + '  ';
  let out = `${indent}<Paragraph${attrText(a)}>\n`;
  const spAttrs: [string, string][] = Object.entries(keep).filter(([k]) => k.startsWith(SP)).map(([k, v]) => [k.slice(SP.length), v]);
  if (b.type === 'scene' && meta?.color) spAttrs.push(['Color', colorOut(meta.color)]);
  if (b.type === 'scene' && meta?.title) spAttrs.push(['Title', meta.title]);
  const syn = b.type === 'scene' ? meta?.synopsis : undefined;
  if (spAttrs.length || syn) {
    spAttrs.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    if (syn) {
      out += `${inner}<SceneProperties${attrText(spAttrs)}>\n${inner}  <Summary>\n`;
      for (const line of syn.split('\n')) out += `${inner}    <Paragraph>\n${textXml(line, undefined, inner + '      ')}${inner}    </Paragraph>\n`;
      out += `${inner}  </Summary>\n${inner}</SceneProperties>\n`;
    } else out += `${inner}<SceneProperties${attrText(spAttrs)}/>\n`;
  }
  for (const n of p.notes) {
    out += `${inner}<ScriptNote${attrText(Object.entries(n.fdx?.attrs ?? {}))}>\n`;
    for (const line of n.text.split('\n')) out += `${inner}  <Paragraph>\n${textXml(line, undefined, inner + '    ')}${inner}  </Paragraph>\n`;
    out += `${inner}</ScriptNote>\n`;
  }
  out += textXml(b.text, b.revisionSetId, inner);
  return out + `${indent}</Paragraph>\n`;
}

/** Puts the blocks into the paragraphs a Final Draft file has. */
function groups(blocks: readonly Block[]): Group[] {
  const out: Group[] = [];
  let breakNext = false;
  let last: Para | null = null;
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.type === 'pageBreak') { breakNext = true; last = null; i++; continue; }
    if (b.type === 'note') {
      if (last) last.notes.push(b); else out.push({ kind: 'note', note: b });
      i++; continue;
    }
    if (b.type === 'character' && b.dualGroup && b.dualSide === 'L') {
      const g = b.dualGroup;
      const paras: Para[] = [];
      while (i < blocks.length && (blocks[i].dualGroup === g || (blocks[i].type === 'note' && paras.length > 0))) {
        if (blocks[i].type === 'note') paras[paras.length - 1].notes.push(blocks[i]);
        else paras.push({ breakBefore: false, main: blocks[i], notes: [] });
        i++;
      }
      out.push({ kind: 'dual', breakBefore: breakNext, paras });
      breakNext = false; last = paras[paras.length - 1];
      continue;
    }
    last = { breakBefore: breakNext, main: b, notes: [] };
    out.push({ kind: 'para', para: last });
    breakNext = false;
    i++;
  }
  return out;
}

function titleXml(tp: TitlePage): string {
  const P = (s: string, al: string) => `      <Paragraph Alignment="${al}" Type="Action">\n        <Text>${encode(s)}</Text>\n      </Paragraph>\n`;
  let c = '';
  for (let k = 0; k < 12; k++) c += P('', 'Center');
  c += P(tp.title.toUpperCase(), 'Center') + P('', 'Center');
  if (creditOf(tp)) c += P(tp.credit, 'Center') + P('', 'Center');
  if (tp.author) for (const l of tp.author.split('\n')) c += P(l, 'Center');
  if (tp.source) c += P('', 'Center') + P(tp.source, 'Center');
  for (let k = 0; k < 10; k++) c += P('', 'Left');
  if (tp.draft) c += P(tp.draft, 'Left');
  if (tp.contact) for (const l of tp.contact.split('\n')) c += P(l, 'Left');
  return `<TitlePage>\n    <Content>\n${c}    </Content>\n  </TitlePage>`;
}

/** Writes a script as a Final Draft file. */
export function writeFdx(script: Script): string {
  const keep = script.fdx;
  const rootAttrs = keep?.rootAttrs && Object.keys(keep.rootAttrs).length ? keep.rootAttrs : { DocumentType: 'Script', Template: 'No', Version: '5' };
  let out = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft${attrText(Object.entries(rootAttrs))}>\n`;
  const title = () => (keep?.titleRaw && keep.titleKey === titleKey(script.titlePage) ? keep.titleRaw : titleXml(script.titlePage));
  // The title page goes back where the file had it, before the script or after.
  for (const s of keep?.before ?? []) out += `  ${s === TITLE_MARK ? title() : s}\n`;
  out += '  <Content>\n';
  for (const g of groups(script.blocks)) {
    if (g.kind === 'note') {
      // A note with no paragraph before it rides on an empty one.
      out += paraXml({ breakBefore: false, main: makeBlock('action', ''), notes: [g.note] }, undefined, '    ');
    } else if (g.kind === 'dual') {
      const first = g.paras[0].main;
      if (first.fdx?.raw && first.fdx.rawKey === dualKey(g.paras, g.breakBefore)) { out += `    ${first.fdx.raw}\n`; continue; }
      out += `    <Paragraph${g.breakBefore ? ' StartsNewPage="Yes"' : ''}>\n      <DualDialogue>\n`;
      for (const p of g.paras) out += paraXml(p, undefined, '        ');
      out += '      </DualDialogue>\n    </Paragraph>\n';
    } else {
      const b = g.para.main;
      const meta = script.scenes[b.id];
      if (b.fdx?.raw && b.fdx.rawKey === paraKey(g.para, meta)) out += `    ${b.fdx.raw}\n`;
      else out += paraXml(g.para, meta, '    ');
    }
  }
  out += '  </Content>\n';
  const after = keep?.after ?? [];
  for (const s of after) out += `  ${s === TITLE_MARK ? title() : s}\n`;
  if (!after.includes(TITLE_MARK) && !(keep?.before ?? []).includes(TITLE_MARK)) out += `  ${title()}\n`;
  // A script revised here, with no revisions table of its own from a file: write the colours used.
  const hasTable = [...(keep?.before ?? []), ...after].some((x) => x.startsWith('<Revisions'));
  if (!hasTable && script.blocks.some((b) => b.revisionSetId)) {
    const active = script.revisions.active ?? [...script.blocks].reverse().find((b) => b.revisionSetId)!.revisionSetId!;
    out += `  <Revisions ActiveSet="${encodeAttr(active)}" Location="7.75" RevisionMode="${script.revisions.active ? 'Yes' : 'No'}" RevisionsShown="Active" ShowAllMarks="No" ShowAllSets="No">\n`;
    for (const r of script.revisions.sets) out += `    <Revision Color="#000000000000" FullRevision="No" ID="${encodeAttr(r.id)}" Mark="*" Name="${encodeAttr(r.name)}" PageColor="${colorOut(r.color)}" Style=""/>\n`;
    out += '  </Revisions>\n';
  }
  return out + '</FinalDraft>\n';
}

export const isFdx = (text: string): boolean => /^\uFEFF?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<FinalDraft[\s>]/.test(text.slice(0, 2000));
