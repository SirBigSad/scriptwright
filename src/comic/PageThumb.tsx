// A comic page as a small picture, for the lists that are not the planner: the board's cards, the PC's
// left list and its details. Nothing is loaded or drawn for a page that is not near the screen.
import { memo, useDeferredValue } from 'react';
import { useApp } from '../ui/state';
import { useSettledPage } from './book';
import { Thumb } from './Planner';

function PageThumb({ id }: { id: string }) {
  const comic = useDeferredValue(useApp((s) => s.script?.comic)), sketches = useApp((s) => s.sketches);
  const page = useSettledPage(id);
  return page && page.panels.some((x) => x.id) ? <Thumb page={page} comic={comic} sketches={sketches} /> : null;
}
export default memo(PageThumb);
