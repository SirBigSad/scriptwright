// Speaking and listening the browser's own way (Web Speech). Used in a browser and on Windows, and
// as the fallback on Android when a plugin is missing.
import type { Speech, VoiceInfo } from './types';

type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void;
};
const recognitionClass = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  // Some browsers fill the list a moment after the page starts.
  return new Promise((resolve) => {
    const done = () => { synth.removeEventListener?.('voiceschanged', done); resolve(synth.getVoices()); };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(done, 700);
  });
}

let stopNow: (() => void) | null = null;

export const webSpeech: Speech = {
  async voices(): Promise<VoiceInfo[]> {
    const list = await loadVoices();
    const mine = (navigator.language || 'en').slice(0, 2);
    // Voices in the writer's language first; the id is what speak() is given back.
    return list.map((v) => ({ id: v.voiceURI || v.name, name: v.name, lang: v.lang }))
      .sort((a, b) => Number(b.lang.startsWith(mine)) - Number(a.lang.startsWith(mine)));
  },
  async speak(text, o) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') throw new Error('no-voice');
    const list = await loadVoices();
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = list.find((x) => (x.voiceURI || x.name) === o.voice);
      if (v) { u.voice = v; u.lang = v.lang; }
      u.pitch = o.pitch; u.rate = o.rate;
      let over = false;
      const end = () => { if (!over) { over = true; stopNow = null; resolve(); } };
      u.onend = end; u.onerror = end;
      stopNow = () => { synth.cancel(); end(); };
      // A device with no working voice never starts: do not wait for it for ever.
      let started = false;
      u.onstart = () => { started = true; };
      setTimeout(() => { if (!started && !over) { synth.cancel(); end(); } }, 4000);
      synth.speak(u);
    });
  },
  stopSpeaking() { if (stopNow) stopNow(); else window.speechSynthesis?.cancel(); },
  async canListen() { return !!recognitionClass(); },
  async listen(heard, ended) {
    const R = recognitionClass();
    if (!R) throw new Error('no-listening');
    const r = new R();
    r.continuous = true; r.interimResults = true; r.lang = navigator.language || 'en-US';
    let stopped = false;
    r.onresult = (e) => {
      let all = '';
      for (let i = 0; i < e.results.length; i++) all += e.results[i][0].transcript + ' ';
      heard(all.replace(/\s+/g, ' ').trim());
    };
    r.onend = () => { if (!stopped) { stopped = true; ended(); } };
    await new Promise<void>((resolve, reject) => {
      r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') reject(new Error('not-allowed')); };
      try { r.start(); } catch (e) { reject(e as Error); return; }
      setTimeout(resolve, 150);
    });
    return () => { if (!stopped) { stopped = true; r.stop(); } };
  },
};
