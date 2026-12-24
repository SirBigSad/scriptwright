// The PC workspace: what a wide window adds around the page. Fetched by load.ts only when the window
// is wide, with its styles, so a phone never carries it. App.tsx puts these pieces in their places.
import './wide.css';

export { Bar, Foot } from './Bars';
export { BoardArea, PagesArea, PlannerArea, SidePane, StoryArea } from './Center';
export { Dock } from './Dock';
export { Side } from './Navigator';
export { Over } from './Over';
export { Welcome } from './Welcome';
export { useWide } from './store';
export { printNow } from './commands';
