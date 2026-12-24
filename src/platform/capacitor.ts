// Android, through Capacitor.
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { NativeBiometric } from '@capgo/capacitor-native-biometric';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { picked } from './types';
import type { Folder, KeptFile, Phone, PickedFile, Platform, TodayData, VoiceInfo } from './types';

// The app's own Android plugin (android/app/src/main/java/.../TodayPlugin.java): the home-screen
// widget and the daily reminder. Only numbers and dates go through it, never a word of a script.
interface TodayPlugin {
  set(data: TodayData): Promise<void>;
  reminder(o: { on: boolean; hour: number; minute: number }): Promise<void>;
  allowed(): Promise<{ allowed: boolean }>;
  ask(): Promise<{ allowed: boolean }>;
  secure(o: { on: boolean }): Promise<void>;
}
const Today = registerPlugin<TodayPlugin>('Today');
const phone: Phone = {
  // A widget that could not be drawn is no reason to trouble the writer: it is drawn again at the next count.
  today(data) { void Today.set(data).catch(() => {}); },
  async notifyAllowed() { try { return (await Today.allowed()).allowed; } catch { return false; } },
  async askNotify() { try { return (await Today.ask()).allowed; } catch { return false; } },
  async remind(on, minutes) { await Today.reminder({ on, hour: Math.floor(minutes / 60), minute: minutes % 60 }); },
  // An older shell without this method simply does nothing: the lock itself does not depend on it.
  secure(on) { void Today.secure({ on }).catch(() => {}); },
};

