// The actions for the pitch page, the reader's copy and its notes, sides, the stripboard, the
// day-out-of-days table and call sheets, location cards, the margins of the printed page, and
// research on a scene. Builds on actions.ts (never the other way round).
import { flushSync } from 'react-dom';
import { pitchPage, pitchText, emptyPitch } from '../features/pitch';
import { cardFilled, moveCard, placeReport, placeRows, renamePlace } from '../features/places';
import { addReaderNotes, notesSaid, parseReaderNotes, readersCopy } from '../features/readers';
import { PICS_PER_SCENE, addLink, fitSize, tidyUrl } from '../features/research';
import type { Picture } from '../features/research';
import { sidesPick } from '../features/sides';
import { addDay, boardOf, callSheet, callSheetsText, dayGroups, doodText, dropDay, moveStrip, nudgeStrip, sceneFacts, sortLoose } from '../features/stripboard';
import type { SceneFact, SortBy } from '../features/stripboard';
import { makeBlock, now, uid } from '../model/ast';
import type { Pitch, PlaceCard, PrintSet, ShootDay, Strip } from '../model/ast';
import { profileOf } from '../model/formats';
import { platform } from '../platform';
import { deletePicture, getPictures, loadScript, putPicture } from '../store/db';
import { apply, closeSheet, editor, hooks, loadPdfFonts, openScript, safeName, saveNow, setDrawer, setSceneMeta, toast, updateScript, whenFree } from './actions';
import { app } from './state';

const cur = () => { const st = app.getState(); return { script: st.script!, blocks: editor.getBlocks(), layout: st.layout, rows: st.scenes }; };
/** What every strip shows, for the script as it is now. */
export const currentFacts = (): SceneFact[] => { const c = cur(); return sceneFacts(c.blocks, c.rows, c.layout); };

async function saveText(name: string, text: string, said: string): Promise<void> {
  try { if ((await platform().saveFile(name, 'text/plain', text)) === 'saved') toast(said); } catch (e) { console.error(e); toast('The file could not be saved.'); }
}
async function saveLines(title: string, name: string, lines: readonly string[], said: string): Promise<void> {
  try {
    const { linesPdf } = await import('../formats/planpdf');
    const bytes = await linesPdf(title, lines, await loadPdfFonts(), cur().script.paper);
    if ((await platform().saveBytes(name, 'application/pdf', bytes)) === 'saved') toast(said);
  } catch (e) { console.error(e); toast('The PDF could not be made.'); }
}

// ---------- the reader's copy and the notes that come back ----------
export async function exportReadersCopy(): Promise<void> {
  await saveNow();
  const { script, blocks } = cur();
  try {
    const r = await platform().saveFile(`${safeName(script.title)} (reader's copy).html`, 'text/html', readersCopy({ ...script, blocks }));
    if (r === 'saved') toast('Reader’s copy saved. Send that file to your reader.');
  } catch (e) { console.error(e); toast('The file could not be saved.'); }
}

hooks.notesFile = async (text) => {
  const file = parseReaderNotes(text);
  if (!file) return false;
  // The answer is a line at the foot of the page: the menu must not cover the script it is about.
  setDrawer(false);
  if (app.getState().script?.id !== file.scriptId) {
    if (!(await loadScript(file.scriptId))) {
      toast(`These are ${file.reader}’s notes on “${file.title || 'a script'}”. That script is not on this device, so nothing was added.`);
      platform().buzz('reject');
      return true;
    }
    await openScript(file.scriptId);
    // The page has to hold that script before lines can be added to it.
    flushSync(() => {});
    for (let k = 0; k < 40 && editor.peek()[0]?.id !== app.getState().script?.blocks[0]?.id; k++) await new Promise((r) => setTimeout(r, 25));
  }
  const s = app.getState().script;
  if (!s || s.id !== file.scriptId) return true;
  const r = addReaderNotes(editor.getBlocks(), file, profileOf(s.format), (t) => makeBlock('note', t), s.game);
  if (r.placed + r.byText + r.lost + r.whole > 0) { apply(r.blocks); platform().buzz('confirm'); }
  closeSheet();
  toast(notesSaid(file, r));
  return true;
};

