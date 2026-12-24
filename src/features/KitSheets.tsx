// The screens for Settings and what it leads to: the lock, automatic backups, the bin, the writing
// sprint, text shortcuts and Try this build; and the lock screen itself. The pure parts are in
// autobackup.ts, bin.ts, lock.ts, sprint.ts, shortcuts.ts, update.ts and tryout.ts; the actions are
// in src/ui/kit.ts.
import { useEffect, useRef, useState } from 'react';
import { openSheet } from '../ui/actions';
import {
  canAutoBackup, changePin, checkUpdate, clearSprints, deleteForGood, dropAuto, dropShortcut, emptyBin, endSprint, listAuto, loadBin, lockNow,
  canRemind, markStep, openAuto, openRelease, putBackFromBin, removePin, removePinByFinger, retryLock, runAutoBackup, saveShortcut, setAutoBackup, setAutoPassword,
  setFingerprint, setPin, setReminder, setReminderTime, setShortcutsOn, setUpdates, shareTry, startSprint, tryFingerprint, trySteps, tryUnlock, updateFound,
} from '../ui/kit';
import type { TryStep } from '../ui/news';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import { platform } from '../platform';
import type { KeptFile } from '../platform';
import { AUTO_KEEP, whenOf } from './autobackup';
import { BIN_DAYS, daysLeft } from './bin';
import type { Binned } from './bin';
import { validPin } from './lock';
import { SPRINT_MINUTES, clock, pace, secondsLeft, tidyMinutes } from './sprint';
import { wordCount } from './stats';
import { timeSaid, timeText } from './today';
import { tally } from './tryout';
import type { Verdict } from './tryout';

const day = (iso: string | number): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const size = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** What a forgotten PIN means on this device, said before the PIN is set and again on the lock screen. */
function forgotten(kind: 'android' | 'windows' | 'browser', finger: boolean): string {
  if (kind === 'windows') return 'If you forget the PIN: close Scriptwright, open Windows’ Credential Manager, choose Windows Credentials, and remove the Scriptwright entry with “lock-pin” in its name. The app then opens without asking. Your scripts are not touched.';
  if (kind === 'android') return `If you forget the PIN: ${finger ? 'with the fingerprint switched on, your finger opens the app and can take the lock off. Without it, ' : ''}the only way back is the phone’s Settings, Apps, Scriptwright, Storage, Clear storage. That removes the PIN and every script on this phone, so only what is in a backup file or your sync repo comes back. Make a backup first.`;
  return 'If you forget the PIN: clear this site’s data in the browser. That removes the PIN and every script kept in this browser, so save a backup first.';
}

/** What to do when a PIN was set but this device cannot give it back. The lock stays shut meanwhile. */
function cannotRead(kind: 'android' | 'windows' | 'browser'): string {
  const first = kind === 'android'
    ? 'Close Scriptwright fully (swipe it away in the list of recent apps), restart the phone, and open it again.'
    : kind === 'windows' ? 'Close Scriptwright, restart the PC, and open it again.' : 'Close this tab and open the page again.';
  return `A PIN was set on this device, but the device could not give it back just now, so the app stays locked and no PIN can be checked. ${first} Your scripts are still stored on this device, untouched.`;
}

/** The same way back as for a forgotten PIN, without the advice to back up first: behind the lock that cannot be done. */
function wayOut(kind: 'android' | 'windows' | 'browser', finger: boolean): string {
  return forgotten(kind, finger).replace(/^If you forget the PIN: /, '').replace(/ Make a backup first\.$/, '').replace(/, so save a backup first\.$/, '.');
}

