// Android, through Capacitor.
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import type { PickedFile, Platform } from './types';

function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

/** Reads a file the system handed over (a path or a content:// address). */
async function readAny(path: string): Promise<string> {
  try {
    const r = await fetch(Capacitor.convertFileSrc(path));
    if (r.ok) return await r.text();
  } catch { /* fall through to the file plugin */ }
  const r = await Filesystem.readFile({ path });
  return typeof r.data === 'string' ? fromBase64(r.data) : await r.data.text();
}

async function fromUrl(url: string | undefined): Promise<PickedFile | null> {
  if (!url || !/^(content|file):/.test(url)) return null;
  try {
    const text = await readAny(url);
    const tail = decodeURIComponent(url.split('/').pop() ?? '');
    return { name: /\.[a-z]{2,10}$/i.test(tail) ? tail : '', text };
  } catch { return null; }
}

export const capacitor: Platform = {
  kind: 'android',
  async openFile() {
    let picked;
    try { picked = await FilePicker.pickFiles({ limit: 1 }); } catch { return null; } // backed out
    const f = picked.files[0];
    if (!f) return null;
    if (f.path) return { name: f.name, text: await readAny(f.path) };
    if (f.data) return { name: f.name, text: fromBase64(f.data) };
    return null;
  },
  async saveFile(name, _mime, text) {
    // Android has no "Save as" for apps without extra permissions: write the file where other apps
    // may read it, then hand it to the share sheet (Drive, Files, Quick Share, email…).
    const w = await Filesystem.writeFile({ path: `share/${name}`, data: text, directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true });
    try { await Share.share({ title: name, files: [w.uri] }); } catch { return 'cancelled'; }
    return 'shared';
  },
  async saveBytes(name, _mime, bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const w = await Filesystem.writeFile({ path: `share/${name}`, data: btoa(bin), directory: Directory.Cache, recursive: true });
    try { await Share.share({ title: name, files: [w.uri] }); } catch { return 'cancelled'; }
    return 'shared';
  },
  async launchFile() { return fromUrl((await App.getLaunchUrl())?.url); },
  onOpenFile(f) { void App.addListener('appUrlOpen', async (e) => { const file = await fromUrl(e.url); if (file) f(file); }); },
  buzz(kind) {
    if (kind === 'confirm') void Haptics.notification({ type: NotificationType.Success });
    else if (kind === 'reject') void Haptics.notification({ type: NotificationType.Warning });
    else void Haptics.impact({ style: kind === 'click' ? ImpactStyle.Medium : ImpactStyle.Light });
  },
  bars(background, light) {
    void StatusBar.setStyle({ style: light ? Style.Light : Style.Dark }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: background }).catch(() => {});
  },
  onBack(f) { void App.addListener('backButton', () => { if (!f()) void App.minimizeApp(); }); },
};
