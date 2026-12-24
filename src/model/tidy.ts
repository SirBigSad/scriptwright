// Repairs any script read from storage, a backup or an older version, so old saves always open.
// Safe to run twice. A new field gets its default here.
import { BLOCK_TYPES, emptyTitlePage, makeBlock, newRevisions, now, uid, deviceId } from './ast';
import { goalOf, tidyBook } from './book';
import { tidyFormat } from './formats';
import { tidyGame } from './game';
import { tidyPlan } from './planner';
import type { Beat, Block, BlockType, CastLine, CharCard, Front, PageSet, Pin, Plot, Revisions, SceneMeta, SceneTake, Script, Shot, TitlePage, Voice, Bookmark, Pitch, PlaceCard, PrintSet, Schedule, Strip } from './ast';

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

// A block's id (and a dual group's) is written into the page as an attribute and names the block
// everywhere, so it is only ever letters, digits and . : _ - (what this app and the first one made).
// Anything else, which only a damaged or hand-made file can hold, is swapped for an id worked out
// from it: the same odd id always gives the same safe one, so scene cards, margin notes, bookmarks
// and takes that name the block still find it, and two devices that sync agree.
const SAFE_ID = /^[\w.:-]{1,64}$/;
export function safeId(id: string): string {
  if (!id || SAFE_ID.test(id)) return id;
  let a = 0x811c9dc5, b = 0x9e3779b9 ^ id.length;
  for (let i = 0; i < id.length; i++) {
    const c = id.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + i), 0x85ebca6b) ^ (b >>> 13);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `id-${hex(a)}${hex(b)}`;
}

