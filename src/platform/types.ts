// Everything the app needs from the device, behind one interface. Nothing outside src/platform/
// imports Capacitor or Tauri.
export interface PickedFile { name: string; text: string }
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
  /** Stores a secret, or forgets it when the value is null. */
  setSecret(name: string, value: string | null): Promise<void>;
  /** The files the first Scriptwright left on this device (name → text), read only. Empty when there are none. */
  legacyFiles(): Promise<Record<string, string>>;
}
