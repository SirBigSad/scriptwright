// The actions for automatic backups, the bin, the lock, Word files, the writing sprint, text
// shortcuts, the update notice and the tester's checklist. Builds on actions.ts (never the other
// way round). The pure parts are in src/features/ (autobackup, bin, lock, sprint, shortcuts,
// update, tryout) and src/formats/docx.ts.
import { asGame } from '../model/game';
import { autoDue, autoFiles, backupPassword, libraryMark, writeAuto } from '../features/autobackup';
import { expired } from '../features/bin';
import type { Binned } from '../features/bin';
import { checkPin, lockFound, makePin, shouldLock, validPin, waitAfter } from '../features/lock';
import { setShortcut, tidyShortcuts } from '../features/shortcuts';
import type { Shortcut } from '../features/shortcuts';
import { addSprint, sprintSaid, tidyMinutes, tidySprints } from '../features/sprint';
import { REMIND_REFUSED, minutesOf, timeSaid, tidyMinutes as tidyTime } from '../features/today';
import type { SprintRun } from '../features/sprint';
import { STANDING, setResult, stepsFor, tidyResults, tryText } from '../features/tryout';
import type { TryResults, Verdict } from '../features/tryout';
import { RELEASES_API, checkDue, newer, stillNewer } from '../features/update';
import { emptyTitlePage, newScript, now, uid } from '../model/ast';
import type { Script } from '../model/ast';
import { platform } from '../platform';
import type { KeptFile } from '../platform';
import { getSetting, listBin, listPictures, listScripts, purgeBin, putSetting, readLibrary, restoreBin } from '../store/db';
import { isLocked, makeBackup } from '../sync/backup';
import { closeSheet, editor, hooks, openScript, safeName, saveNow, setSettings, toast } from './actions';
import { NEWS } from './news';
import { app } from './state';
import { openBackup } from './syncing';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- the bin ----------
hooks.binChanged = async () => { app.setState({ binCount: (await listBin()).length }); };
export const loadBin = (): Promise<Binned[]> => listBin();

/** Puts a deleted script back among the scripts and opens it. */
export async function putBackFromBin(id: string): Promise<void> {
  await saveNow();
  const r = await restoreBin(id, now(), uid()).catch((e) => { console.error(e); return null; });
  if (!r) { toast('That script could not be put back.'); return; }
  app.setState({ list: await listScripts() });
  await hooks.binChanged();
  await openScript(r.script.id);
  toast(r.how === 'back' ? `“${r.script.title}” is back in your scripts.` : `A script with that name is here again already, so the bin’s copy was added as “${r.script.title}”.`);
  platform().buzz('confirm');
}
export async function deleteForGood(id: string): Promise<void> {
  await purgeBin(id);
  await hooks.binChanged();
  toast('Deleted for good.');
}
export async function emptyBin(): Promise<void> {
  for (const b of await listBin()) await purgeBin(b.id);
  await hooks.binChanged();
  toast('The bin is empty.');
}

// ---------- automatic backups ----------
const AUTO_PASS = 'auto-backup-password';
// Whether a password was set, kept apart from the password itself (a plain yes or no among this
// device's settings): if the secure storage cannot give the password back, the app knows one is
// missing and writes no backup, instead of quietly writing one anybody could read.
const AUTO_LOCK_ON = 'autoLockOn';
const NO_PASSWORD = 'No backup was written. These backups are set to be locked with a password, and this device could not read the password just now. Try again later. If it stays like this, type the password again below, or choose No password.';
let autoRunning = false;
/** The password for automatic backups: null when none is set. Throws when one is set and could not be read. */
async function autoPassword(): Promise<string | null> {
  const noted = (await getSetting<unknown>(AUTO_LOCK_ON, false)) === true;
  let stored: string | null = null;
  try { stored = await platform().secretRead(AUTO_PASS); } catch { /* the same as nothing given back */ }
  const p = backupPassword({ noted, stored });
  if (!p.write) throw new Error(NO_PASSWORD);
  // A password set by an older build has no note beside it yet.
  if (p.password && !noted) await putSetting(AUTO_LOCK_ON, true);
  return p.password ?? null;
}

