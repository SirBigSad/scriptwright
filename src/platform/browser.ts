// A plain browser: what `pnpm dev` and the tests use, and the fallback everywhere else.
import type { PickedFile, Platform } from './types';

export function pickWithInput(): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.fdx,.fountain,.spmd,.txt,.xml,text/plain,text/xml,application/xml';
    input.style.display = 'none';
    input.setAttribute('data-file-input', '');
    input.onchange = async () => {
      const f = input.files?.[0];
      input.remove();
      resolve(f ? { name: f.name, text: await f.text() } : null);
    };
    input.oncancel = () => { input.remove(); resolve(null); };
    document.body.appendChild(input);
    input.click();
  });
}

export const browser: Platform = {
  kind: 'browser',
  openFile: pickWithInput,
  async saveFile(name, mime, text) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'saved';
  },
  async launchFile() { return null; },
  onOpenFile() {},
  buzz(kind) { try { navigator.vibrate?.(kind === 'confirm' ? 18 : kind === 'reject' ? [12, 40, 12] : 8); } catch { /* not allowed */ } },
  bars(background) {
    let m = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = background;
  },
  onBack() {},
};