// ---------- Settings ----------
function Settings() {
  const s = useApp((st) => st.settings);
  const hasPin = useApp((st) => st.hasPin);
  const bin = useApp((st) => st.binCount);
  const shortcuts = useApp((st) => st.shortcuts.length);
  const sprint = useApp((st) => st.sprint);
  const found = updateFound();
  const auto = canAutoBackup();
  const remindWhy = useApp((st) => st.remindWhy);
  return (
    <Sheet title="Settings">
      <div className="lbl">Keeping your writing</div>
      <button className="row" onClick={() => openSheet('lock')} data-act="set-lock">
        <span className="grow"><b>Lock</b><small>{hasPin ? 'On: a PIN when the app opens, and after five minutes away' : 'Off. A PIN to open the app'}</small></span>
      </button>
      {auto
        ? <button className="row" onClick={() => openSheet('autobackups')} data-act="set-autobackups">
          <span className="grow"><b>Automatic backups</b><small>{s.autoBackup ? `On${s.autoBackupAt ? ` · last one ${day(s.autoBackupAt)}` : ''}${s.autoBackupFailed ? ' · the last try failed' : ''}` : 'Off. A backup file a day, by itself'}</small></span>
        </button>
        : <p className="hint" data-testid="auto-none">Automatic backups are in the phone app and the Windows app only: a browser gives the app no folder it may write to by itself. Here, use Save a backup under Sync and backup.</p>}
      <button className="row" onClick={() => openSheet('bin')} data-act="set-bin">
        <span className="grow"><b>Bin</b><small data-testid="bin-count">{bin ? `${bin} deleted ${bin === 1 ? 'script' : 'scripts'}, kept ${BIN_DAYS} days` : `Empty. Deleted scripts wait here ${BIN_DAYS} days`}</small></span>
      </button>
      <div className="lbl">Writing</div>
      <button className="row" onClick={() => openSheet('sprint')} data-act="set-sprint">
        <span className="grow"><b>Writing sprint</b><small>{sprint ? 'One is running' : 'A timer, and the words you wrote at the end'}</small></span>
      </button>
      <button className="row" onClick={() => openSheet('shortcuts')} data-act="set-shortcuts">
        <span className="grow"><b>Text shortcuts</b><small>{!s.shortcutsOn ? 'Off' : shortcuts ? `${shortcuts} ${shortcuts === 1 ? 'shortcut' : 'shortcuts'}` : 'A few letters that become a phrase'}</small></span>
      </button>
      {canRemind()
        ? <>
          <Toggle label="Daily writing reminder" on={s.remind} set={(v) => void setReminder(v)}
            hint={s.remind ? `On: a notification at about ${timeSaid(s.remindAt)}, only on a day when the count of words written is still at nothing` : 'Off. A notification at a time you choose, only on a day when the count of words written is still at nothing'} />
          {remindWhy && <p className="hint warn" role="alert" data-testid="remind-why">{remindWhy}</p>}
          <label className="field"><span>Remind me at</span>
            <input type="time" value={timeText(s.remindAt)} onChange={(e) => void setReminderTime(e.target.value)} data-testid="remind-time" />
          </label>
          <p className="hint">Android may bring it a few minutes late to save the battery. Tapping it opens Scriptwright. The home-screen widget shows the same day’s words: hold an empty spot on the home screen, choose Widgets, then Scriptwright.</p>
        </>
        : <p className="hint" data-testid="remind-none">The daily reminder and the home-screen widget are in the phone app only.</p>}
      <button className="row" onClick={() => openSheet('look')} data-act="set-look">
        <span className="grow"><b>Look</b><small>Paper, text size, high contrast</small></span>
      </button>
      <div className="lbl">This build</div>
      <Toggle label="Tell me about new builds" on={s.updates} set={setUpdates}
        hint="Off unless you turn it on. Then, at most once a day, the app asks GitHub’s public page for the newest Scriptwright release (api.github.com, repos/SirBigSad/scriptwright/releases/latest). Nothing about you or your scripts is sent." />
      {s.updates && (
        <>
          {found
            ? <button className="row" onClick={openRelease} data-act="update-open"><span className="grow"><b>Build {found.build} is out</b><small>Opens its page in your browser. This is build {__BUILD__}.</small></span></button>
            : <p className="hint" data-testid="update-none">{s.updateAsked ? `Last looked ${day(s.updateAsked)}. No newer build than this one (${__BUILD__}).` : 'Not looked yet.'}</p>}
          <div className="btns"><button className="btn" onClick={() => void checkUpdate(true)} data-act="update-look">Look now</button></div>
        </>
      )}
      <button className="row" onClick={() => openSheet('tryout')} data-act="set-tryout">
        <span className="grow"><b>Try this build</b><small>A checklist of what to try on this device</small></span>
      </button>
      <button className="row" onClick={() => openSheet('credits')} data-act="set-credits">
        <span className="grow"><b>Credits and licences</b><small>What other people made, and the words it is shared under</small></span>
      </button>
    </Sheet>
  );
}