// The phone's voices, as the text-to-speech plugin lists them. It wants a voice by its place in this list.
let ttsVoices: Promise<{ voiceURI: string; name: string; lang: string }[]> | null = null;
const phoneVoices = () => (ttsVoices ??= TextToSpeech.getSupportedVoices().then((r) => r.voices, () => []));
let speaking: (() => void) | null = null;

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Reads a file the system handed over (a path or a content:// address). */
async function readAny(path: string): Promise<Uint8Array> {
  try {
    const r = await fetch(Capacitor.convertFileSrc(path));
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
  } catch { /* fall through to the file plugin */ }
  const r = await Filesystem.readFile({ path });
  return typeof r.data === 'string' ? fromBase64(r.data) : new Uint8Array(await r.data.arrayBuffer());
}

async function fromUrl(url: string | undefined): Promise<PickedFile | null> {
  if (!url || !/^(content|file):/.test(url)) return null;
  try {
    const bytes = await readAny(url);
    const tail = decodeURIComponent(url.split('/').pop() ?? '');
    return picked(/\.[a-z]{2,10}$/i.test(tail) ? tail : '', bytes);
  } catch { return null; }
}

// Automatic backups. First choice: Documents/Scriptwright on the phone's shared storage, which the
// writer can see in My Files and which stays when the app is removed. From Android 13 an app may
// write files of its own there without a permission. Where that is refused (Android 12 and older
// without the storage permission, which this app does not ask for), the app's own files folder is
// used instead: no permission is ever needed there, but it goes when the app is uninstalled.
const HOME = 'Scriptwright';
let home: Directory | null = null;
const plainName = (name: string) => name.replace(/[\\/]/g, '');
async function homeDir(): Promise<Directory> {
  if (home) return home;
  for (const directory of [Directory.Documents, Directory.External]) {
    try {
      await Filesystem.mkdir({ path: HOME, directory, recursive: true }).catch(() => { /* it is there already */ });
      // A name of its own each time: a probe an earlier install left behind belongs to that install,
      // and Android would refuse to write over it, which must not read as "no folder here".
      const probe = `${HOME}/.probe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await Filesystem.writeFile({ path: probe, data: '1', directory, encoding: Encoding.UTF8 });
      await Filesystem.deleteFile({ path: probe, directory }).catch(() => {});
      home = directory;
      return directory;
    } catch { /* try the next place */ }
  }
  throw new Error('no-folder');
}
const backups: Folder = {
  async where() {
    return (await homeDir()) === Directory.Documents
      ? 'the Documents folder of this phone, in a folder called Scriptwright (My Files, Internal storage, Documents, Scriptwright)'
      : 'this app’s own files folder on the phone (Android, data, com.sirbigsad.scriptwright, files, Scriptwright). It is removed with the app, so copy a backup somewhere else now and then';
  },
  async list() {
    const directory = await homeDir();
    let files;
    try { files = (await Filesystem.readdir({ path: HOME, directory })).files; } catch { return []; }
    return files.filter((f) => f.type === 'file').map((f): KeptFile => ({ name: f.name, at: f.mtime || 0, size: f.size || 0 }));
  },
  async read(name) {
    const r = await Filesystem.readFile({ path: `${HOME}/${plainName(name)}`, directory: await homeDir(), encoding: Encoding.UTF8 });
    return typeof r.data === 'string' ? r.data : await r.data.text();
  },
  async write(name, text) {
    await Filesystem.writeFile({ path: `${HOME}/${plainName(name)}`, data: text, directory: await homeDir(), encoding: Encoding.UTF8, recursive: true });
  },
  async remove(name) { await Filesystem.deleteFile({ path: `${HOME}/${plainName(name)}`, directory: await homeDir() }); },
};

export const capacitor: Platform = {
  async voices(): Promise<VoiceInfo[]> {
    const mine = (navigator.language || 'en').slice(0, 2);
    const list = (await phoneVoices()).map((v) => ({ id: v.voiceURI || v.name, name: v.name, lang: v.lang }));
    // Only the writer's language: a phone lists hundreds of voices.
    const own = list.filter((v) => v.lang.toLowerCase().startsWith(mine));
    return own.length ? own : list;
  },
  async speak(text, o) {
    const list = await phoneVoices();
    const at = list.findIndex((v) => (v.voiceURI || v.name) === o.voice);
    await new Promise<void>((resolve) => {
      let over = false;
      const end = () => { if (!over) { over = true; speaking = null; resolve(); } };
      speaking = () => { void TextToSpeech.stop().catch(() => {}); end(); };
      TextToSpeech.speak({ text, rate: o.rate, pitch: o.pitch, lang: at >= 0 ? list[at].lang : navigator.language || 'en-US', ...(at >= 0 ? { voice: at } : {}) }).then(end, end);
    });
  },
  stopSpeaking() { if (speaking) speaking(); else void TextToSpeech.stop().catch(() => {}); },
  async canListen() {
    try { return (await SpeechRecognition.available()).available; } catch { return false; }
  },
  async listen(heard, ended) {
    let perm = await SpeechRecognition.checkPermissions();
    if (perm.speechRecognition !== 'granted') perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('not-allowed');
    // The phone listens for one stretch of speech at a time; each stretch is added to what came before.
    let done = '', live = '', stopped = false;
    await SpeechRecognition.removeAllListeners();
    await SpeechRecognition.addListener('partialResults', (d) => { live = d.matches?.[0] ?? ''; heard(`${done} ${live}`.trim()); });
    await SpeechRecognition.addListener('listeningState', (d) => {
      if (d.status !== 'stopped' || stopped) return;
      done = `${done} ${live}`.trim(); live = '';
      stopped = true; ended();
    });
    await SpeechRecognition.start({ language: navigator.language || 'en-US', partialResults: true, popup: false });
    return () => { if (!stopped) { stopped = true; void SpeechRecognition.stop().catch(() => {}); } void SpeechRecognition.removeAllListeners(); };
  },
  kind: 'android',
  async ask(question) { return window.confirm(question); },
  title() {},
  fullScreen() {},
  onClose() {},
  canPrint: false, // an Android web view has no print box; a PDF goes through the share sheet, which offers Print
  async openFile() {
    let got;
    try { got = await FilePicker.pickFiles({ limit: 1 }); } catch { return null; } // backed out
    const f = got.files[0];
    if (!f) return null;
    if (f.path) return picked(f.name, await readAny(f.path));
    if (f.data) return picked(f.name, fromBase64(f.data));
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
  backups,
  phone,
  // The phone's own fingerprint (or face) check. It only answers yes or no; the app never sees the print.
  fingerprint: {
    async available() { try { return (await NativeBiometric.isAvailable({ useFallback: false })).isAvailable; } catch { return false; } },
    async ask(reason) {
      try { await NativeBiometric.verifyIdentity({ title: 'Scriptwright', reason, negativeButtonText: 'Use the PIN', maxAttempts: 3 }); return true; }
      catch { return false; }
    },
  },
  // No plugin is needed: the Android shell hands any address outside the app to the phone's browser.
  openLink(url) { if (/^https?:\/\//i.test(url)) window.open(url, '_blank'); },
  // Encrypted with a key held in the Android Keystore; it never leaves the phone and is not in backups.
  async secret(name) { try { return (await SecureStoragePlugin.get({ key: name })).value || null; } catch { return null; } }, // the plugin throws when there is none
  // The plugin throws the same way for "there is none" and for "the Keystore could not be read",
  // so its list of names is asked: only a name that is not on the list is truly not there.
  async secretRead(name) {
    try { return (await SecureStoragePlugin.get({ key: name })).value || null; }
    catch (e) {
      const names = (await SecureStoragePlugin.keys()).value;
      if (Array.isArray(names) && !names.includes(name)) return null;
      throw e instanceof Error ? e : new Error('The secure storage could not be read');
    }
  },
  async setSecret(name, value) {
    if (value === null) { try { await SecureStoragePlugin.remove({ key: name }); } catch { /* there was none */ } }
    else await SecureStoragePlugin.set({ key: name, value });
  },
  // The first Scriptwright kept each script as files/data/<name>.json in the app's own folder, with
  // the save before it as <name>.bak. An update keeps that folder. They are only read here.
  async legacyFiles() {
    const out: Record<string, string> = {};
    let names: string[];
    try { names = (await Filesystem.readdir({ path: 'data', directory: Directory.Data })).files.map((f) => f.name); } catch { return out; }
    const read = async (file: string): Promise<string | null> => {
      try {
        const r = await Filesystem.readFile({ path: `data/${file}`, directory: Directory.Data, encoding: Encoding.UTF8 });
        const text = typeof r.data === 'string' ? r.data : await r.data.text();
        JSON.parse(text);
        return text;
      } catch { return null; }
    };
    for (const file of names) {
      if (!file.endsWith('.json')) continue;
      const name = file.slice(0, -5);
      if (!/^(p-|show-)/.test(name)) continue;
      // A file cut short by a crash: the save before it is beside it.
      const text = (await read(file)) ?? (names.includes(`${name}.bak`) ? await read(`${name}.bak`) : null);
      if (text !== null) out[name] = text;
    }
    return out;
  },
};