/** Whether this device gives the app a folder to write backups into by itself. */
export const canAutoBackup = (): boolean => !!platform().backups;

/**
 * Writes an automatic backup if one is due (or now, when asked by hand). Never throws: a backup
 * that could not be written is said once, and tried again the next time.
 */
export async function runAutoBackup(byHand = false): Promise<'made' | 'not-due' | 'failed' | 'none'> {
  const folder = platform().backups;
  if (!folder) return 'none';
  if (autoRunning) return 'not-due';
  const s = app.getState().settings;
  if (!byHand && !s.autoBackup) return 'not-due';
  autoRunning = true;
  try {
    await saveNow();
    const lib = await readLibrary();
    const mark = libraryMark(lib);
    if (!byHand && !autoDue({ on: s.autoBackup, lastAt: s.autoBackupAt, lastMark: s.autoBackupMark, mark }, Date.now())) return 'not-due';
    let password: string | undefined;
    try { password = (await autoPassword()) ?? undefined; }
    catch {
      // Not written down as a problem, and never written plain: said in the sheet until it works again.
      if (byHand || !app.getState().autoSaid) toast(NO_PASSWORD);
      app.setState({ autoSaid: NO_PASSWORD });
      setSettings({ autoBackupFailed: true });
      return 'failed';
    }
    const text = await makeBackup(lib, s.deviceName, now(), password, await listPictures());
    await writeAuto(folder, text, new Date());
    setSettings({ autoBackupAt: now(), autoBackupMark: mark, autoBackupFailed: false });
    app.setState({ autoSaid: null });
    if (byHand) { toast(password ? 'Backup made, locked with your password.' : 'Backup made.'); platform().buzz('confirm'); }
    return 'made';
  } catch (e) {
    console.error(e);
    // Said once, not at every try.
    if (byHand || !app.getState().settings.autoBackupFailed) toast('The automatic backup could not be written. Your scripts are safe here; it will try again.');
    setSettings({ autoBackupFailed: true });
    return 'failed';
  } finally { autoRunning = false; }
}
export function setAutoBackup(on: boolean): void {
  setSettings({ autoBackup: on });
  if (on) void runAutoBackup();
}
/** The password for automatic backups lives only in the device's secure storage. Null or empty takes it away. */
export async function setAutoPassword(password: string | null): Promise<boolean> {
  try {
    if (password) {
      await platform().setSecret(AUTO_PASS, password);
      // Read back: only a password that is really stored is noted as set.
      if ((await platform().secretRead(AUTO_PASS)) !== password) throw new Error('not stored');
      await putSetting(AUTO_LOCK_ON, true);
    } else {
      // The note goes first: if the app stops in between, a password with no note is noted again at the next start.
      await putSetting(AUTO_LOCK_ON, false);
      await platform().setSecret(AUTO_PASS, null);
    }
  } catch { toast(password ? 'This device could not store the password safely, so it was not kept.' : 'The password could not be taken away.'); return false; }
  app.setState({ autoLocked: !!password, autoSaid: null });
  if (app.getState().settings.autoBackupFailed) setSettings({ autoBackupFailed: false });
  toast(password ? 'From now on automatic backups are locked with that password.' : 'Automatic backups are no longer locked. The ones already made keep their password.');
  return true;
}
export async function listAuto(): Promise<{ files: KeptFile[]; where: string }> {
  const folder = platform().backups;
  if (!folder) return { files: [], where: '' };
  try { return { files: autoFiles(await folder.list()), where: await folder.where() }; }
  catch (e) { console.error(e); return { files: [], where: '' }; }
}
/** Opens one automatic backup: what is in it is added to what is here, like any backup file. */
export async function openAuto(name: string): Promise<void> {
  const folder = platform().backups;
  if (!folder) return;
  let text: string;
  try { text = await folder.read(name); } catch (e) { console.error(e); toast('That backup could not be read.'); return; }
  if (isLocked(text)) {
    // The stored password is tried first; if the file was locked with another one, the app asks.
    const stored = await platform().secret(AUTO_PASS).catch(() => null);
    if (stored && (await openBackup(text, stored)) === 'done') return;
  }
  await openBackup(text);
}
export async function dropAuto(name: string): Promise<void> {
  try { await platform().backups?.remove(name); } catch (e) { console.error(e); toast('That file could not be removed.'); }
}

