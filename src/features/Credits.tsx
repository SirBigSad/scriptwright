// "Credits and licences": everything in the app that other people made, with the words each is shared
// under. The lists are made by scripts/licences.mjs from what the app is built from.
import { useEffect, useState } from 'react';
import { platform } from '../platform';
import { Sheet } from '../ui/Sheets';

interface Part { group: string; name: string; version: string; licence: string; url?: string; texts: number[] }
interface List { parts: Part[]; texts: string[] }
const ABOUT: Record<string, string> = {
  Typefaces: 'The letters of the pages, the books and the app itself.',
  'Where words may be divided': 'The rules a printed book uses to divide a long word at the end of a line.',
  'Program parts': 'Pieces of program the app is put together from.',
  'The Windows app': 'What the Windows app has besides: its window, its boxes, and the way to its files.',
  'The Android app': 'What the phone app has besides. Android’s own libraries bring smaller ones with them, from the same makers and under the same licence.',
};

export default function Credits() {
  const [lists, setLists] = useState<List[] | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const { kind } = platform(), names = ['app', ...(kind === 'browser' ? [] : [kind])];
    Promise.all(names.map(async (n) => { const r = await fetch(`/licences/${n}.json`); if (!r.ok) throw new Error(n); return (await r.json()) as List; })).then(setLists, (e) => { console.error(e); setFailed(true); });
  }, []);
  return (
    <Sheet title="Credits and licences">
      <p>Scriptwright stands on the work of many people who let anyone use it. Thank you to all of them. Press a name to read the words it is shared under.</p>
      {failed ? <p role="alert">The list could not be read.</p> : !lists ? <p className="hint" role="status">Getting the list…</p> : lists.map((l, k) => [...new Set(l.parts.map((p) => p.group))].map((g) => (
        <section key={`${k}${g}`} aria-label={g} data-testid="credits-group">
          <div className="lbl">{g}</div>
          <p className="hint">{ABOUT[g]}</p>
          {l.parts.filter((p) => p.group === g).map((p) => {
            const id = `${g}|${p.name}|${p.version}`, on = open === id;
            return (
              <div key={id} className="cr-part">
                <button className="row wrap" aria-expanded={on} onClick={() => setOpen(on ? null : id)} data-part={p.name}><span className="grow"><b>{p.name}</b><small>{p.version ? `${p.version} · ` : ''}{p.licence}</small></span></button>
                {on && (
                  <div className="cr-words">
                    {p.url && <button className="btn sm" onClick={() => platform().openLink(p.url!)} data-act="credit-link">{/MPL/.test(p.licence) ? 'Where its source is' : 'Where it comes from'}</button>}
                    {p.texts.map((t) => <pre key={t} tabIndex={0} aria-label={`The licence of ${p.name}`}>{l.texts[t]}</pre>)}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )))}
    </Sheet>
  );
}