function tidyBlock(raw: unknown, seen: Set<string>): Block | null {
  if (!isObj(raw)) return null;
  let id = safeId(str(raw.id));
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
    b.dualGroup = safeId(str(raw.dualGroup));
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
  if (typeof tpRaw.issue === 'string') tp.issue = tpRaw.issue.trim() ? tpRaw.issue : '';
  const seen = new Set<string>();
  let blocks = (Array.isArray(p.blocks) ? p.blocks : []).map((b) => tidyBlock(b, seen)).filter((b): b is Block => !!b);
  if (!blocks.length) blocks = [makeBlock('scene', '')];
  blocks = tidyDual(blocks);
  const ids = new Set(blocks.filter((b) => b.type === 'scene').map((b) => b.id));
  const scenes: Record<string, SceneMeta> = {};
  if (isObj(p.scenes)) {
    for (const [rawId, m] of Object.entries(p.scenes)) {
      const id = safeId(rawId);
      if (!ids.has(id) || !isObj(m) || scenes[id]) continue;
      const sm: SceneMeta = { rev: typeof m.rev === 'number' ? m.rev : 1, updatedAt: str(m.updatedAt) || now() };
      if (str(m.synopsis)) sm.synopsis = str(m.synopsis);
      if (str(m.color)) sm.color = str(m.color);
      if (str(m.title)) sm.title = str(m.title);
      if (m.status === 'idea' || m.status === 'draft' || m.status === 'done') sm.status = m.status;
      if (str(m.beatId)) sm.beatId = str(m.beatId);
      if (Array.isArray(m.takes)) {
        const takes: SceneTake[] = [];
        for (const t of m.takes.filter(isObj)) {
          const tb = (Array.isArray(t.blocks) ? t.blocks : []).map((b) => tidyBlock(b, new Set())).filter((b): b is Block => !!b);
          if (!tb.length) continue;
          const take: SceneTake = { id: str(t.id) || uid(), label: str(t.label) || 'Take', blocks: tb, createdAt: str(t.createdAt) || now(), from: t.from === 'conflict' ? 'conflict' : 'writer' };
          if (str(t.device)) take.device = str(t.device);
          takes.push(take);
        }
        if (takes.length) sm.takes = takes;
      }
      if (Array.isArray(m.shots)) {
        const shots: Shot[] = m.shots.filter(isObj).map((x) => {
          const sh: Shot = { id: str(x.id) || uid(), framing: str(x.framing), movement: str(x.movement), lens: str(x.lens), note: str(x.note) };
          if (str(x.sketchId)) sh.sketchId = str(x.sketchId);
          return sh;
        });
        if (shots.length) sm.shots = shots;
      }
      const goal = goalOf(m.goal);
      if (goal) sm.goal = goal; else if (m.goal === 0) sm.goal = 0;
      if (typeof m.timed === 'number' && m.timed > 0) sm.timed = Math.round(m.timed);
      if (Array.isArray(m.plots)) { const pl = m.plots.filter((x): x is string => typeof x === 'string' && !!x); if (pl.length) sm.plots = [...new Set(pl)]; }
      if (Array.isArray(m.items)) {
        const items = m.items.filter(isObj).filter((x) => str(x.name).trim() && str(x.cat)).map((x) => ({ id: str(x.id) || uid(), cat: str(x.cat), name: str(x.name).trim() }));
        if (items.length) sm.items = items;
      }
      if (Array.isArray(m.links)) {
        const links = m.links.filter(isObj).filter((x) => str(x.url).trim()).map((x) => ({ id: str(x.id) || uid(), url: str(x.url).trim(), title: str(x.title) }));
        if (links.length) sm.links = links;
      }
      if (Array.isArray(m.pics)) {
        const pics = m.pics.filter(isObj).filter((x) => str(x.id)).map((x) => ({ id: str(x.id), name: str(x.name) }));
        if (pics.length) sm.pics = pics;
      }
      scenes[id] = sm;
    }
  }
  const t = now();
  const beats: Beat[] = [];
  const beatIds = new Set<string>();
  for (const raw of (Array.isArray(p.beats) ? p.beats : []).filter(isObj)) {
    let id = str(raw.id);
    if (!id || beatIds.has(id)) id = uid();
    beatIds.add(id);
    const b: Beat = { id, title: str(raw.title), text: str(raw.text), rev: typeof raw.rev === 'number' ? raw.rev : 1, updatedAt: str(raw.updatedAt) || t };
    if (str(raw.color)) b.color = str(raw.color);
    if (typeof raw.at === 'number' && raw.at >= 0 && raw.at <= 1) b.at = raw.at;
    beats.push(b);
  }
  for (const m of Object.values(scenes)) if (m.beatId && !beatIds.has(m.beatId)) delete m.beatId;
  const revisions: Revisions = newRevisions();
  if (isObj(p.revisions)) {
    const sets = (Array.isArray(p.revisions.sets) ? p.revisions.sets : []).filter(isObj)
      .map((x) => ({ id: str(x.id), name: str(x.name), color: str(x.color) || '#8FB8E8' })).filter((x) => x.id && x.name);
    if (sets.length) revisions.sets = sets;
    const active = str(p.revisions.active);
    if (active && revisions.sets.some((x) => x.id === active)) revisions.active = active;
    if (str(p.revisions.startedAt)) revisions.startedAt = str(p.revisions.startedAt);
  }
  const blockIds = new Set(blocks.map((b) => b.id));
  const pins: Pin[] = [];
  for (const raw of (Array.isArray(p.pins) ? p.pins : []).filter(isObj)) {
    if (blockIds.has(safeId(str(raw.blockId))) && str(raw.sketchId)) pins.push({ id: str(raw.id) || uid(), blockId: safeId(str(raw.blockId)), sketchId: str(raw.sketchId), rev: typeof raw.rev === 'number' ? raw.rev : 1, updatedAt: str(raw.updatedAt) || t });
  }
  const voices: Record<string, Voice> = {};
  if (isObj(p.voices)) for (const [name, v] of Object.entries(p.voices)) {
    if (!isObj(v)) continue;
    const num = (x: unknown, d: number) => (typeof x === 'number' && x >= 0.5 && x <= 2 ? x : d);
    voices[name] = { pitch: num(v.pitch, 1), rate: num(v.rate, 1) };
    if (str(v.voice)) voices[name].voice = str(v.voice);
  }
  const plots: Plot[] = [];
  for (const raw of (Array.isArray(p.plots) ? p.plots : []).filter(isObj)) {
    if (!str(raw.id) || plots.some((x) => x.id === str(raw.id))) continue;
    plots.push({ id: str(raw.id), name: str(raw.name) || 'Story', color: str(raw.color) || '#5E7285', rev: typeof raw.rev === 'number' ? raw.rev : 1, updatedAt: str(raw.updatedAt) || t });
  }
  for (const m of Object.values(scenes)) if (m.plots) { m.plots = m.plots.filter((id) => plots.some((x) => x.id === id)); if (!m.plots.length) delete m.plots; }
  const cast: Record<string, CharCard> = {};
  if (isObj(p.cast)) for (const [name, c] of Object.entries(p.cast)) {
    if (!isObj(c) || !name.trim()) continue;
    const card: CharCard = { role: str(c.role), age: str(c.age), job: str(c.job), goal: str(c.goal), conflict: str(c.conflict), voice: str(c.voice), notes: str(c.notes), rev: typeof c.rev === 'number' ? c.rev : 1, updatedAt: str(c.updatedAt) || t };
    if (c.pinned === true) card.pinned = true;
    if (str(c.traits).trim()) card.traits = str(c.traits);
    cast[name.trim().toUpperCase()] = card;
  }
  const here = new Set(blocks.map((b) => b.id));
  const bookmarks: Bookmark[] = [];
  for (const raw of (Array.isArray(p.bookmarks) ? p.bookmarks : []).filter(isObj)) {
    if (!str(raw.id) || !here.has(safeId(str(raw.blockId))) || bookmarks.some((x) => x.id === str(raw.id))) continue;
    bookmarks.push({ id: str(raw.id), blockId: safeId(str(raw.blockId)), name: str(raw.name) || 'Bookmark', rev: typeof raw.rev === 'number' ? raw.rev : 1, updatedAt: str(raw.updatedAt) || t });
  }
  const s: Script = {
    v: 2, id: str(p.id) || uid(), title, titlePage: tp, blocks, scenes, plots, cast, bookmarks,
    paper: p.paper === 'a4' ? 'a4' : 'letter', beats, revisions, pins, voices,
    rev: typeof p.rev === 'number' && p.rev > 0 ? Math.floor(p.rev) : 1,
    createdAt: str(p.createdAt) || t, updatedAt: str(p.updatedAt) || t,
  };
  const format = tidyFormat(p.format);
  if (format) s.format = format;
  // The stripboard: a scene once, only while it is in the script; a day break once.
  if (isObj(p.schedule) && Array.isArray(p.schedule.strips)) {
    const sc = p.schedule, had = new Set<string>(), strips: Strip[] = [];
    for (const x of (sc.strips as unknown[]).filter(isObj)) {
      const id = x.day === true ? str(x.id) : safeId(str(x.id));
      if (!id || had.has(id) || (x.day !== true && !ids.has(id))) continue;
      had.add(id);
      strips.push(x.day === true ? { id, day: true } : { id });
    }
    const days: Schedule['days'] = {};
    if (isObj(sc.days)) for (const [id, d] of Object.entries(sc.days)) if (isObj(d) && strips.some((x) => x.day && x.id === id)) days[id] = { date: str(d.date), call: str(d.call), note: str(d.note) };
    if (strips.length) s.schedule = { strips, days, rev: typeof sc.rev === 'number' ? sc.rev : 1, updatedAt: str(sc.updatedAt) || t };
  }
  if (isObj(p.places)) {
    const places: Record<string, PlaceCard> = {};
    for (const [name, c] of Object.entries(p.places)) {
      if (!isObj(c) || !name.trim()) continue;
      places[name.trim().toUpperCase()] = { address: str(c.address), contact: str(c.contact), access: str(c.access), hours: str(c.hours), notes: str(c.notes), rev: typeof c.rev === 'number' ? c.rev : 1, updatedAt: str(c.updatedAt) || t };
    }
    if (Object.keys(places).length) s.places = places;
  }
  if (isObj(p.print)) {
    const pr: PrintSet = {};
    if (p.print.contd === true) pr.contd = true;
    if (str(p.print.header).trim()) pr.header = str(p.print.header);
    if (str(p.print.footer).trim()) pr.footer = str(p.print.footer);
    if (Object.keys(pr).length) s.print = pr;
  }
  if (isObj(p.pitch)) {
    const q = p.pitch;
    const pitch: Pitch = { logline: str(q.logline), genre: str(q.genre), tone: str(q.tone), synopsis: str(q.synopsis), treatment: str(q.treatment), rev: typeof q.rev === 'number' ? q.rev : 1, updatedAt: str(q.updatedAt) || t };
    if (pitch.logline || pitch.genre || pitch.tone || pitch.synopsis || pitch.treatment) s.pitch = pitch;
  }
  if (isObj(p.pageSet)) {
    const ps: PageSet = {};
    for (const k of ['plainHeads', 'actPages', 'sceneStyle', 'noWho', 'noEntrances', 'noNumbers', 'noHeader', 'namesBeside', 'lineIds', 'chapterWords', 'chapterPlain', 'noChapterNo'] as const) if (p.pageSet[k] === true) ps[k] = true;
    if (Object.keys(ps).length) s.pageSet = ps;
  }
  if (isObj(p.front)) {
    const f = p.front, had = new Set<string>(), list: CastLine[] = [];
    for (const c of (Array.isArray(f.cast) ? f.cast : []).filter(isObj)) {
      const name = str(c.name).trim();
      if (!name || had.has(name.toUpperCase())) continue;
      had.add(name.toUpperCase());
      list.push({ name, who: str(c.who), ...(c.off === true ? { off: true as const } : {}) });
    }
    const front: Front = { cast: list, place: str(f.place), time: str(f.time), notes: str(f.notes), rev: typeof f.rev === 'number' ? f.rev : 1, updatedAt: str(f.updatedAt) || t };
    if (list.length || front.place || front.time || front.notes) s.front = front;
  }
  const plan = tidyPlan(p.comic, safeId, t);
  if (plan) s.comic = plan;
  const game = tidyGame(p.game, safeId, t);
  if (game) s.game = game;
  const book = tidyBook(p.book);
  if (book) s.book = book;
  if (isObj(p.marks)) {
    const marks: NonNullable<Script['marks']> = {};
    for (const k of ['format', 'pageSet', 'front', 'comic', 'game', 'book'] as const) if (/^-?\d{4}-[\dT:.Z-]+$/.test(str(p.marks[k]))) marks[k] = str(p.marks[k]);
    if (Object.keys(marks).length) s.marks = marks;
  }
  if (str(p.orderAt)) s.orderAt = str(p.orderAt);
  if (str(p.beatTemplate)) s.beatTemplate = str(p.beatTemplate);
  if (Array.isArray(p.lockedPages)) s.lockedPages = p.lockedPages.map((x) => (typeof x === 'string' ? safeId(x) : null));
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