// ---------- automatic backups ----------
function AutoBackups() {
  const s = useApp((st) => st.settings);
  const locked = useApp((st) => st.autoLocked);
  const [files, setFiles] = useState<KeptFile[] | null>(null);
  const [where, setWhere] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const said = useApp((st) => st.autoSaid);
  const load = () => { void listAuto().then((r) => { setFiles(r.files); setWhere(r.where); }); };
  useEffect(load, [s.autoBackupAt]);
  if (!canAutoBackup()) return <Sheet title="Automatic backups"><p className="hint">This device gives the app no folder it may write to by itself.</p></Sheet>;
  return (
    <Sheet title="Automatic backups">
      <Toggle label="Back up by itself" on={s.autoBackup} set={setAutoBackup}
        hint={`At most once a day, and only when something changed: one backup file with every script. The newest ${AUTO_KEEP} are kept; older ones are removed.`} />
      {where && <p className="hint" data-testid="auto-where">Where they go: {where}</p>}
      {said ? <p className="hint warn" role="alert" data-testid="auto-said">{said}</p>
        : s.autoBackupFailed && <p className="hint warn" role="alert">The last automatic backup could not be written. Your scripts are safe on this device; the app tries again.</p>}
      <div className="btns"><button className="btn" disabled={busy} onClick={() => { setBusy(true); void runAutoBackup(true).then(load).finally(() => setBusy(false)); }} data-act="auto-now">{busy ? 'Backing up…' : 'Back up now'}</button></div>
      <div className="lbl">Password</div>
      <p className="hint">{locked ? 'Automatic backups are locked with a password. It is kept in this device’s secure storage, never in a backup or in sync.' : 'Optional. With a password the files cannot be read without it. There is no way to reset a forgotten password.'}</p>
      <label className="field"><span>{locked ? 'A new password' : 'Password for automatic backups'}</span>
        <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} data-testid="auto-pass" />
      </label>
      <div className="btns">
        <button className="btn" disabled={!pass} onClick={() => void setAutoPassword(pass).then((ok) => { if (ok) setPass(''); })} data-act="auto-pass-set">{locked ? 'Change the password' : 'Lock with this password'}</button>
        {locked && <button className="btn" onClick={() => void setAutoPassword(null)} data-act="auto-pass-off">No password</button>}
      </div>
      <div className="lbl">The backups kept here</div>
      {files === null ? <p className="hint">Looking…</p> : files.length === 0 ? <p className="hint" data-testid="auto-empty">None yet.</p> : (
        <div data-testid="auto-list">
          {files.map((f) => (
            <div key={f.name} className="row" style={{ padding: 0 }}>
              <button className="row" style={{ flex: 1, minWidth: 0 }} onClick={() => void openAuto(f.name)} data-act="auto-open">
                <span className="grow"><b>{day(whenOf(f.name).replace(' ', 'T') || f.at) || f.name}</b><small>{size(f.size)} · tap to open: what is in it is added to what is here</small></span>
              </button>
              <button className="btn sm" aria-label={`Remove the backup of ${day(whenOf(f.name).replace(' ', 'T') || f.at)}`} onClick={async () => { if (await platform().ask('Remove this backup file?')) void dropAuto(f.name).then(load); }} data-act="auto-drop">Remove</button>
            </div>
          ))}
        </div>
      )}
      <p className="hint" data-testid="auto-reinstall">After the app has been removed and put on again, backup files from before may not be listed here, though they are still in the folder. Open one with Open a file in the menu.</p>
      <p className="hint">These files stay on this device. To be safe if the device is lost, also sync, or copy a backup somewhere else now and then.</p>
    </Sheet>
  );
}