// ---------- sides ----------
export async function exportSides(sceneIds: readonly string[], name: string): Promise<void> {
  await saveNow();
  const { script, blocks, rows } = cur();
  if (!sceneIds.length) { toast('Choose at least one scene.'); return; }
  try {
    const pick = sidesPick(blocks, rows, new Set(sceneIds), name);
    const { DEFAULT_PDF, makePdf } = await import('../formats/pdf');
    const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    const label = `SIDES${name ? `: ${name}` : ''} - ${script.title}`.slice(0, 80);
    const pdf = await makePdf({ ...script, blocks }, await loadPdfFonts(), { ...DEFAULT_PDF, titlePage: false, date, sides: { ...pick, label } });
    if (!pdf.scriptPages) { toast('There is nothing to print in those scenes.'); return; }
    const r = await platform().saveBytes(`${safeName(script.title)} sides${name ? ` ${safeName(name)}` : ''}.pdf`, 'application/pdf', pdf.bytes);
    if (r === 'saved') toast(`Sides saved: ${pdf.pages} ${pdf.pages === 1 ? 'page' : 'pages'}.`);
    if (r !== 'cancelled') platform().buzz('confirm');
  } catch (e) { console.error(e); toast('The sides could not be made.'); }
}

// ---------- the stripboard ----------
/** The board as it stands: the stored order, without scenes that are gone and with new ones at the end. */
export function currentStrips(): Strip[] { return boardOf(app.getState().script?.schedule, currentFacts()); }
function setStrips(strips: Strip[]): void {
  const s = app.getState().script;
  if (!s) return;
  const days: Record<string, ShootDay> = {};
  for (const x of strips) if (x.day && s.schedule?.days[x.id]) days[x.id] = s.schedule.days[x.id];
  updateScript({ schedule: { strips, days, rev: (s.schedule?.rev ?? 0) + 1, updatedAt: now() } });
}
const change = (f: (strips: Strip[]) => Strip[], buzz: 'tick' | 'click' = 'tick'): void => {
  const was = currentStrips(), next = f(was);
  if (next !== was) { setStrips(next); platform().buzz(buzz); }
};
export const moveStripTo = (id: string, beforeId: string | null): void => change((s) => moveStrip(s, id, beforeId), 'click');
export const nudgeStripBy = (id: string, dir: -1 | 1): void => change((s) => nudgeStrip(s, id, dir));
export const endDayAfter = (afterId: string | null): void => change((s) => addDay(s, afterId, uid()), 'click');
export const removeDay = (dayId: string): void => change((s) => dropDay(s, dayId));
export function sortStrips(by: SortBy): void {
  change((s) => sortLoose(s, currentFacts(), by), 'click');
  toast(by === 'place' ? 'Sorted by place.' : by === 'light' ? 'Sorted by day and night.' : 'Back in script order.');
}
export function clearSchedule(): void {
  if (app.getState().script?.schedule) updateScript({ schedule: undefined });
  toast('The board is back in script order, with no shooting days.');
}
export function setDay(dayId: string, c: Partial<ShootDay>): void {
  const s = app.getState().script;
  if (!s) return;
  const strips = currentStrips();
  if (!strips.some((x) => x.day && x.id === dayId)) return;
  const old = s.schedule?.days[dayId] ?? { date: '', call: '', note: '' };
  updateScript({ schedule: { strips, days: { ...(s.schedule?.days ?? {}), [dayId]: { ...old, ...c } }, rev: (s.schedule?.rev ?? 0) + 1, updatedAt: now() } });
}
const scheduled = () => { const { script } = cur(); const facts = currentFacts(); return { script, info: script.schedule?.days ?? {}, ...dayGroups(boardOf(script.schedule, facts), facts) }; };

