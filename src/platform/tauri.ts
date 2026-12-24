// Windows, through Tauri: real Open and Save dialogs. A path only becomes readable or writable once
// the writer has picked it in a dialog.
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { BaseDirectory, mkdir, readDir, readFile, readTextFile, remove, stat, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { browser } from './browser';
import { picked } from './types';
import type { Folder, KeptFile, Platform } from './types';

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

// Automatic backups: Documents\Scriptwright. It is the one folder the app may write without a dialog
// (src-tauri/capabilities/default.json allows exactly this folder and nothing else).
const DOCS = { baseDir: BaseDirectory.Document };
const HOME = 'Scriptwright';
const plainName = (name: string) => name.replace(/[\\/]/g, '');
const backups: Folder = {
  async where() { return 'your Documents folder on this PC, in a folder called Scriptwright'; },
  async list() {
    let rows;
    try { rows = await readDir(HOME, DOCS); } catch { return []; }
    const out: KeptFile[] = [];
    for (const r of rows) {
      if (!r.isFile) continue;
      let at = 0, size = 0;
      try { const s = await stat(`${HOME}/${r.name}`, DOCS); at = s.mtime ? s.mtime.getTime() : 0; size = s.size; } catch { /* listed without a date */ }
      out.push({ name: r.name, at, size });
    }
    return out;
  },
  read(name) { return readTextFile(`${HOME}/${plainName(name)}`, DOCS); },
  async write(name, text) {
    await mkdir(HOME, { ...DOCS, recursive: true });
    await writeTextFile(`${HOME}/${plainName(name)}`, text, DOCS);
  },
  async remove(name) { await remove(`${HOME}/${plainName(name)}`, DOCS); },
};

export const tauri: Platform = {
  ...browser,
  kind: 'windows',
  // The Windows app's web view has the listening class but no speech service behind it: it would
  // start and hear nothing. So the app does not offer to listen here; Windows' own dictation
  // (the Windows key and H) types into any box, and the Dictate sheet says so.
  async canListen() { return false; },
  async openFile() {
    const path = await open({
      multiple: false, directory: false,
      filters: [{ name: 'Scripts', extensions: ['fdx', 'fountain', 'spmd', 'txt', 'md', 'json', 'scriptwright', 'pdf', 'docx'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (!path || Array.isArray(path)) return null;
    return picked(baseName(path), await readFile(path));
  },
  async saveFile(name, _mime, text) {
    const ext = name.split('.').pop() ?? 'txt';
    const path = await save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return 'cancelled';
    await writeTextFile(path, text);
    return 'saved';
  },
  async saveBytes(name, _mime, bytes) {
    const ext = name.split('.').pop() ?? 'bin';
    const path = await save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!path) return 'cancelled';
    await writeFile(path, bytes);
    return 'saved';
  },
  // One small command in src-tauri/src/lib.rs hands the address to Windows, which opens the default browser.
  openLink(url) { if (/^https?:\/\//i.test(url)) void invoke('open_link', { url }).catch(() => {}); },
  buzz() {},
  bars() {},
  backups,
  // Windows Hello is not wired in: the PIN is the lock on the PC.
  fingerprint: null,
  // The Windows Credential Manager, through two small commands in src-tauri/src/lib.rs.
  async secret(name) { try { return (await invoke<string | null>('secret_get', { name })) || null; } catch { return null; } },
  // The command answers null only when Windows has no such entry; any other trouble is an error.
  async secretRead(name) { return (await invoke<string | null>('secret_get', { name })) || null; },
  async setSecret(name, value) { await invoke('secret_set', { name, value }); },
  // The first Scriptwright was never a Windows app.
  async legacyFiles() { return {}; },
};
