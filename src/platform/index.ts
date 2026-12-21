// Picks the adapter for the device the app is running on. Each one is loaded only where it is used.
import { browser } from './browser';
import type { Platform } from './types';

export type { Buzz, Fingerprint, Folder, KeptFile, Phone, PickedFile, Platform, SaveResult, TodayData } from './types';
export { isZip } from './types';

let current: Platform = browser;

export async function initPlatform(): Promise<Platform> {
  try {
    if ('__TAURI_INTERNALS__' in window) current = (await import('./tauri')).tauri;
    else if ((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) current = (await import('./capacitor')).capacitor;
  } catch (e) {
    console.error('Platform adapter failed to load; using the browser one.', e);
    current = browser;
  }
  return current;
}

export const platform = (): Platform => current;
