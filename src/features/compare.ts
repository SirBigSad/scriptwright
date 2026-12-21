// Comparing the script with an earlier draft (a snapshot, a kept save, or a file), change by change,
// and taking a single change back. Pure.
import type { Block } from '../model/ast';
import { editBlock, uid } from '../model/ast';
import { diff } from './diff';

export interface DraftChange {
  kind: 'added' | 'removed' | 'changed' | 'moved';
  /** The line as it was (removed, changed, moved) and as it is (added, changed, moved). */
  was?: Block;
  now?: Block;
  /** The heading of the scene it is in, as the script stands (for a removed line: where it used to be). */
  scene: string;
  key: string;
}

const byId = (a: Block, b: Block) => a.id === b.id;
/** Do the two drafts share their lines' ids (a snapshot of this script), or not (a file from outside)? */
const sharesIds = (old: readonly Block[], now: readonly Block[]) => { const ids = new Set(old.map((b) => b.id)); return now.some((b) => ids.has(b.id)); };
const same = (a: Block, b: Block) => a.type === b.type && a.text === b.text && a.dualSide === b.dualSide && !!a.omitted === !!b.omitted;

/**
 * What changed from `old` to `now`, in script order. Lines are matched by their ids when the two
 * drafts share them (a snapshot of this script), otherwise by what they say (a file from outside).
 */
export function compareDrafts(old: readonly Block[], now: readonly Block[]): DraftChange[] {
  const shared = sharesIds(old, now);
  const ops = diff(old, now, shared ? byId : same);
  const out: DraftChange[] = [];
  let scene = '', oldScene = '';
  const pendingDel: Block[] = [];
  const flush = () => { for (const b of pendingDel.splice(0)) out.push({ kind: 'removed', was: b, scene: scene || oldScene, key: 'r' + b.id }); };
  for (const op of ops) {
    if (op.kind === 'del') { if (op.a.type === 'scene') oldScene = op.a.text; pendingDel.push(op.a); continue; }
    if (op.kind === 'add') {
      // A line that went and a line that came in the same place, of the same kind, is one changed line.
      const k = shared ? -1 : pendingDel.findIndex((d) => d.type === op.b.type);
      if (op.b.type === 'scene') scene = op.b.text;
      if (k >= 0) { const was = pendingDel.splice(k, 1)[0]; out.push({ kind: 'changed', was, now: op.b, scene, key: 'c' + op.b.id }); }
      else out.push({ kind: 'added', now: op.b, scene, key: 'a' + op.b.id });
      continue;
    }
    flush();
    if (op.b.type === 'scene') { scene = op.b.text; oldScene = op.a.text; }
    if (!same(op.a, op.b)) out.push({ kind: 'changed', was: op.a, now: op.b, scene, key: 'c' + op.b.id });
  }
  flush();
  if (!shared) return out;
  // The same line gone from one place and come in another has moved: one change, not two.
  const gone = new Map(out.filter((c) => c.kind === 'removed').map((c) => [c.was!.id, c]));
  return out.flatMap((c): DraftChange[] => {
    if (c.kind === 'added' && gone.has(c.now!.id)) return [{ kind: 'moved', was: gone.get(c.now!.id)!.was, now: c.now, scene: c.scene, key: 'm' + c.now!.id }];
    if (c.kind === 'removed' && now.some((b) => b.id === c.was!.id)) return [];
    return [c];
  });
}

export function changeTotals(list: readonly DraftChange[]): { added: number; removed: number; changed: number; scenes: number } {
  const n = (k: DraftChange['kind']) => list.filter((c) => c.kind === k).length;
  return { added: n('added'), removed: n('removed'), changed: n('changed') + n('moved'), scenes: new Set(list.map((c) => c.scene)).size };
}

/** Where a line of `old` belongs in `now`: the index of the nearest line before it that both drafts have (-1: at the top). */
function placeOf(old: readonly Block[], now: readonly Block[], eq: (a: Block, b: Block) => boolean, id: string): number {
  let j = -1, after = -1;
  for (const op of diff(old, now, eq)) {
    if (op.kind === 'add') j++;
    else if (op.kind === 'same') after = ++j;
    else if (op.a.id === id) return after;
  }
  return after;
}

/**
 * Takes one change back: an added line goes, a changed line reads as it did, a moved line returns to
 * its place, a removed line returns after the nearest line before it that is still in the script.
 */
export function takeBack(now: readonly Block[], old: readonly Block[], c: DraftChange): Block[] {
  const shared = sharesIds(old, now);
  if (c.kind === 'added' && c.now) return now.filter((b) => b.id !== c.now!.id);
  if (c.kind === 'changed' && c.now && c.was) {
    const was = c.was;
    // A draft from outside has its own pairs of side-by-side speeches: only the words and the kind come back.
    const patch = shared ? { type: was.type, text: was.text, dualSide: was.dualSide, dualGroup: was.dualGroup, omitted: was.omitted } : { type: was.type, text: was.text, omitted: was.omitted };
    return now.map((b) => (b.id === c.now!.id ? editBlock(b, patch) : b));
  }
  if (c.kind === 'moved' && c.now) {
    const line = now.find((b) => b.id === c.now!.id);
    if (!line) return now as Block[];
    const out = now.filter((b) => b !== line);
    out.splice(placeOf(old, out, byId, line.id) + 1, 0, line);
    return out;
  }
  if (c.kind === 'removed' && c.was) {
    const was = c.was;
    if (shared && now.some((b) => b.id === was.id)) return now as Block[];
    if (!old.some((b) => b.id === was.id)) return now as Block[];
    const out = now.slice();
    // From a file, the line comes in as a new line of this script, so the two drafts stay apart.
    const line: Block = shared ? was : { ...was, id: uid(), dualSide: undefined, dualGroup: undefined };
    out.splice(placeOf(old, now, shared ? byId : same, was.id) + 1, 0, line);
    return out;
  }
  return now as Block[];
}
