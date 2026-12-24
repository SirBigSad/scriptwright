// The first start on a PC: what can be made here, and how to begin. It stands over the example
// script until another one is made or opened, or until it is closed. Never a sheet: nothing is in the way.
import { FORMAT_IDS, PROFILES } from '../model/formats';
import { openSheet, pickAndImport, setSettings } from '../ui/actions';
import { IconClose, IconOpen } from '../ui/icons';
import { useApp } from '../ui/state';

export function Welcome() {
  const on = useApp((s) => s.settings.welcome && s.settings.view === 'write' && !s.coach && s.readState === 'off');
  if (!on) return null;
  return (
    <section className="welcome" aria-labelledby="welcome-t" data-testid="welcome">
      <div className="grow"><h2 id="welcome-t">What would you like to write?</h2>
        <p>Choose one to begin. Below is a short example you can try things on.</p></div>
      <button className="tiny" onClick={() => setSettings({ welcome: false })} aria-label="Close the welcome" title="Close" data-act="welcome-close"><IconClose /></button>
      <div className="wl-kinds">
        {FORMAT_IDS.map((id) => <button key={id} onClick={() => openSheet('new', id)} title={PROFILES[id].about} data-welcome={id}>{PROFILES[id].name}</button>)}
        <button className="wl-open" onClick={() => void pickAndImport()} data-act="welcome-open"><IconOpen />Open a file</button>
      </div>
    </section>
  );
}
