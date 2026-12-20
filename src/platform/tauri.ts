// Windows, through Tauri: real Open and Save dialogs. A path only becomes readable or writable once
// the writer has picked it in a dialog.
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { browser } from './browser';
import type { Platform } from './types';

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

export const tauri: Platform = {
  ...browser,
  kind: 'windows',
  async openFile() {
    const path = await open({
      multiple: false, directory: false,
      filters: [{ name: 'Scripts', extensions: ['fdx', 'fountain', 'spmd', 'txt'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (!path || Array.isArray(path)) return null;
    return { name: baseName(path), text: await readTextFile(path) };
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
  buzz() {},
  bars() {},
};