// ---------- the lock ----------
const PIN = 'lock-pin';
// Wrong tries are remembered across a restart, so closing the app does not give fresh guesses.
const TRIES = 'lockTries';
// Whether a PIN was set, kept apart from the PIN's hash (a plain yes or no among this device's
// settings). With it the app can tell "no PIN" from "the PIN could not be read": the second keeps the lock shut.
const LOCK_ON = 'lockOn';
let wrong = 0, hiddenAt: number | null = null, hiddenSteady = 0, hadFocus: 'page' | HTMLElement | null = null, watching = false;

/**
 * The cover: the moment the app goes out of sight with a PIN set, everything is hidden behind a
 * plain sheet and put out of reach, so the picture the device keeps of the app (the list of recent
 * apps) shows no writing. Done straight on the page, not through a redraw, so it is there at once.
 */
function cover(on: boolean): void {
  const root = document.documentElement;
  if (on === root.classList.contains('covered')) return;
  const el = document.querySelector<HTMLElement>('.app');
  if (on) {
    hadFocus = editor.hasFocus() ? 'page' : document.activeElement instanceof HTMLElement && el?.contains(document.activeElement) ? document.activeElement : null;
    root.classList.add('covered');
    if (el) el.inert = true;
    return;
  }
  root.classList.remove('covered');
  if (el) el.inert = app.getState().locked;
  // The caret goes back where it was, so writing goes on after a short look away.
  if (!app.getState().locked) { if (hadFocus === 'page') editor.focus(); else if (hadFocus?.isConnected) hadFocus.focus({ preventScroll: true }); }
  hadFocus = null;
}
/** Opens the lock: the screen goes, and the cover with it. */
function unlocked(): void {
  tries(0, 0);
  app.setState({ locked: false });
  cover(false);
}
/** Going out of sight and coming back. Set up before anything else listens, so the cover is first. */
function watchAway(): void {
  if (watching) return;
  watching = true;
  document.addEventListener('visibilitychange', () => {
    const s = app.getState();
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now(); hiddenSteady = performance.now();
      if (s.hasPin) cover(true);
      return;
    }
    // Back after five minutes or more (or with the clock set back): the lock asks again.
    if (s.hasPin && !s.locked && shouldLock(hiddenAt, Date.now(), hiddenAt === null ? 0 : performance.now() - hiddenSteady)) lockNow();
    hiddenAt = null;
    // Under five minutes the cover lifts; behind the lock screen it stays until the PIN is typed.
    if (!app.getState().locked) cover(false);
  });
}
/**
 * Reads whether a PIN is set. A PIN that was set but cannot be read back (the secure storage
 * failed, or its entry is gone) leaves the lock shut and says so: it never opens the app.
 */
async function readLock(): Promise<boolean> {
  const noted = (await getSetting<unknown>(LOCK_ON, false)) === true;
  let stored: string | null = null, failed = false;
  try { stored = await platform().secretRead(PIN); } catch { failed = true; }
  const found = lockFound({ noted, stored, failed, windows: platform().kind === 'windows' });
  // On Windows, taking the entry out of the Credential Manager is the way back the app itself
  // describes for a forgotten PIN: an entry Windows says is not there takes the lock off.
  if (found === 'taken-out') await putSetting(LOCK_ON, false);
  // A PIN from an older build has no note beside it yet.
  if (found === 'pin' && !noted) void putSetting(LOCK_ON, true).catch(() => {});
  const broken = found === 'unreadable';
  const has = found === 'pin' || broken;
  if (has) {
    const t = await getSetting<{ wrong?: unknown; until?: unknown }>(TRIES, {});
    wrong = Math.max(0, Math.min(1000, Math.round(Number(t.wrong)) || 0));
    // A wait can never be longer than the longest one the app gives (a clock set forward must not lock the writer out).
    const until = Number(t.until) || 0;
    app.setState({ lockWait: until > Date.now() ? Math.min(until, Date.now() + 300000) : 0 });
  }
  app.setState({ hasPin: has, lockBroken: broken, canFinger: has && !!platform().fingerprint && (await platform().fingerprint!.available().catch(() => false)) });
  // On the phone: no screenshots and a blank card among the recent apps while a PIN is set.
  platform().phone?.secure(has);
  return has;
}
/** The lock screen's "Try again" when the PIN could not be read: asks the device once more. */
export async function retryLock(): Promise<void> {
  const has = await readLock().catch(() => true);
  if (!has) unlocked();
}
function tries(n: number, until: number): void {
  wrong = n;
  app.setState({ lockWait: until });
  void putSetting(TRIES, { wrong: n, until }).catch(() => {});
}

