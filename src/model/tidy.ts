// Repairs any script read from storage, a backup or an older version, so old saves always open.
// Safe to run twice. A new field gets its default here.
import { BLOCK_TYPES, emptyTitlePage, makeBlock, now, uid, deviceId } from './ast';
import type { Block, BlockType, Script, SceneMeta, TitlePage } from './ast';

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

function tidyBlock(raw: unknown, seen: Set<string>): Block | null {
  if (!isObj(raw)) return null;
  let id = str(raw.id);
  if (!id || seen.has(id)) id = uid();
  seen.add(id);
  const type = (BLOCK_TYPES as readonly string[]).includes(str(raw.type)) ? (raw.type as BlockType) : 'action';
  const b: Block = {
    id, type, text: str(raw.text),
    rev: typeof raw.rev === 'number' && raw.rev > 0 ? Math.floor(raw.rev) : 1,
    updatedAt: str(raw.updatedAt) || now(),
    deviceId: str(raw.deviceId) || deviceId(),
  };
  const speech = type === 'character' || type === 'paren' || type === 'dialogue';
  if (speech && str(raw.dualGroup) && (raw.dualSide === 'L' || raw.dualSide === 'R')) {
    b.dualGroup = str(raw.dualGroup);
    b.dualSide = raw.dualSide;
  }
  if (type === 'scene' && str(raw.sceneNumber)) b.sceneNumber = str(raw.sceneNumber);
  if (raw.omitted === true) b.omitted = true;
  if (str(raw.revisionSetId)) b.revisionSetId = str(raw.revisionSetId);
  if (str(raw.color)) b.color = str(raw.color);
  if (Array.isArray(raw.takes)) {
    const takes = raw.takes.filter(isObj).map((t) => ({ id: str(t.id) || uid(), text: str(t.text), at: str(t.at) || now() }));
    if (takes.length) b.takes = takes;
  }
  if (isObj(raw.fdx)) {
    const f = raw.fdx;
    const keep: Block['fdx'] = {};
    if (isObj(f.attrs)) {
      const a: Record<string, string> = {};
      for (const [k, v] of Object.entries(f.attrs)) if (typeof v === 'string') a[k] = v;
      if (Object.keys(a).length) keep.attrs = a;
    }
    if (str(f.raw) && typeof f.rawKey === 'string') { keep.raw = str(f.raw); keep.rawKey = f.rawKey; }
    if (keep.attrs || keep.raw) b.fdx = keep;
  }
  return b;
}

/** A dual group is only real when it has a left and a right speech next to each other. */
function tidyDual(blocks: Block[]): Block[] {
  const sides = new Map<string, Set<string>>();
  for (const b of blocks) if (b.dualGroup && b.dualSide) {
    if (!sides.has(b.dualGroup)) sides.set(b.dualGroup, new Set());
    sides.get(b.dualGroup)!.add(b.dualSide);
  }
  return blocks.map((b) => {
    if (!b.dualGroup) return b;
    const s = sides.get(b.dualGroup);
    if (s && s.size === 2) return b;
    const c = { ...b };
    delete c.dualGroup; delete c.dualSide;
    return c;
  });
}

export function tidyScript(raw: unknown): Script {
  const p: Loose = isObj(raw) ? raw : {};
  const title = str(p.title) || 'Untitled';
  const tpRaw: Loose = isObj(p.titlePage) ? p.titlePage : {};
  const tp: TitlePage = emptyTitlePage(title);
  for (const k of Object.keys(tp) as (keyof TitlePage)[]) if (typeof tpRaw[k] === 'string') tp[k] = tpRaw[k] as string;
  const seen = new Set<string>();
  let blocks = (Array.isArray(p.blocks) ? p.blocks : []).map((b) => tidyBlock(b, seen)).filter((b): b is Block => !!b);
  if (!blocks.length) blocks = [makeBlock('scene', '')];
  blocks = tidyDual(blocks);
  const ids = new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id));
  const scenes: Record<string, SceneMeta> = {};
  if (isObj(p.scenes)) {
    for (const [id, m] of Object.entries(p.scenes)) {
      if (!ids.has(id) || !isObj(m)) continue;
      const sm: SceneMeta = { rev: typeof m.rev === 'number' ? m.rev : 1, updatedAt: str(m.updatedAt) || now() };
      if (str(m.synopsis)) sm.synopsis = str(m.synopsis);
      if (str(m.color)) sm.color = str(m.color);
      if (str(m.title)) sm.title = str(m.title);
      scenes[id] = sm;
    }
  }
  const t = now();
  const s: Script = {
    v: 2, id: str(p.id) || uid(), title, titlePage: tp, blocks, scenes,
    paper: p.paper === 'a4' ? 'a4' : 'letter',
    rev: typeof p.rev === 'number' && p.rev > 0 ? Math.floor(p.rev) : 1,
    createdAt: str(p.createdAt) || t, updatedAt: str(p.updatedAt) || t,
  };
  if (Array.isArray(p.lockedPages)) s.lockedPages = p.lockedPages.map((x) => (typeof x === 'string' ? x : null));
  if (isObj(p.fdx) && isObj(p.fdx.rootAttrs)) {
    const f = p.fdx;
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const rootAttrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(f.rootAttrs as Loose)) if (typeof v === 'string') rootAttrs[k] = v;
    s.fdx = { rootAttrs, before: strs(f.before), after: strs(f.after) };
    if (str(f.titleRaw) && typeof f.titleKey === 'string') { s.fdx.titleRaw = str(f.titleRaw); s.fdx.titleKey = f.titleKey; }
  }
  return s;
}
