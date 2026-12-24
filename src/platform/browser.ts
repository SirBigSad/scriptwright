// A plain browser: what `pnpm dev` and the tests use, and the fallback everywhere else.
import { webSpeech } from './speech';
import { picked } from './types';
import type { PickedFile, Platform } from './types';

export function pickWithInput(): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.fdx,.fountain,.spmd,.txt,.md,.xml,.json,.scriptwright,.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/xml,application/xml,application/json';
    input.style.display = 'none';
    input.setAttribute('data-file-input', '');
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      resolve(f ? picked(f.name, new Uint8Array(await f.arrayBuffer())) : null);
    };
    input.oncancel = () => { input.remove(); resolve(null); };
    document.body.appendChild(input);
    input.click();
  });
}

function download(name: string, blob: Blob): 'saved' {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}

export const browser: Platform = {
  ...webSpeech,
  kind: 'browser',
  async ask(question) { return window.confirm(question); },
  title(text) { document.title = text; },
  fullScreen(on) {
    // Refused, the window stays as it is; the page is still alone in it.
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  },
  onClose() {},
  canPrint: true,
  openFile: pickWithInput,
  async saveFile(name, mime, text) { return download(name, new Blob([text], { type: mime })); },
  async saveBytes(name, mime, bytes) { return download(name, new Blob([bytes as BlobPart], { type: mime })); },
  async launchFile() { return null; },
  onOpenFile() {},
  buzz(kind) { try { navigator.vibrate?.(kind === 'confirm' ? 18 : kind === 'reject' ? [12, 40, 12] : 8); } catch { /* not allowed */ } },
  bars(background) {
    let m = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = background;
  },
  onBack() {},
  openLink(url) { if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer'); },
  // A web page cannot write files by itself, and has no fingerprint reader it may ask.
  backups: null,
  fingerprint: null,
  // No home screen to put a widget on, and nothing that could remind while the page is closed.
  phone: null,
  // A plain browser has no safe place of its own: this is for development and the tests only.
  async secret(name) { try { return localStorage.getItem(`sw2.secret.${name}`); } catch { return null; } },
  async secretRead(name) { return localStorage.getItem(`sw2.secret.${name}`); },
  async setSecret(name, value) { try { if (value === null) localStorage.removeItem(`sw2.secret.${name}`); else localStorage.setItem(`sw2.secret.${name}`, value); } catch { /* storage is off */ } },
  // The first Scriptwright, run in a desktop browser, kept its files in localStorage under "scriptwright.".
  async legacyFiles() {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith('scriptwright.')) out[k.slice(13)] = localStorage.getItem(k) ?? '';
      }
    } catch { /* storage is off */ }
    return out;
  },
};