/** Asked once while starting, before anything is shown. */
hooks.lockAtStart = async () => {
  watchAway();
  return readLock();
};
/** Sets (or changes) the PIN. Only a salted slow hash is stored, in the device's secure storage. */
export async function setPin(pin: string): Promise<boolean> {
  if (!validPin(pin)) { toast('A PIN is four to eight digits.'); return false; }
  try {
    await platform().setSecret(PIN, await makePin(pin));
    // Read back: only if it is really stored may the app ever ask for it.
    if (!(await checkPin(pin, await platform().secretRead(PIN)))) throw new Error('The PIN was not stored');
    await putSetting(LOCK_ON, true);
  } catch (e) {
    console.error(e instanceof Error ? e : new Error('The PIN was not stored'));
    try { await putSetting(LOCK_ON, false); await platform().setSecret(PIN, null); } catch { /* nothing was stored */ }
    toast('This device could not store the PIN safely, so the lock is off.');
    app.setState({ hasPin: false, lockBroken: false });
    platform().phone?.secure(false);
    return false;
  }
  tries(0, 0);
  platform().phone?.secure(true);
  app.setState({ hasPin: true, lockBroken: false, canFinger: !!platform().fingerprint && (await platform().fingerprint!.available().catch(() => false)) });
  toast('The lock is on. The app asks for the PIN when it opens, and after five minutes away.');
  return true;
}
/** Forgets the PIN and everything that goes with it. The caller has checked the PIN or the finger. */
async function takeLockOff(): Promise<boolean> {
  try {
    // The note goes first: if the app stops in between, a PIN with no note is noted again at the next start.
    await putSetting(LOCK_ON, false);
    await platform().setSecret(PIN, null);
  } catch { toast('The lock could not be taken off.'); return false; }
  setSettings({ fingerprint: false });
  app.setState({ hasPin: false, lockBroken: false, canFinger: false });
  unlocked();
  platform().phone?.secure(false);
  return true;
}
/** Takes the lock off. The PIN is asked once more first. */
export async function removePin(pin: string): Promise<boolean> {
  if (!(await checkPin(pin, await platform().secret(PIN).catch(() => null)))) { toast('That is not the PIN.'); platform().buzz('reject'); return false; }
  if (!(await takeLockOff())) return false;
  toast('The lock is off.');
  return true;
}
/** Changes the PIN: the one in use is asked first. */
export async function changePin(old: string, pin: string): Promise<boolean> {
  if (!(await checkPin(old, await platform().secret(PIN).catch(() => null)))) { toast('That is not the PIN in use now.'); platform().buzz('reject'); return false; }
  return setPin(pin);
}
/** The way back for a forgotten PIN, where the fingerprint was switched on: the finger takes the lock off. */
export async function removePinByFinger(): Promise<boolean> {
  const f = platform().fingerprint;
  if (!f || !app.getState().settings.fingerprint) return false;
  if (!(await f.ask('Take the lock off Scriptwright').catch(() => false))) { toast('The fingerprint was not read, so the lock stays.'); return false; }
  if (!(await takeLockOff())) return false;
  toast('The lock is off. Set a new PIN in Settings if you want one.');
  return true;
}
/** One try at the lock screen. 'wait' when too many wrong tries came before; lockWait says until when. */
export async function tryUnlock(pin: string): Promise<'ok' | 'wrong' | 'wait'> {
  if (Date.now() < app.getState().lockWait) return 'wait';
  let stored: string | null = null;
  try { stored = await platform().secretRead(PIN); } catch { /* said below */ }
  // Nothing to check the PIN against: that is not a wrong try, and it does not open the app.
  if (!stored) { app.setState({ lockBroken: true }); return 'wait'; }
  if (await checkPin(pin, stored)) {
    unlocked();
    return 'ok';
  }
  const wait = waitAfter(wrong + 1);
  tries(wrong + 1, wait ? Date.now() + wait : 0);
  platform().buzz('reject');
  return 'wrong';
}
/** The device's own fingerprint check in place of typing the PIN. */
export async function tryFingerprint(): Promise<boolean> {
  const st = app.getState();
  const f = platform().fingerprint;
  if (!f || !st.settings.fingerprint || !st.locked) return false;
  if (!(await f.ask('Open Scriptwright').catch(() => false))) return false;
  unlocked();
  return true;
}
export async function setFingerprint(on: boolean): Promise<void> {
  const f = platform().fingerprint;
  if (on && !(f && (await f.available().catch(() => false)))) { toast('No fingerprint is set up on this device.'); return; }
  // Turning it on asks for the finger once, so it is known to work before the app relies on it.
  if (on && !(await f!.ask('Use your fingerprint to open Scriptwright').catch(() => false))) { toast('The fingerprint was not read, so this stays off.'); return; }
  setSettings({ fingerprint: on });
}
/** Locks now (the row in Settings). */
export function lockNow(): void {
  if (!app.getState().hasPin) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  closeSheet();
  app.setState({ locked: true, drawer: false });
}

