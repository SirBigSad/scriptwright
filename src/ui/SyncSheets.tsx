// Sync and backup: the private GitHub repo, the backup file, the old app's scripts, and the kept
// copies (versions that lost a merge and can be put back).
import { useEffect, useState } from 'react';
import { platform } from '../platform';
import type { Kept } from '../sync/merge';
import { closeSheet, openSheet, pickAndImport, setSettings } from './actions';
import { Sheet, Toggle } from './Sheets';
import { useApp } from './state';
import { dropKept, forgetSync, importLegacy, loadKept, openBackup, restoreKept, saveBackup, saveSyncSetup, syncNow } from './syncing';

const when = (iso: string | null): string => {
  if (!iso) return 'never';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'never' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

function Sync() {
  const s = useApp((st) => st.settings);
  const hasToken = useApp((st) => st.hasToken);
  const syncing = useApp((st) => st.syncing);
  const note = useApp((st) => st.syncNote);
  const keptCount = useApp((st) => st.keptCount);
  const ready = !!s.syncRepo && hasToken;
  const [edit, setEdit] = useState(!ready);
  const [repo, setRepo] = useState(s.syncRepo);
  const [token, setToken] = useState('');
  const [name, setName] = useState(s.deviceName);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { if (await saveSyncSetup(repo, token, name)) { setToken(''); setEdit(false); } };
  return (
    <Sheet title="Sync and backup">
      <div className="lbl">Sync between your devices</div>
      {edit || !ready ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} data-testid="sync-setup">
          <p className="hint">Your scripts travel through a private GitHub repo that only you can open. Set it up once on each device.</p>
          <details className="steps">
            <summary>How to set it up</summary>
            <ol>
              <li>On github.com, make a new repository and choose <b>Private</b>. Any name will do, for example <i>my-scripts</i>.</li>
              <li>Open your GitHub <b>Settings</b>, then <b>Developer settings</b>, then <b>Fine-grained tokens</b>, and generate a new token.</li>
              <li>Under <b>Repository access</b> choose <b>Only select repositories</b> and pick that one repo.</li>
              <li>Under <b>Repository permissions</b> set <b>Contents</b> to <b>Read and write</b>. Nothing else is needed.</li>
              <li>Copy the token and paste it below, with the repo written as <i>yourname/my-scripts</i>.</li>
            </ol>
            <p>A token is a password made for one job. This one can only reach that one repo. It is kept in this device's secure storage and is never put in a backup.</p>
          </details>
          <label className="field"><span>Repo</span><input value={repo} placeholder="yourname/my-scripts" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setRepo(e.target.value)} data-testid="sync-repo" /></label>
          <label className="field"><span>Token</span><input type="password" value={token} placeholder={hasToken ? 'One is stored. Paste a new one to replace it' : 'Paste the token'} autoComplete="off" onChange={(e) => setToken(e.target.value)} data-testid="sync-token" /></label>
          <label className="field"><span>This device is called</span><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} data-testid="sync-device" /></label>
          <div className="btns">
            {ready && <button className="btn" type="button" onClick={() => setEdit(false)}>Cancel</button>}
            <button className="btn primary" type="submit" disabled={!repo.trim() || (!token.trim() && !hasToken)} data-act="sync-save">Save</button>
          </div>
        </form>
      ) : (
        <>
          <p className="hint">With <b>{s.syncRepo}</b>, as “{s.deviceName}”. Last synced: {when(s.lastSync)}.</p>
          <div className="btns">
            <button className="btn" onClick={() => setEdit(true)} data-act="sync-edit">Change</button>
            <button className="btn primary" disabled={syncing} onClick={() => void syncNow()} data-act="sync-now">{syncing ? 'Syncing…' : 'Sync now'}</button>
          </div>
        </>
      )}
      {ready && !edit && <Toggle label="Sync by itself" hint="When the app opens, and when you come back to it after ten minutes or more. Never while you are writing." on={s.autoSync} set={(v) => setSettings({ autoSync: v })} />}
      {note && <p className="hint said" role="status" data-testid="sync-note">{note}</p>}
      {ready && !edit && <button className="row" onClick={async () => { if (await platform().ask('Turn sync off on this device? The token is forgotten. Your scripts stay here and in the repo.')) void forgetSync().then(() => setEdit(true)); }} data-act="sync-off"><span className="grow"><b>Turn sync off on this device</b><small>Forgets the token. Scripts stay where they are.</small></span></button>}
      <button className="row" onClick={() => openSheet('kept')} data-act="kept"><span className="grow"><b>Kept copies{keptCount ? ` (${keptCount})` : ''}</b><small>Versions a sync did not choose</small></span></button>

      <div className="lbl">Backup file</div>
      <p className="hint">One file with every script, series, note and drawing. Keep it anywhere. Opening a backup adds to what is here; nothing is replaced without a kept copy.</p>
      <p className="hint" data-testid="backup-last">Last backup saved from this device: {when(s.lastBackup)}.</p>
      <label className="field"><span>Password (leave empty for none)</span><input type="password" value={password} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} data-testid="backup-password" /></label>
      {password && <p className="hint">Write the password down. Without it the backup cannot be opened by anyone, and there is no way to reset it.</p>}
      <div className="btns">
        <button className="btn" onClick={() => void pickAndImport()} data-act="backup-open">Open a backup</button>
        <button className="btn primary" disabled={busy} onClick={() => { setBusy(true); void saveBackup(password).finally(() => setBusy(false)); }} data-act="backup-save">{busy ? 'Making it…' : 'Save a backup'}</button>
      </div>

      <div className="lbl">The old Scriptwright</div>
      <button className="row" onClick={() => void importLegacy(true)} data-act="legacy"><span className="grow"><b>Bring in scripts from the old app</b><small>Copies what the first Scriptwright left on this device. Only what is missing is added.</small></span></button>
    </Sheet>
  );
}

