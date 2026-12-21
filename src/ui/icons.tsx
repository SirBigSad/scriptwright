// The app's own small line icons.
import type { ReactNode } from 'react';

const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const IconSnap = () => <I><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7l1.5-3h5L16 7" /><circle cx="12" cy="13.5" r="3.2" /></I>;
export const IconFind = () => <I><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></I>;
export const IconReport = () => <I><path d="M5 20V10M12 20V4M19 20v-7" /></I>;
export const IconGoal = () => <I><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></I>;
export const IconCast = () => <I><circle cx="9" cy="9" r="3.2" /><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5" /><path d="M16 6.2a3 3 0 0 1 0 5.6M18 14.5c1.6.7 2.6 2.2 3 4.5" /></I>;
export const IconPlot = () => <I><path d="M3 7c4 0 5 5 9 5s5-5 9-5" /><path d="M3 17c4 0 5-5 9-5s5 5 9 5" /></I>;
export const IconBug = () => <I><path d="M12 3 2.5 20h19z" /><path d="M12 10v4.5M12 17.3v.2" /></I>;
export const IconGoto = () => <I><path d="M7 4h10v17l-5-4-5 4z" /></I>;
export const IconCompare = () => <I><rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /><path d="M5.5 9h2M5.5 13h2M16.5 9h2M16.5 15h2" /></I>;
export const IconCheck = () => <I><circle cx="12" cy="12" r="8.5" /><path d="m8 12.5 2.8 2.8L16 9.5" /></I>;
export const IconList = () => <I><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></I>;
export const IconMenu = () => <I><path d="M4 7h16M4 12h16M4 17h10" /></I>;
export const IconUndo = () => <I><path d="M9 7 4 12l5 5" /><path d="M4 12h10a6 6 0 0 1 0 12h-1" transform="translate(0 -5)" /></I>;
export const IconRedo = () => <I><path d="m15 7 5 5-5 5" /><path d="M20 12H10a6 6 0 0 0 0 12h1" transform="translate(0 -5)" /></I>;
export const IconPages = () => <I><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></I>;
export const IconPen = () => <I><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" /></I>;
export const IconNote = () => <I><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /></I>;
export const IconDual = () => <I><path d="M4 6h6M4 10h6M4 14h4M14 6h6M14 10h6M14 14h4" /></I>;
export const IconClose = () => <I><path d="M6 6l12 12M18 6 6 18" /></I>;
export const IconPlus = () => <I><path d="M12 5v14M5 12h14" /></I>;
export const IconOpen = () => <I><path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /></I>;
export const IconExport = () => <I><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></I>;
export const IconLook = () => <I><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></I>;
export const IconTitle = () => <I><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 9h6M10 13h4" /></I>;
export const IconHelp = () => <I><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7" /><path d="M12 17h.01" /></I>;
export const IconTrash = () => <I><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></I>;
export const IconCards = () => <I><rect x="3" y="4" width="8" height="7" rx="1.5" /><rect x="13" y="4" width="8" height="7" rx="1.5" /><rect x="3" y="13" width="8" height="7" rx="1.5" /><rect x="13" y="13" width="8" height="7" rx="1.5" /></I>;
export const IconTakes = () => <I><path d="M6 4v9a4 4 0 0 0 4 4h8" /><path d="m15 14 3 3-3 3" /><circle cx="6" cy="4" r="1.5" /><path d="M6 8h6a3 3 0 0 1 3 3" /></I>;
export const IconLock = () => <I><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></I>;
export const IconDrawer = () => <I><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M14 4v16M17 9h1M17 12h1" /></I>;
export const IconInk = () => <I><path d="M4 19c2-5 3-1 5-4s1-6 3-6 1 7 3 6 2-5 5-6" /></I>;
export const IconVoice = () => <I><path d="M4 10v4h3l5 4V6L7 10z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></I>;
export const IconMic = () => <I><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M6 11a6 6 0 0 0 12 0M12 17v4" /></I>;
export const IconClock = () => <I><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M10 2h4" /></I>;
export const IconRadar = () => <I><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 12 18 6" /></I>;
export const IconSeries = () => <I><rect x="3" y="5" width="6" height="14" rx="1.5" /><rect x="10" y="5" width="6" height="14" rx="1.5" /><path d="M19 6v12" /></I>;
export const IconSync = () => <I><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8" /><path d="M20 4v4h-4" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 16" /><path d="M4 20v-4h4" /></I>;
export const IconDesk = () => <I><rect x="3" y="9" width="18" height="11" rx="2" /><path d="M3 9l1-4 16 0 1 4M8 5l-1.5 4M13 5l-1.5 4M18 5l-1.5 4" /></I>;