// ---------- the bin ----------
function Bin() {
  const count = useApp((st) => st.binCount);
  const [rows, setRows] = useState<Binned[] | null>(null);
  useEffect(() => { void loadBin().then(setRows); }, [count]);
  // "Now" is read once when the sheet opens: the days left do not need to tick.
  const [nowMs] = useState(() => Date.now());
  return (
    <Sheet title="Bin">
      <p className="hint">A deleted script waits here for {BIN_DAYS} days, then it is deleted for good the next time the app starts. The bin is on this device only.</p>
      {rows === null ? <p className="hint">Looking…</p> : rows.length === 0 ? <p className="hint" data-testid="bin-empty">The bin is empty.</p> : (
        <div data-testid="bin-list">
          {rows.map((b) => {
            const left = daysLeft(b.at, nowMs);
            return (
              <div key={b.id} className="bin-row">
                <span className="grow"><b>{b.script.title}</b><small>{wordCount(b.script.blocks)} words · deleted {day(b.at)} · {left} {left === 1 ? 'day' : 'days'} left</small></span>
                <div className="btns">
                  <button className="btn primary" onClick={() => void putBackFromBin(b.id)} data-act="bin-back">Put back</button>
                  <button className="btn" onClick={async () => { if (await platform().ask(`Delete “${b.script.title}” for good? This cannot be undone.`)) void deleteForGood(b.id); }} data-act="bin-purge">Delete for good</button>
                </div>
              </div>
            );
          })}
          <div className="btns"><button className="btn" onClick={async () => { if (await platform().ask('Delete everything in the bin for good? This cannot be undone.')) void emptyBin(); }} data-act="bin-empty">Empty the bin</button></div>
        </div>
      )}
      <p className="hint">With sync: a script deleted here is deleted on your other devices at the next sync, unless it was changed there since; then it stays. Put back, and the next sync brings it back everywhere. Each device has its own bin, so a script deleted by a sync waits in that device’s bin too.</p>
    </Sheet>
  );
}

// ---------- the lock ----------
function PinField({ label, value, set, id, focus }: { label: string; value: string; set: (v: string) => void; id: string; focus?: boolean }) {
  return (
    <label className="field"><span>{label}</span>
      <input type="password" inputMode="numeric" pattern="[0-9]*" maxLength={8} autoComplete="off" autoFocus={focus} value={value} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} data-testid={id} />
    </label>
  );
}

function Lock() {
  const hasPin = useApp((st) => st.hasPin);
  const canFinger = useApp((st) => st.canFinger);
  const finger = useApp((st) => st.settings.fingerprint);
  const [old, setOld] = useState('');
  const [pin, setP] = useState('');
  const [again, setAgain] = useState('');
  const kind = platform().kind;
  const fits = validPin(pin) && pin === again;
  const done = () => { setOld(''); setP(''); setAgain(''); };
  const honest = <p className="hint" data-testid="lock-honest">The lock keeps someone who picks up this device out of the app. It does not encrypt: your scripts stay stored on the device as before, and the PIN does not protect backup files or sync (a backup can have its own password).</p>;
  const way = <p className="hint warn" data-testid="lock-forgot">{forgotten(kind, canFinger && finger)}</p>;
  const shots = <p className="hint" data-testid="lock-shots">In the phone app, screenshots of Scriptwright are off while a PIN is set, and the list of recent apps shows a blank card in place of your script.</p>;
  const broken = useApp((st) => st.lockBroken);
  if (!hasPin) return (
    <Sheet title="Lock">
      {honest}
      {way}
      <form onSubmit={(e) => { e.preventDefault(); if (fits) void setPin(pin).then((ok) => { if (ok) done(); }); }}>
        <PinField label="A PIN of four to eight digits" value={pin} set={setP} id="pin-new" />
        <PinField label="The same PIN again" value={again} set={setAgain} id="pin-again" />
        {pin.length > 0 && again.length >= pin.length && pin !== again && <p className="hint warn" role="alert">The two do not match.</p>}
        <div className="btns"><button className="btn primary" type="submit" disabled={!fits} data-act="pin-set">Turn the lock on</button></div>
      </form>
      {shots}
      {platform().fingerprint
        ? <p className="hint">Once the lock is on, this sheet offers your fingerprint in place of typing the PIN, if one is set up on the phone.</p>
        : <p className="hint">{kind === 'windows' ? 'On Windows the lock is a PIN only: Windows Hello is not used.' : 'A fingerprint can open the app in the phone app only.'}</p>}
    </Sheet>
  );
  return (
    <Sheet title="Lock">
      <p className="hint" data-testid="lock-on">The lock is on. The app asks for the PIN when it opens, and when you come back after five minutes away.</p>
      <div className="btns"><button className="btn primary" onClick={lockNow} data-act="lock-now">Lock now</button></div>
      {canFinger && <Toggle label="Open with my fingerprint" hint="The phone’s own check, in place of typing the PIN. The app never sees the print. The PIN still works." on={finger} set={(v) => void setFingerprint(v)} />}
      {broken && <p className="hint warn" role="alert">{cannotRead(kind)}</p>}
      {shots}
      {honest}
      {way}
      <div className="lbl">Change the PIN, or take the lock off</div>
      <PinField label="The PIN in use now" value={old} set={setOld} id="pin-old" />
      <PinField label="A new PIN (leave empty to keep this one)" value={pin} set={setP} id="pin-new" />
      {pin && <PinField label="The new PIN again" value={again} set={setAgain} id="pin-again" />}
      <div className="btns">
        <button className="btn" disabled={!old || !fits} onClick={() => void changePin(old, pin).then((ok) => { if (ok) done(); })} data-act="pin-change">Change the PIN</button>
        <button className="btn" disabled={!old} onClick={() => void removePin(old).then((ok) => { if (ok) done(); })} data-act="pin-off">Take the lock off</button>
      </div>
      {canFinger && finger && <div className="btns"><button className="btn" onClick={() => void removePinByFinger()} data-act="pin-off-finger">Forgotten it: take the lock off with my fingerprint</button></div>}
    </Sheet>
  );
}

