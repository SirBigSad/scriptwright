// Before a script is sent out: a copy with the production marks taken off, and what is still worth
// putting right, said in plain words. Pure.
import type { Script } from '../model/ast';
import { profileOf } from '../model/formats';
import type { PageLayout } from '../pagination/paginate';
import { checkFormat } from './check';

/**
 * The script as a stranger should read it: no locked numbers or pages, no revision marks, no omitted
 * scenes, no CONTINUED, no drawings in the margins. Notes never print. The words are not touched, and
 * neither is the script itself: this is only what the PDF is made from.
 */
export function cleanCopy(s: Script): Script {
  let gone = false;
  const blocks = s.blocks.filter((b) => {
    if (b.type === 'scene') gone = !!b.omitted;
    else if (b.type === 'section') gone = false;
    return !gone && b.type !== 'note';
  }).map((b) => {
    if (!b.sceneNumber && !b.revisionSetId) return b;
    const c = { ...b };
    delete c.sceneNumber; delete c.revisionSetId;
    return c;
  });
  const out: Script = { ...s, blocks, pins: [], revisions: { ...s.revisions, active: null } };
  delete out.lockedPages;
  if (s.print?.contd) { out.print = { ...s.print }; delete out.print.contd; }
  return out;
}

export interface Advice {
  id: string;
  what: string;
  /** Where to put it right; left out when the clean copy does it by itself. */
  fix?: 'title' | 'check' | 'front' | 'print';
}
/** What to look at before sending. The ones without a `fix` are taken care of by the clean copy. */
export function beforeSending(s: Script, layout: PageLayout | null): Advice[] {
  const P = profileOf(s.format), out: Advice[] = [], tp = s.titlePage;
  if (!tp.author.trim()) out.push({ id: 'author', what: 'The title page has no name on it. A reader cannot tell who wrote this.', fix: 'title' });
  if (!tp.contact.trim()) out.push({ id: 'contact', what: 'The title page has no contact. Add an email address or an agent, so someone who likes it can say so.', fix: 'title' });
  if (P.id === 'stage' && !s.front) out.push({ id: 'front', what: 'There is no cast, place and time page. A theatre looks at it first, to see how many actors the play needs.', fix: 'front' });
  const slips = checkFormat(s.blocks, P).filter((x) => !x.habit).length;
  if (slips) out.push({ id: 'slips', what: `${slips} ${slips === 1 ? 'line' : 'lines'} a reader might trip on. They are listed below.`, fix: 'check' });
  const pages = layout?.pages.length ?? 0;
  if (P.length.over && pages > P.length.over) out.push({ id: 'long', what: `It is ${pages} pages, which is long. ${P.length.say}` });
  if (/\{date\}|\{revision\}/i.test(`${s.print?.header ?? ''}${s.print?.footer ?? ''}`)) out.push({ id: 'header', what: 'The header or footer prints a date or a revision. That can make a script look old before it is read.', fix: 'print' });
  // What the clean copy leaves out by itself, said so that nobody wonders where it went.
  const off = [
    P.id === 'screenplay' && s.blocks.some((b) => b.sceneNumber) && 'the locked scene numbers', s.lockedPages && 'the locked pages', s.blocks.some((b) => b.revisionSetId) && 'the revision marks',
    s.blocks.some((b) => b.omitted) && 'the omitted scenes', s.print?.contd && 'CONTINUED', s.pins.length > 0 && 'the ink in the margins',
  ].filter((x): x is string => !!x);
  if (off.length) out.push({ id: 'off', what: `The clean copy leaves out ${off.length > 1 ? `${off.slice(0, -1).join(', ')} and ${off[off.length - 1]}` : off[0]}. They stay in your script.` });
  return out;
}
