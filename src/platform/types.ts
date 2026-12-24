// Everything the app needs from the device, behind one interface. Nothing outside src/platform/
// imports Capacitor or Tauri.
/** A file the writer picked. `bytes` is there only for a file that is not text: a PDF, or a Word file (a zip). */
export interface PickedFile { name: string; text: string; bytes?: Uint8Array; /** The device named the file but could not read it. */ unread?: true }

/** Whether these bytes start like a zip, which is what a Word file (.docx) is. */
export const isZip = (bytes: Uint8Array | undefined): boolean => !!bytes && bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/** The words of a text file. Older Windows programs wrote them in other ways than UTF-8: those are read too, so no curly quote or accent is lost. */
export function textOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** A picked file from its bytes: read as text, or kept as bytes when it is a PDF or a zip. */
export function picked(name: string, bytes: Uint8Array): PickedFile {
  if (isZip(bytes)) return { name, text: '', bytes };
  // "%PDF" near the start (a few bytes may come before it).
  let pdf = false;
  for (let i = 0; i < Math.min(bytes.length - 4, 1024) && !pdf; i++) pdf = bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46;
  return pdf ? { name, text: '', bytes } : { name, text: textOf(bytes) };
}

/** A file in the folder the app keeps by itself. `at` is when it was last written (ms), 0 when the device does not say. */
export interface KeptFile { name: string; at: number; size: number }
/**
 * A folder the app may write to without asking each time: where automatic backups go. Not every
 * device has one (a browser does not).
 */
export interface Folder {
  /** Where the files are, in words the writer can follow on their device. */
  where(): Promise<string>;
  list(): Promise<KeptFile[]>;
  read(name: string): Promise<string>;
  write(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
}
/** The device's fingerprint (or face) check, where it has one. */
export interface Fingerprint {
  /** Whether a fingerprint or face is set up on this device right now. */
  available(): Promise<boolean>;
  /** Shows the device's own check. True when it was passed. */
  ask(reason: string): Promise<boolean>;
}
/** Today's writing, as handed to the phone's home-screen widget. Worked out in src/features/today.ts. */
export interface TodayData { day: string; words: number; goal: number; streak: number; streakEnd: string; wrote: boolean }
/**
 * What only the phone has: a home-screen widget and a notification at a set time each day. The phone
 * keeps the numbers with their date and decides by itself, at the time, whether to say anything.
 */
export interface Phone {
  /** Hands today's numbers to the widget (and to the reminder, which stays quiet on a day with writing). */
  today(data: TodayData): void;
  /** Whether Android lets the app show notifications right now. */
  notifyAllowed(): Promise<boolean>;
  /** Asks the writer for that leave (Android 13 and later show their own question). True when it is given. */
  askNotify(): Promise<boolean>;
  /** Switches the daily reminder on or off, at `minutes` after midnight. */
  remind(on: boolean, minutes: number): Promise<void>;
  /**
   * While on, Android keeps the app out of screenshots and shows a blank card for it in the list of
   * recent apps. On while a PIN is set. The phone remembers it, so it holds from the moment the app opens.
   */
  secure(on: boolean): void;
}
export type SaveResult = 'saved' | 'shared' | 'cancelled';
export type Buzz = 'tick' | 'click' | 'confirm' | 'reject';

/** A voice the device can speak with. */
export interface VoiceInfo { id: string; name: string; lang: string }
export interface SpeakOptions { voice?: string; pitch: number; rate: number }
/** Speaking and listening. Each device does these its own way; some cannot listen at all. */
export interface Speech {
  voices(): Promise<VoiceInfo[]>;
  /** Says the text. Ends when it has been said, or at once when stopSpeaking is called. */
  speak(text: string, options: SpeakOptions): Promise<void>;
  stopSpeaking(): void;
  /** Whether this device can turn speech into text for the app. */
  canListen(): Promise<boolean>;
  /**
   * Starts listening. `heard` gets everything said so far, again and again as it grows; `ended`
   * is called when listening stops by itself. Answers a function that stops it. Throws when the
   * microphone is not allowed.
   */
  listen(heard: (text: string) => void, ended: () => void): Promise<() => void>;
}

export interface Platform extends Speech {
  kind: 'android' | 'windows' | 'browser';
  /** Asks a yes-or-no question and waits for the answer. Never `window.confirm`: in the Windows app that answers before the writer does. */
  ask(question: string): Promise<boolean>;
  /** What the window is called: the script's name, or nothing of it while the app is locked. */
  title(text: string): void;
  /** The page fills the whole screen, or stops doing so. Does nothing where there is no window to fill it. */
  fullScreen(on: boolean): void;
  /**
   * Called when the window is about to close: saves, and answers whether everything is on the device.
   * Only the Windows app waits for it (a few seconds at most); elsewhere it is never called.
   */
  onClose(save: () => Promise<boolean>): void;
  /** Whether the device has a print box the app can open with `window.print()`. */
  canPrint: boolean;
  /** Lets the writer pick a script file and reads it as text. Null when they back out. */
  openFile(): Promise<PickedFile | null>;
  /** Saves text as a file: a Save dialog on the PC, the share sheet on the phone, a download in a browser. */
  saveFile(name: string, mime: string, text: string): Promise<SaveResult>;
  /** The same for a file that is not text (a PDF). */
  saveBytes(name: string, mime: string, bytes: Uint8Array): Promise<SaveResult>;
  /** A file the app was opened with ("Open with Scriptwright"), if any. */
  launchFile(): Promise<PickedFile | null>;
  /** Called when a file is opened with the app while it is already running. */
  onOpenFile(f: (file: PickedFile) => void): void;
  buzz(kind: Buzz): void;
  /** Colours the system bars to match the theme. */
  bars(background: string, lightBackground: boolean): void;
  /** The phone's Back button. The handler answers true when it used the press. */
  onBack(f: () => boolean): void;
  /**
   * A secret kept on this device only (the GitHub sync token): the Android Keystore on the phone,
   * the Windows Credential Manager on the PC. Null when there is none.
   */
  secret(name: string): Promise<string | null>;
  /**
   * The same, for the two places where "could not be read" must not pass for "there is none" (the
   * lock's PIN, the automatic-backup password): null only when the device says there is none, and
   * it throws when the device could not say.
   */
  secretRead(name: string): Promise<string | null>;
  /** Stores a secret, or forgets it when the value is null. */
  setSecret(name: string, value: string | null): Promise<void>;
  /** Opens a web address in the device's own browser, outside the app. Only http and https addresses. */
  openLink(url: string): void;
  /** The folder for automatic backups, or null where the app has no folder of its own to write to. */
  backups: Folder | null;
  /** The device's fingerprint check, or null where there is none the app can use. */
  fingerprint: Fingerprint | null;
  /** The home-screen widget and the daily reminder: the phone app only, null everywhere else. */
  phone: Phone | null;
  /** The files the first Scriptwright left on this device (name → text), read only. Empty when there are none. */
  legacyFiles(): Promise<Record<string, string>>;
}