/** Shown over everything while the app is locked. The app behind it cannot be reached or read aloud. */
export function LockScreen() {
  const wait = useApp((st) => st.lockWait);
  const canFinger = useApp((st) => st.canFinger);
  const finger = useApp((st) => st.settings.fingerprint);
  const [pin, setP] = useState('');
  const [said, setSaid] = useState('');
  const [help, setHelp] = useState(false);
  const [asking, setAsking] = useState(false);
  const broken = useApp((st) => st.lockBroken);
  const [, tick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const useFinger = canFinger && finger;
  useEffect(() => {
    // The fingerprint is offered at once; the PIN field is there if it is refused.
    if (useFinger) void tryFingerprint();
    input.current?.focus();
  }, [useFinger, broken]);
  useEffect(() => {
    if (!wait) return;
    const t = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, [wait]);
  const left = Math.max(0, Math.ceil((wait - Date.now()) / 1000));
  const go = () => {
    if (!pin || left > 0) return;
    void tryUnlock(pin).then((r) => {
      setP('');
      setSaid(r === 'ok' ? '' : r === 'wait' ? 'Wait a moment before trying again.' : 'That is not the PIN.');
      if (r !== 'ok') input.current?.focus();
    });
  };
  // The PIN was set but cannot be read: no field to type into (nothing could check it). Only what to do.
  if (broken) return (
    <div className="lockscreen" role="dialog" aria-modal="true" aria-label="Scriptwright is locked" data-testid="lockscreen">
      <form onSubmit={(e) => e.preventDefault()}>
        <h1>Scriptwright</h1>
        <p>Locked.</p>
        <p className="hint warn" role="alert" data-testid="lock-broken">{cannotRead(platform().kind)}</p>
        <button className="btn primary" type="button" disabled={asking} onClick={() => { setAsking(true); void retryLock().finally(() => setAsking(false)); }} data-act="lock-retry">{asking ? 'Looking…' : 'Try again'}</button>
        {useFinger && <button className="btn" type="button" onClick={() => void tryFingerprint()} data-act="lock-finger">Use my fingerprint</button>}
        <p className="hint" data-testid="lock-help">If it stays like this: {wayOut(platform().kind, useFinger)}</p>
      </form>
    </div>
  );
  return (
    <div className="lockscreen" role="dialog" aria-modal="true" aria-label="Scriptwright is locked" data-testid="lockscreen">
      <form onSubmit={(e) => { e.preventDefault(); go(); }}>
        <h1>Scriptwright</h1>
        <p>Locked. Type your PIN to open it.</p>
        <input ref={input} type="password" inputMode="numeric" pattern="[0-9]*" maxLength={8} autoComplete="off" aria-label="PIN" value={pin}
          onChange={(e) => { setP(e.target.value.replace(/\D/g, '')); setSaid(''); }} data-testid="lock-pin" />
        <p className="said" role="alert" data-testid="lock-said">{left > 0 ? `Too many wrong tries. Try again in ${left} ${left === 1 ? 'second' : 'seconds'}.` : said}</p>
        <button className="btn primary" type="submit" disabled={!pin || left > 0} data-act="lock-open">Open</button>
        {useFinger && <button className="btn" type="button" onClick={() => void tryFingerprint()} data-act="lock-finger">Use my fingerprint</button>}
        <button className="btn quiet" type="button" aria-expanded={help} onClick={() => setHelp(!help)} data-act="lock-help">Forgotten the PIN?</button>
        {help && <p className="hint" data-testid="lock-help">{forgotten(platform().kind, useFinger)}</p>}
      </form>
    </div>
  );
}

// ---------- the writing sprint ----------
/** The seconds left of the running sprint, redrawn each second. Null when none runs. */
export function useSprintLeft(): number | null {
  const sprint = useApp((st) => st.sprint);
  const [nowMs, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!sprint) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [sprint]);
  return sprint ? secondsLeft(sprint.startedAt, sprint.minutes, Math.max(nowMs, sprint.startedAt)) : null;
}

function Sprint() {
  const sprint = useApp((st) => st.sprint);
  const sprints = useApp((st) => st.sprints);
  const last = useApp((st) => st.settings.sprintMinutes);
  const [minutes, setMinutes] = useState(last);
  const left = useSprintLeft();
  return (
    <Sheet title="Writing sprint">
      {sprint ? (
        <>
          <div className="stat-row two">
            <div className="stat" data-testid="sprint-left"><b>{clock(left ?? 0)}</b><span>left of {sprint.minutes} {sprint.minutes === 1 ? 'minute' : 'minutes'}</span></div>
            <div className="stat" data-testid="sprint-words"><b>{sprint.words}</b><span>words so far</span></div>
          </div>
          <p className="hint">The time left also shows at the top of the page. Words are counted each time the script saves, a moment after you stop typing.</p>
          <div className="btns"><button className="btn" onClick={() => void endSprint(true)} data-act="sprint-stop">Stop now</button></div>
        </>
      ) : (
        <>
          <p className="hint">Pick a length and write until the time is up. Nothing interrupts you: a small clock counts down at the top, and at the end the app says how many words you wrote.</p>
          <div className="seg" role="group" aria-label="Minutes">
            {SPRINT_MINUTES.map((m) => <button key={m} className={minutes === m ? 'on' : ''} aria-pressed={minutes === m} onClick={() => setMinutes(m)} data-min={m}>{m}</button>)}
          </div>
          <label className="field"><span>Minutes</span>
            <input type="number" inputMode="numeric" min={1} max={180} value={minutes || ''} onChange={(e) => setMinutes(Math.max(0, Math.min(180, Math.round(+e.target.value) || 0)))} data-testid="sprint-minutes" />
          </label>
          <div className="btns"><button className="btn primary" disabled={!minutes} onClick={() => startSprint(tidyMinutes(minutes))} data-act="sprint-start">Start the sprint</button></div>
        </>
      )}
      <div className="lbl">Your sprints on this device</div>
      {sprints.length === 0 ? <p className="hint" data-testid="sprint-none">None yet.</p> : (
        <>
          <table className="sprint-table" data-testid="sprint-list"><tbody>
            {sprints.map((r, i) => <tr key={`${r.at}-${i}`}><td>{day(r.at)}</td><td>{r.early && r.ran ? `${clock(r.ran)} of ${r.minutes} min` : `${r.minutes} min`}</td><td><b>{r.words}</b> words</td><td>{pace(r)} a minute</td></tr>)}
          </tbody></table>
          <div className="btns"><button className="btn" onClick={async () => { if (await platform().ask('Forget these sprints?')) clearSprints(); }} data-act="sprint-clear">Forget these</button></div>
        </>
      )}
      <p className="hint">The newest 30 are kept, on this device only. They do not sync and are not in a backup.</p>
    </Sheet>
  );
}

// ---------- text shortcuts ----------
function Shortcuts() {
  const on = useApp((st) => st.settings.shortcutsOn);
  const list = useApp((st) => st.shortcuts);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  return (
    <Sheet title="Text shortcuts">
      <Toggle label="Text shortcuts" hint="Type the letters, then a space or a full stop, comma or other mark, and the phrase takes their place." on={on} set={setShortcutsOn} />
      <p className="hint">Only when the letters stand alone, never inside a longer word. Undo once brings your letters back. Capitals matter: “mk” and “MK” are two shortcuts.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (saveShortcut(from, to)) { setFrom(''); setTo(''); } }}>
        <label className="field"><span>The letters you type (no spaces)</span><input value={from} maxLength={12} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="mk" onChange={(e) => setFrom(e.target.value.replace(/\s+/g, ''))} data-testid="short-from" /></label>
        <label className="field"><span>What they become</span><input value={to} maxLength={300} placeholder="MAYA KOWALSKI" onChange={(e) => setTo(e.target.value)} data-testid="short-to" /></label>
        <div className="btns"><button className="btn primary" type="submit" disabled={!from || !to.trim()} data-act="short-add">Keep this shortcut</button></div>
      </form>
      <div className="lbl">Your shortcuts</div>
      {list.length === 0 ? <p className="hint" data-testid="short-none">None yet.</p> : (
        <div data-testid="short-list">
          {list.map((s) => (
            <div key={s.from} className="row" style={{ padding: '0 0 0 12px' }}>
              <span className="grow"><b>{s.from}</b><small>{s.to}</small></span>
              <button className="btn sm" aria-label={`Remove the shortcut ${s.from}`} onClick={() => dropShortcut(s.from)} data-act="short-drop">Remove</button>
            </div>
          ))}
        </div>
      )}
      <p className="hint">Shortcuts are kept on this device only: they do not sync and are not in a backup. They work in every script here.</p>
    </Sheet>
  );
}

