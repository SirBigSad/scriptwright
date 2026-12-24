// What the PC's right sidebar shows for a comic page: its picture, the panel you are in, and other layouts.
import { goScene } from '../wide/commands';
import { usePlanner } from './store';
import { useBook } from './book';
import { Crowded, PageState } from './Progress';
import { PanelCard, Shapes, Thumb } from './Planner';
import { useApp } from '../ui/state';
import { app } from '../ui/state';
import { setView } from '../ui/actions';

export default function Aside() {
  const { page, panel, comic, sketches } = useBook(), shapes = usePlanner((s) => s.shapes), planning = useApp((s) => s.settings.view === 'planner');
  if (!page) return null;
  const has = page.panels.some((x) => x.id);
  return (
    <div className="pl-aside" data-testid="page-aside">
      {has && !planning && <button className="pl-look" onClick={() => { goScene(page.id); if (app.getState().settings.view !== 'planner') setView('planner'); }} aria-label="Open this page in the planner" title="Open this page in the planner" data-act="aside-plan"><Thumb page={page} comic={comic} sketches={sketches} still /></button>}
      <PanelCard page={page} panel={panel} write={planning} />
      {!planning && <Crowded page={page} />}
      {has && planning && !shapes && <Shapes page={page} comic={comic} bare />}
      {planning && <Crowded page={page} />}
      <PageState page={page} comic={comic} full={false} />
    </div>
  );
}