// ---------- Word files ----------
hooks.docxFile = async (file) => {
  // The zip reader is fetched only now (it is inside the app, not on the internet).
  const { readDocx, titleFromDocx } = await import('../formats/docx');
  const read = readDocx(file.bytes!);
  if (!read.blocks.length) throw new Error('No writing could be found in that Word file.');
  const { title, titlePage } = titleFromDocx(read, file.name.replace(/\.[^.]+$/, '').trim() || 'Imported script');
  const s: Script = newScript(title, read.blocks);
  s.titlePage = read.own ? titlePage : emptyTitlePage(title);
  // A comic script's pages and panels are counted, not typed, so it opens as the comic it was.
  if (read.comic) s.format = 'comic';
  // A game script's links are read back out of the words.
  if (read.game) return asGame(s);
  return s;
};
export async function exportDocx(): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  try {
    const { writeDocx } = await import('../formats/docx');
    // Counted headings (PAGE ONE) are written into the words by the file maker itself, from the format.
    const bytes = writeDocx({ ...s, blocks: editor.getBlocks() });
    const r = await platform().saveBytes(`${safeName(s.title)}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes);
    if (r === 'saved') toast('Word file saved.');
    if (r !== 'cancelled') closeSheet();
  } catch (e) { console.error(e); toast('The Word file could not be made.'); }
}

// ---------- the writing sprint ----------
const SPRINTS = 'sprints';
let sprintTimer = 0;

export function startSprint(minutes: number): void {
  const m = tidyMinutes(minutes);
  window.clearTimeout(sprintTimer);
  setSettings({ sprintMinutes: m });
  app.setState({ sprint: { startedAt: Date.now(), minutes: m, words: 0 } });
  sprintTimer = window.setTimeout(() => void endSprint(false), m * 60000);
  closeSheet();
  toast(`${plural(m, 'minute')} on the clock. Write.`);
  platform().buzz('click');
}
/** Ends the sprint: when the time is up, or by hand before that. */
export async function endSprint(early: boolean): Promise<void> {
  const sp = app.getState().sprint;
  if (!sp) return;
  window.clearTimeout(sprintTimer);
  // The words are counted when the script is saved: save what has been typed, then read the count.
  await saveNow();
  const words = app.getState().sprint?.words ?? sp.words;
  const run: SprintRun = { at: now(), minutes: sp.minutes, words, ...(early ? { early: true, ran: Math.round((Date.now() - sp.startedAt) / 1000) } : {}) };
  const sprints = addSprint(app.getState().sprints, run);
  app.setState({ sprint: null, sprints });
  void putSetting(SPRINTS, sprints);
  toast(sprintSaid(run));
  platform().buzz('confirm');
}
hooks.words = (delta) => {
  const sp = app.getState().sprint;
  if (sp) app.setState({ sprint: { ...sp, words: sp.words + delta } });
};
export function clearSprints(): void {
  app.setState({ sprints: [] });
  void putSetting(SPRINTS, []);
}

// ---------- text shortcuts ----------
const SHORTCUTS = 'shortcuts';
function applyShortcuts(list: Shortcut[]): void {
  app.setState({ shortcuts: list });
  editor.shortcuts = app.getState().settings.shortcutsOn ? list : [];
}
export function saveShortcut(from: string, to: string): boolean {
  const had = app.getState().shortcuts;
  const next = setShortcut(had, from, to);
  if (JSON.stringify(next) === JSON.stringify(had)) { toast('Write the letters (no spaces) and the phrase they stand for.'); return false; }
  applyShortcuts(next);
  void putSetting(SHORTCUTS, next);
  return true;
}
export function dropShortcut(from: string): void {
  const next = app.getState().shortcuts.filter((s) => s.from !== from);
  applyShortcuts(next);
  void putSetting(SHORTCUTS, next);
}
export function setShortcutsOn(on: boolean): void {
  setSettings({ shortcutsOn: on });
  applyShortcuts(app.getState().shortcuts);
}

// ---------- the phone's daily reminder ----------
export const canRemind = () => !!platform().phone;
/**
 * Switches the daily reminder on or off. Turning it on asks Android for leave to show
 * notifications where that has to be asked; when the answer is no, the switch goes back off and
 * Settings says why.
 */
export async function setReminder(on: boolean): Promise<void> {
  const phone = platform().phone;
  if (!phone) return;
  const at = tidyTime(app.getState().settings.remindAt);
  try {
    if (on && !(await phone.notifyAllowed()) && !(await phone.askNotify())) {
      await phone.remind(false, at);
      setSettings({ remind: false });
      app.setState({ remindWhy: REMIND_REFUSED });
      platform().buzz('reject');
      return;
    }
    await phone.remind(on, at);
    setSettings({ remind: on });
    app.setState({ remindWhy: null });
    if (on) toast(`Reminder on: about ${timeSaid(at)}, only on a day with no writing yet.`);
  } catch (e) {
    console.error(e);
    setSettings({ remind: false });
    app.setState({ remindWhy: 'The reminder could not be set on this phone, so it is off.' });
  }
}
/** A new time for the reminder, from a time field ("07:30"). */
export async function setReminderTime(text: string): Promise<void> {
  const at = minutesOf(text);
  if (at === null) return;
  setSettings({ remindAt: at });
  const phone = platform().phone;
  if (phone && app.getState().settings.remind) await phone.remind(true, at).catch((e) => console.error(e));
}
/** At start: the phone is told the reminder again (so the two never disagree), or the switch goes off when notifications were taken away since. */
async function bootReminder(): Promise<void> {
  const phone = platform().phone;
  const s = app.getState().settings;
  if (!s.remind) return;
  if (!phone) { setSettings({ remind: false }); return; }
  try {
    const at = tidyTime(s.remindAt);
    if (await phone.notifyAllowed()) { await phone.remind(true, at); return; }
    await phone.remind(false, at);
    setSettings({ remind: false });
    app.setState({ remindWhy: REMIND_REFUSED });
    toast('The daily reminder is off: notifications for Scriptwright were turned off on this phone. Settings says how to turn it back on.');
  } catch (e) { console.error(e); }
}

// ---------- the update notice ----------
let asking = false;
/**
 * Asks GitHub's public releases address whether a newer build is out. Only when the writer turned
 * this on, and at most once a day. The request carries nothing about the writer or the scripts.
 */
export async function checkUpdate(byHand = false): Promise<void> {
  const s = app.getState().settings;
  if (!s.updates || asking) return;
  if (!byHand && !checkDue(s.updateAsked, Date.now())) return;
  if (navigator.onLine === false) { if (byHand) toast('No connection. It will look again when there is one.'); return; }
  asking = true;
  try {
    const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', cache: 'no-store' });
    if (!r.ok) throw new Error(`The releases page answered ${r.status}`);
    const found = newer(await r.json(), __BUILD__);
    setSettings({ updateAsked: now(), updateFound: found });
    if (byHand) toast(found ? `Build ${found.build} is out. The menu has a row that opens its page.` : 'This is the newest build.');
  } catch (e) {
    // Not a problem to write down: the app is simply offline, or GitHub is busy. It asks again tomorrow.
    void e;
    setSettings({ updateAsked: now() });
    if (byHand) toast('GitHub could not be reached just now.');
  } finally { asking = false; }
}
export function setUpdates(on: boolean): void {
  setSettings(on ? { updates: true } : { updates: false, updateFound: null, updateAsked: null });
  if (on) void checkUpdate(true);
}
/** The newer build that was found, if it is still newer than the one running. */
export const updateFound = () => { const s = app.getState().settings; return s.updates ? stillNewer(s.updateFound, __BUILD__) : null; };
export function openRelease(): void {
  const f = updateFound();
  if (f) platform().openLink(f.url);
}

// ---------- the tester's checklist ----------
const TRY = 'tryResults';
export const trySteps = () => ({ fresh: stepsFor(platform().kind, NEWS.try), standing: stepsFor(platform().kind, STANDING) });
export function markStep(stepId: string, v: Verdict | null, note = ''): void {
  const results: TryResults = setResult(app.getState().tryResults, __BUILD__, stepId, v, note, now());
  app.setState({ tryResults: results });
  void putSetting(TRY, results);
}
/** The results as a plain text file: the build, the device, the steps and the tester's own notes. Nothing from a script. */
export async function shareTry(): Promise<void> {
  const st = app.getState();
  const { fresh, standing } = trySteps();
  const text = tryText({ build: __BUILD__, device: `${platform().kind} (${st.settings.deviceName})`, agent: navigator.userAgent, fresh, standing, results: st.tryResults[__BUILD__], at: new Date().toISOString() });
  try {
    const r = await platform().saveFile(`Scriptwright build ${__BUILD__} tester results.txt`, 'text/plain', text);
    if (r === 'saved') toast('Saved as a text file.');
  } catch (e) { console.error(e); toast('The results could not be saved.'); }
}

// ---------- starting up ----------
hooks.bootKit = async () => {
  const st = app.getState();
  const shortcuts = tidyShortcuts(await getSetting<unknown>(SHORTCUTS, []));
  app.setState({
    sprints: tidySprints(await getSetting<unknown>(SPRINTS, [])), tryResults: tidyResults(await getSetting<unknown>(TRY, {})),
    autoLocked: !!platform().backups && ((await getSetting<unknown>(AUTO_LOCK_ON, false)) === true || !!(await platform().secret(AUTO_PASS).catch(() => null))),
  });
  applyShortcuts(shortcuts);
  // The bin: what has waited its 30 days goes now.
  try {
    for (const id of expired(await listBin(), Date.now())) await purgeBin(id);
    await hooks.binChanged();
  } catch (e) { console.error(e); }
  // A device that cannot keep automatic backups (a browser) never has the switch on.
  if (st.settings.autoBackup && !platform().backups) setSettings({ autoBackup: false });
  void runAutoBackup();
  void checkUpdate();
  void bootReminder();
  document.addEventListener('visibilitychange', () => {
    const s = app.getState();
    // The lock's own part (the cover, asking again after five minutes) is in watchAway, set up at the very start.
    if (document.visibilityState === 'hidden') return;
    // A sprint whose time ran out while the app was out of sight ends now.
    if (s.sprint && Date.now() >= s.sprint.startedAt + s.sprint.minutes * 60000) void endSprint(false);
    void runAutoBackup();
    void checkUpdate();
  });
  // While the app stays open all day: look once an hour whether a backup is due.
  window.setInterval(() => { if (document.visibilityState === 'visible') void runAutoBackup(); }, 3600 * 1000);
};