// ---------- Try this build ----------
const VERDICTS: { v: Verdict; word: string }[] = [{ v: 'works', word: 'Works' }, { v: 'wrong', word: 'Wrong' }, { v: 'skip', word: 'Skip' }];

function Step({ step }: { step: TryStep }) {
  const r = useApp((st) => st.tryResults[__BUILD__]?.[step.id]);
  const [note, setNote] = useState(r?.note ?? '');
  return (
    <div className={`try-step${r ? ` ${r.v}` : ''}`} data-step={step.id}>
      <p>{step.text}</p>
      <div className="seg" role="group" aria-label="How it went">
        {VERDICTS.map((o) => (
          <button key={o.v} className={r?.v === o.v ? 'on' : ''} aria-pressed={r?.v === o.v} onClick={() => markStep(step.id, r?.v === o.v ? null : o.v, o.v === 'wrong' ? note : '')} data-v={o.v}>{o.word}</button>
        ))}
      </div>
      {r?.v === 'wrong' && (
        <label className="field"><span>What went wrong (your own words; do not paste script text)</span>
          <textarea rows={2} maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); markStep(step.id, 'wrong', e.target.value); }} data-testid="try-note" />
        </label>
      )}
    </div>
  );
}

function Tryout() {
  const mine = useApp((st) => st.tryResults[__BUILD__]);
  const { fresh, standing } = trySteps();
  const t = tally([...fresh, ...standing], mine);
  return (
    <Sheet title="Try this build">
      <p className="hint">Things to try on this device, for build {__BUILD__}. Mark each one Works, Wrong or Skip. What you mark is kept on this device, per build.</p>
      <p data-testid="try-tally"><b>{t.works}</b> work · <b>{t.wrong}</b> wrong · <b>{t.skip}</b> skipped · <b>{t.left}</b> not tried</p>
      {fresh.length > 0 && <div className="lbl">New in this build</div>}
      {fresh.map((s) => <Step key={s.id} step={s} />)}
      <div className="lbl">Every build</div>
      {standing.map((s) => <Step key={s.id} step={s} />)}
      <div className="btns"><button className="btn primary" onClick={() => void shareTry()} data-act="try-share">Share results</button></div>
      <p className="hint">Share results saves a plain text file with the build, this device, each step and your notes. It holds nothing from your scripts, and it goes nowhere unless you send it.</p>
    </Sheet>
  );
}

export function KitSheets() {
  const sheet = useApp((s) => s.sheet);
  if (sheet === 'settings') return <Settings />;
  if (sheet === 'autobackups') return <AutoBackups />;
  if (sheet === 'bin') return <Bin />;
  if (sheet === 'lock') return <Lock />;
  if (sheet === 'sprint') return <Sprint />;
  if (sheet === 'shortcuts') return <Shortcuts />;
  if (sheet === 'tryout') return <Tryout />;
  return null;
}