export async function saveDood(kind: 'text' | 'pdf'): Promise<void> {
  const { script, days, info } = scheduled();
  const text = doodText(script.title, days, info);
  if (kind === 'text') await saveText(`${safeName(script.title)} day out of days.txt`, text, 'Day-out-of-days saved.');
  else await saveLines(`${script.title}: day out of days`, `${safeName(script.title)} day out of days.pdf`, text.split('\n').slice(2), 'Day-out-of-days saved as a PDF.');
}
/** The call sheet of one day, or of every day when no day is named. */
export async function saveCallSheet(kind: 'text' | 'pdf', dayId?: string): Promise<void> {
  const { script, days, info } = scheduled();
  const list = dayId ? days.filter((d) => d.id === dayId) : days;
  if (!list.length) { toast('There is no shooting day yet. End a day on the stripboard first.'); return; }
  const name = `${safeName(script.title)} call sheet${dayId ? ` day ${list[0].n}` : 's'}`;
  if (kind === 'text') { await saveText(`${name}.txt`, dayId ? callSheet(script.title, list[0], days.length, info[list[0].id], script).join('\n') + '\n' : callSheetsText(script.title, days, info, script), 'Call sheet saved.'); return; }
  try {
    const { linesPdf } = await import('../formats/planpdf');
    const { PDFDocument } = await import('pdf-lib');
    const fonts = await loadPdfFonts();
    // Each day starts on a page of its own.
    const out = await PDFDocument.create();
    for (const d of list) {
      const one = await PDFDocument.load(await linesPdf(`${script.title}: call sheet, day ${d.n}`, callSheet(script.title, d, days.length, info[d.id], script).slice(2), fonts, script.paper));
      for (const pg of await out.copyPages(one, one.getPageIndices())) out.addPage(pg);
    }
    out.setTitle(`${script.title}: call sheet`); out.setCreator('Scriptwright'); out.setProducer('Scriptwright');
    if ((await platform().saveBytes(`${name}.pdf`, 'application/pdf', await out.save({ useObjectStreams: false }))) === 'saved') toast('Call sheet saved as a PDF.');
  } catch (e) { console.error(e); toast('The PDF could not be made.'); }
}

// ---------- location cards ----------
const blankPlace = (): PlaceCard => ({ address: '', contact: '', access: '', hours: '', notes: '', rev: 0, updatedAt: '' });
export function setPlace(name: string, c: Partial<PlaceCard>): void {
  const s = app.getState().script;
  const key = name.trim().toUpperCase();
  if (!s || !key) return;
  const old = s.places?.[key] ?? blankPlace();
  updateScript({ places: { ...(s.places ?? {}), [key]: { ...old, ...c, rev: old.rev + 1, updatedAt: now() } } });
}
export function dropPlace(name: string): void {
  const s = app.getState().script;
  if (!s?.places?.[name]) return;
  const places = { ...s.places };
  delete places[name];
  updateScript({ places: Object.keys(places).length ? places : undefined });
}
/** Moves a card whose place is in no heading any more onto a place that is. */
export function movePlaceCard(from: string, to: string): boolean {
  const s = app.getState().script;
  if (!s?.places) return false;
  const next = moveCard(s.places, from, to, now());
  if (!next) { toast(`${to.toUpperCase()} already has a card with something on it. Delete one of the two first.`); return false; }
  if (next === s.places) return false;
  updateScript({ places: next });
  toast(`The card is now ${to.trim().toUpperCase()}’s.`);
  return true;
}
/** Gives a place a new name in every heading set there, and moves its card with it. */
export function renamePlaceEverywhere(from: string, to: string): boolean {
  const s = app.getState().script;
  const a = from.trim().toUpperCase(), b = to.trim().toUpperCase();
  if (!s || !a || !b || a === b) return false;
  if (s.places?.[a] && cardFilled(s.places[b])) { toast(`${b} already has a card with something on it. Delete one of the two first.`); return false; }
  const r = renamePlace(editor.getBlocks(), a, b);
  if (s.places?.[a]) { const next = moveCard(s.places, a, b, now()); if (next) updateScript({ places: next }); }
  if (r.count) apply(r.blocks);
  toast(r.count ? `${a} is now ${b} in ${r.count} ${r.count === 1 ? 'heading' : 'headings'}. Undo puts the headings back.` : `No heading is set in ${a}.`);
  return r.count > 0;
}
export async function savePlaces(kind: 'text' | 'pdf', only?: string): Promise<void> {
  const { script } = cur();
  const text = placeReport(script.title, placeRows(currentFacts(), script.places).rows, only);
  const name = `${safeName(script.title)} ${only ? safeName(only.toLowerCase()) : 'locations'}`;
  if (kind === 'text') await saveText(`${name}.txt`, text, 'Location report saved.');
  else await saveLines(`${script.title}: ${only ?? 'locations'}`, `${name}.pdf`, text.split('\n').slice(2), 'Location report saved as a PDF.');
}