const KIND: Record<Kept['kind'], string> = {
  scene: 'Scene', opening: 'Opening lines', card: 'Scene card', beat: 'Beat', pin: 'Margin ink', details: 'Script details', entry: 'Bible entry', show: 'Series name', note: 'Scratchpad note', sketch: 'Drawing', script: 'Whole script',
};
const BACK: Partial<Record<Kept['kind'], string>> = { scene: 'Add to the end of the script', opening: 'Add to the end of the script', script: 'Bring the script back' };

function KeptList() {
  const count = useApp((st) => st.keptCount);
  const titles = useApp((st) => st.list);
  const [rows, setRows] = useState<Kept[] | null>(null);
  useEffect(() => { let on = true; void loadKept().then((r) => { if (on) setRows(r); }); return () => { on = false; }; }, [count]);
  const title = (id?: string) => titles.find((m) => m.id === id)?.title;
  return (
    <Sheet title="Kept copies">
      <p className="hint">When two devices change the same thing before syncing, the newer version goes into the script and the other is kept here, so nothing is ever lost. A kept scene is also under Takes on that scene.</p>
      {rows && !rows.length && <p className="hint" data-testid="kept-empty">Nothing is kept right now.</p>}
      <div data-testid="kept-list">
        {(rows ?? []).map((k) => (
          <div key={k.id} className="kept">
            <b>{k.label}</b>
            <small>{KIND[k.kind]}{title(k.scriptId) ? ` · ${title(k.scriptId)}` : ''} · {when(k.at)}</small>
            {k.text && <p>{k.text}</p>}
            <div className="btns">
              <button className="btn" onClick={async () => { if (await platform().ask('Delete this kept copy for good?')) void dropKept(k.id); }} data-act="kept-drop">Delete</button>
              <button className="btn primary" onClick={() => void restoreKept(k)} data-act="kept-back">{BACK[k.kind] ?? 'Put back'}</button>
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function Unlock() {
  const file = useApp((st) => st.lockedFile);
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'ask' | 'busy' | 'wrong'>('ask');
  const go = async () => {
    if (!file) { closeSheet(); return; }
    setState('busy');
    const r = await openBackup(file, password);
    if (r === 'wrong') setState('wrong'); else if (r === 'bad') closeSheet();
  };
  return (
    <Sheet title="A locked backup">
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <p className="hint">Its password opens it.</p>
        <label className="field"><span>Password</span><input type="password" autoFocus value={password} onChange={(e) => { setPassword(e.target.value); setState('ask'); }} data-testid="unlock-password" /></label>
        {state === 'wrong' && <p className="hint said" role="alert">That password does not open it.</p>}
        <div className="btns"><button className="btn primary" type="submit" disabled={!password || state === 'busy'} data-act="unlock">{state === 'busy' ? 'Opening…' : 'Open'}</button></div>
      </form>
    </Sheet>
  );
}

export function SyncSheets() {
  const sheet = useApp((s) => s.sheet);
  if (sheet === 'sync') return <Sync />;
  if (sheet === 'kept') return <KeptList />;
  if (sheet === 'unlock') return <Unlock />;
  return null;
}
