// The side of the app: your scripts, the scenes of the open one, and the way to everything else.
// A drawer on a phone, always there on a wide screen.
import { goToBlock, openScript, openSheet, pickAndImport, removeScript } from './actions';
import { IconExport, IconHelp, IconLock, IconLook, IconOpen, IconPlus, IconTitle, IconTrash } from './icons';
import { useApp } from './state';

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function Panel() {
  const list = useApp((s) => s.list);
  const script = useApp((s) => s.script);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const layout = useApp((s) => s.layout);
  let here = -1;
  scenes.forEach((s, k) => { if (s.i <= caret.i) here = k; });

  return (
    <>
      <div className="lbl" style={{ marginLeft: 12 }}>Scenes</div>
      <div data-testid="scene-list">
        {scenes.length === 0 && <p style={{ margin: '0 12px', color: 'var(--ink-2)' }}>No scenes yet. Start a line with INT. or EXT.</p>}
        {scenes.map((s, k) => (
          <button key={s.id} className={`row${k === here ? ' on' : ''}`} onClick={() => goToBlock(s.id)}>
            <span className="n">{s.n}</span>
            <span className="grow"><b>{s.head || 'Untitled scene'}</b><small>{s.syn || ' '}</small></span>
            <span className="n">p.{layout?.pages[(layout.start.get(s.id) ?? 1) - 1]?.label ?? 1}</span>
          </button>
        ))}
      </div>

      <div className="lbl" style={{ marginLeft: 12 }}>This script</div>
      <button className="row" onClick={() => openSheet('title')}><IconTitle /><span className="grow"><b>Title page</b></span></button>
      <button className="row" onClick={() => openSheet('files')}><IconExport /><span className="grow"><b>Export</b><small>PDF, Final Draft or Fountain</small></span></button>
      <button className="row" onClick={() => openSheet('production')} data-act="production"><IconLock /><span className="grow"><b>Revisions and locks</b><small>Colours, * marks, locked numbers and pages</small></span></button>
      <button className="row" onClick={() => openSheet('look')}><IconLook /><span className="grow"><b>Look</b><small>Paper, focus fade, typewriter</small></span></button>

      <div className="lbl" style={{ marginLeft: 12 }}>Scripts</div>
      <div data-testid="script-list">
        {list.map((m) => (
          <div key={m.id} className={`row${m.id === script?.id ? ' on' : ''}`} style={{ padding: 0 }}>
            <button className="row" style={{ flex: 1, minWidth: 0 }} onClick={() => void openScript(m.id)}>
              <span className="grow"><b>{m.title}</b><small>{m.scenes} {m.scenes === 1 ? 'scene' : 'scenes'} · {m.words} words · {when(m.updatedAt)}</small></span>
            </button>
            <button className="icon-btn" aria-label={`Delete ${m.title}`} title="Delete"
              onClick={() => { if (window.confirm(`Delete “${m.title}”? This cannot be undone.`)) void removeScript(m.id); }}><IconTrash /></button>
          </div>
        ))}
      </div>
      <button className="row" onClick={() => openSheet('new')} data-act="new"><IconPlus /><span className="grow"><b>New script</b></span></button>
      <button className="row" onClick={() => void pickAndImport()} data-act="import"><IconOpen /><span className="grow"><b>Open a file</b><small>Final Draft (.fdx) or Fountain</small></span></button>
      <button className="row" onClick={() => openSheet('help')}><IconHelp /><span className="grow"><b>Help</b></span></button>
    </>
  );
}