// ---------- header, footer and CONTINUED ----------
export function setPrint(c: Partial<PrintSet>): void {
  const s = app.getState().script;
  if (!s) return;
  const next: PrintSet = { ...(s.print ?? {}), ...c };
  if (!next.contd) delete next.contd;
  if (!next.header?.trim()) delete next.header;
  if (!next.footer?.trim()) delete next.footer;
  updateScript({ print: Object.keys(next).length ? next : undefined });
}

// ---------- the pitch page ----------
export function setPitch(c: Partial<Pitch>): void {
  const s = app.getState().script;
  if (!s) return;
  const old = s.pitch ?? emptyPitch();
  updateScript({ pitch: { ...old, ...c, rev: old.rev + 1, updatedAt: now() } });
}
export async function savePitch(kind: 'text' | 'pdf', treatment: boolean): Promise<void> {
  const { script } = cur();
  const page = pitchPage(script, treatment);
  if (!page.parts.length) { toast('Write the logline or the synopsis first.'); return; }
  if (kind === 'text') { await saveText(`${safeName(script.title)} pitch.txt`, pitchText(page), 'Pitch saved.'); return; }
  try {
    const { pitchPdf } = await import('../formats/planpdf');
    const pdf = await pitchPdf(page, await loadPdfFonts(), script.paper);
    if ((await platform().saveBytes(`${safeName(script.title)} pitch.pdf`, 'application/pdf', pdf.bytes)) === 'saved') {
      toast(pdf.pages === 1 ? 'Pitch saved: one page.' : `Pitch saved: ${pdf.pages} pages. ${treatment ? 'The treatment runs on after the first.' : 'It is too long for one page, even in small type; a shorter synopsis would fit.'}`);
    }
  } catch (e) { console.error(e); toast('The PDF could not be made.'); }
}

// ---------- research on a scene ----------
export function addSceneLink(sceneId: string, url: string, title: string): boolean {
  const had = app.getState().script?.scenes[sceneId]?.links;
  const u = tidyUrl(url);
  if (!u) { toast('That does not look like a web address.'); return false; }
  if (had?.some((l) => l.url === u)) { toast('That link is already here.'); return false; }
  setSceneMeta(sceneId, { links: addLink(had, u, title, uid()) });
  return true;
}
export function dropSceneLink(sceneId: string, linkId: string): void {
  const links = (app.getState().script?.scenes[sceneId]?.links ?? []).filter((l) => l.id !== linkId);
  setSceneMeta(sceneId, { links: links.length ? links : undefined });
}
export const openLink = (url: string): void => platform().openLink(url);

/** Reads a picked picture, scales it down and turns it into a JPEG. */
async function scaled(file: Blob): Promise<{ data: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g || !w || !h) throw new Error('picture');
    // Paper white under a see-through picture, since a JPEG has no see-through.
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', 0.82), w, h };
  } finally { URL.revokeObjectURL(url); }
}
/** Keeps a picture with a scene: scaled down, stored on this device. */
export async function addScenePicture(sceneId: string, file: File): Promise<void> {
  const s = app.getState().script;
  if (!s) return;
  const had = s.scenes[sceneId]?.pics ?? [];
  if (had.length >= PICS_PER_SCENE) { toast(`A scene keeps ${PICS_PER_SCENE} pictures at most.`); return; }
  try {
    const pic: Picture = { id: uid(), scriptId: s.id, sceneId, ...(await scaled(file)), at: now() };
    await putPicture(pic);
    // While it was read, a sync may have begun, or another script been opened.
    await whenFree();
    const open = app.getState().script, now_ = open?.scenes[sceneId]?.pics ?? [];
    if (open?.id !== s.id || !editor.getBlocks().some((b) => b.id === sceneId) || now_.length >= PICS_PER_SCENE) { await deletePicture(pic.id); return; }
    setSceneMeta(sceneId, { pics: [...now_, { id: pic.id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) }] });
    platform().buzz('confirm');
  } catch { toast('That picture could not be read.'); }
}
export async function dropScenePicture(sceneId: string, picId: string): Promise<void> {
  const pics = (app.getState().script?.scenes[sceneId]?.pics ?? []).filter((p) => p.id !== picId);
  setSceneMeta(sceneId, { pics: pics.length ? pics : undefined });
  await deletePicture(picId).catch(() => {});
}
export const loadPictures = (ids: readonly string[]): Promise<Map<string, Picture>> => getPictures(ids);
