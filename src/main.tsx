import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPlatform } from './platform';
import { boot } from './ui/actions';
import { App } from './ui/App';
import { startDiary } from './ui/more';
import { bootBook } from './ui/book';
import { bootStory } from './ui/story';
import { loadWide } from './wide/load';
import './ui/style.css';

declare global { const __BUILD__: string; }

async function start(): Promise<void> {
  startDiary();
  bootStory();
  bootBook();
  await Promise.all([initPlatform(), loadWide()]);
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
  await boot();
}

start().catch((e) => {
  console.error(e);
  document.getElementById('root')!.textContent = 'Scriptwright could not start. Close it and open it again.';
});
