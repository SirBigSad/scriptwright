// The sheets of the power tools: ink, shot lists, the table read, dictation, timing and the
// stopwatch, the continuity radar, and the scratchpad.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Shot, Voice } from '../model/ast';
import { LABEL } from '../model/rules';
import { profileOf, wordsOf } from '../model/formats';
import { platform } from '../platform';
import type { VoiceInfo } from '../platform/types';
import { InkCanvas, InkThumb } from '../spen/InkCanvas';
import type { Stroke } from '../spen/ink';
import { closeSheet, goToBlock, openSheet, toast } from '../ui/actions';
import { Sheet, Toggle } from '../ui/Sheets';
import { useApp } from '../ui/state';
import {
  INK_SIZE, addScratch, addShot, clearTimed, deleteScratch, deleteShot, editScratch, inkArg, inkTarget, insertSpoken, loadSketches, moveShot, saveInk,
  scratchToScript, setVoice, sketchIdOf, spokenLines, startRead, updateShot, watchClear, watchKeep, watchNext, watchSeconds, watchStart, watchStop,
} from '../ui/tools';
import type { InkTarget } from '../ui/tools';
import { radar } from './continuity';
import { DEFAULT_READ, cast, defaultVoice } from './tableread';
import { clock, inWords, runtime } from './timing';

// ---------- ink ----------
function Ink({ arg }: { arg: string }) {
  const target = useMemo(() => inkTarget(arg), [arg]);
  const sketches = useApp((s) => s.sketches);
  const blocks = useApp((s) => s.blocks);
  const id = target ? sketchIdOf(target) : undefined;
  const [strokes, setStrokes] = useState<Stroke[] | null>(id ? null : []);
  const state = useRef<{ target: InkTarget | null; strokes: Stroke[] | null; dirty: boolean }>({ target, strokes, dirty: false });
  useEffect(() => { void loadSketches([id]); }, [id]);
  // The saved drawing, once it has been read from the device.
  useEffect(() => { if (strokes === null && id && sketches[id]) setStrokes(sketches[id].strokes); }, [id, sketches, strokes]);
  useEffect(() => { state.current.target = target; state.current.strokes = strokes; });
  // Whatever way the sheet closes, the drawing is kept.
  useEffect(() => () => { const s = state.current; if (s.dirty && s.target && s.strokes) void saveInk(s.target, s.strokes); }, []);
  if (!target) return null;
  const size = INK_SIZE[target.kind];
  const line = target.kind === 'pin' ? blocks.find((b) => b.id === target.blockId) : undefined;
  const title = target.kind === 'pin' ? 'Margin note' : target.kind === 'shot' ? 'Storyboard frame' : 'Drawn note';
  const done = () => (target.kind === 'shot' ? openSheet('shots', target.sceneId) : target.kind === 'scratch' ? openSheet('scratch') : closeSheet());
  return (
    <Sheet title={title}>
      {line && <div className="mini live" data-t={line.type}>{line.text || ' '}</div>}
      {strokes === null
        ? <p className="hint">Opening the drawing…</p>
        : <InkCanvas w={size.w} h={size.h} strokes={strokes} label={title} onChange={(next) => { state.current.dirty = true; setStrokes(next); }} />}
      <div className="btns"><button className="btn primary" onClick={done} data-act="ink-done">Done</button></div>
    </Sheet>
  );
}

// ---------- shot list ----------
const FRAMINGS = ['Wide', 'Full', 'Medium', 'Medium close-up', 'Close-up', 'Extreme close-up', 'Two shot', 'Over the shoulder', 'Point of view', 'Insert', 'Aerial'];
const MOVES = ['Static', 'Pan', 'Tilt', 'Push in', 'Pull out', 'Tracking', 'Handheld', 'Crane', 'Steadicam', 'Whip pan', 'Rack focus'];
const LENSES = ['18mm', '24mm', '35mm', '50mm', '85mm', '135mm', 'Zoom'];

function Shots({ sceneId }: { sceneId: string }) {
  const script = useApp((s) => s.script)!;
  const scenes = useApp((s) => s.scenes);
  const sketches = useApp((s) => s.sketches);
  const row = scenes.find((s) => s.id === sceneId);
  const shots: Shot[] = script.scenes[sceneId]?.shots ?? [];
  const ids = shots.map((s) => s.sketchId).join(',');
  useEffect(() => { void loadSketches(ids.split(',')); }, [ids]);
  const W = wordsOf(profileOf(script.format));
  if (!row) return <Sheet title="Shot list"><p className="hint">This {W.one} is no longer in the script.</p></Sheet>;
  const field = (s: Shot, k: 'framing' | 'movement' | 'lens' | 'note', label: string, list?: string) => (
    <label className="field"><span>{label}</span><input value={s[k]} list={list} onChange={(e) => updateShot(sceneId, s.id, { [k]: e.target.value })} data-shot-field={k} /></label>
  );
  return (
    <Sheet title={`Shots for ${W.one} ${row.n}`}>
      <p className="hint">{row.head || `Untitled ${W.one}`}. A shot list is for planning the {script.format && script.format !== 'sitcom' ? 'pictures' : 'filming'}; none of it prints in the {W.doc}.</p>
      <datalist id="dl-framing">{FRAMINGS.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="dl-move">{MOVES.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="dl-lens">{LENSES.map((x) => <option key={x} value={x} />)}</datalist>
      {shots.map((s, k) => {
        const sk = s.sketchId ? sketches[s.sketchId] : undefined;
        return (
          <div key={s.id} className="shot" data-shot={s.id}>
            <div className="shot-head">
              <b>Shot {k + 1}</b>
              <button className="icon-btn sm" aria-label="Move up" disabled={k === 0} onClick={() => moveShot(sceneId, s.id, -1)}>↑</button>
              <button className="icon-btn sm" aria-label="Move down" disabled={k === shots.length - 1} onClick={() => moveShot(sceneId, s.id, 1)}>↓</button>
              <button className="btn sm danger" onClick={() => deleteShot(sceneId, s.id)}>Delete</button>
            </div>
            <button className="frame" onClick={() => openSheet('ink', inkArg({ kind: 'shot', sceneId, shotId: s.id }))} aria-label={`Draw the frame for shot ${k + 1}`} data-act="shot-draw">
              {sk ? <InkThumb strokes={sk.strokes} w={sk.w} h={sk.h} /> : <span>Press to draw this frame</span>}
            </button>
            <div className="two">{field(s, 'framing', 'Framing', 'dl-framing')}{field(s, 'movement', 'Movement', 'dl-move')}</div>
            <div className="two">{field(s, 'lens', 'Lens', 'dl-lens')}{field(s, 'note', 'Note')}</div>
          </div>
        );
      })}
      <div className="btns"><button className="btn primary" onClick={() => addShot(sceneId)} data-act="shot-add">Add a shot</button></div>
    </Sheet>
  );
}

// ---------- table read ----------
function BookRead() {
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null), v = useApp((s) => s.script?.voices['']) ?? { pitch: 1, rate: 1 };
  useEffect(() => { let on = true; void platform().voices().then((x) => { if (on) setVoices(x); }, () => { if (on) setVoices([]); }); return () => { on = false; }; }, []);
  const change = (c: Partial<Voice>) => setVoice('', { ...v, ...c });
  const hear = () => { platform().stopSpeaking(); void platform().speak('This is the voice that reads your book to you.', { voice: v.voice, pitch: v.pitch, rate: v.rate }).catch(() => toast('This device has no voice to read with.')); };
  return (
    <Sheet title="Read aloud">
      <p className="hint">Hear the book read to you. The ear catches what the eye slides over: a word twice, a sentence that never ends. The paragraph being read is marked, and you can pause and go on.</p>
      <div className="btns">
        <button className="btn primary" onClick={() => void startRead('scene', DEFAULT_READ)} data-act="read-scene">Read this chapter</button>
        <button className="btn" onClick={() => void startRead('here', DEFAULT_READ)} data-act="read-here">From this paragraph on</button>
        <button className="btn" onClick={() => void startRead('all', DEFAULT_READ)}>The whole book</button>
      </div>
      <div className="lbl">The voice</div>
      {voices?.length === 0 && <p className="hint" data-testid="no-voices">This device offers no voices to the app, so it stays silent. On a phone, check that a text-to-speech voice is installed in the phone’s settings.</p>}
      <div className="voice">
        <div className="shot-head"><b>Reader</b><button className="btn sm" onClick={hear} data-act="voice-try">Hear</button></div>
        {!!voices?.length && <select aria-label="Voice" value={v.voice ?? ''} onChange={(e) => change({ voice: e.target.value || undefined })}>{voices.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.lang})</option>)}</select>}
        <div className="two">
          <label className="slide"><span>Pitch</span><input type="range" min="0.5" max="2" step="0.05" value={v.pitch} onChange={(e) => change({ pitch: +e.target.value })} /></label>
          <label className="slide"><span>Speed</span><input type="range" min="0.5" max="2" step="0.05" value={v.rate} onChange={(e) => change({ rate: +e.target.value })} /></label>
        </div>
      </div>
    </Sheet>
  );
}
function Read() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null);
  const [opts, setOpts] = useState(DEFAULT_READ);
  useEffect(() => { let on = true; void platform().voices().then((v) => { if (on) setVoices(v); }, () => { if (on) setVoices([]); }); return () => { on = false; }; }, []);
  const people = useMemo(() => [{ name: '', lines: 0 }, ...cast(blocks)], [blocks]), P = profileOf(script.format), W = wordsOf(P);
  const ids = useMemo(() => (voices ?? []).map((v) => v.id), [voices]);
  const shown = (name: string): Voice => script.voices[name] ?? defaultVoice(name, ids);
  const change = (name: string, c: Partial<Voice>) => setVoice(name, { ...shown(name), ...c });
  const hear = (name: string) => {
    const v = shown(name);
    platform().stopSpeaking();
    void platform().speak(name ? `I am ${name.toLowerCase()}. This is how I sound.` : 'Interior. Kitchen. Night. This is the narrator.', { voice: v.voice, pitch: v.pitch, rate: v.rate }).catch(() => toast('This device has no voice to read with.'));
  };
  return (
    <Sheet title="Table read">
      <p className="hint">Hear the script read aloud, every character in a voice of their own. The line being read is marked on the page.</p>
      <div className="btns">
        <button className="btn primary" onClick={() => void startRead('scene', opts)} data-act="read-scene">Read this {W.one}</button>
        <button className="btn" onClick={() => void startRead('here', opts)} data-act="read-here">From this line on</button>
        <button className="btn" onClick={() => void startRead('all', opts)}>The whole script</button>
      </div>
      <Toggle label={`Read ${W.one} headings`} hint={P.id === 'comic' ? 'The narrator says which page and panel.' : 'The narrator says where and when.'} on={opts.headings} set={(v) => setOpts({ ...opts, headings: v })} />
      <Toggle label="Read the action" hint="The narrator reads what happens between speeches." on={opts.action} set={(v) => setOpts({ ...opts, action: v })} />
      <div className="lbl">Voices</div>
      {voices === null && <p className="hint">Looking for this device's voices…</p>}
      {voices?.length === 0 && <p className="hint" data-testid="no-voices">This device offers no voices to the app, so the read stays silent. On a phone, check that a text-to-speech voice is installed in the phone's settings.</p>}
      {people.map((p) => {
        const v = shown(p.name);
        return (
          <div key={p.name || '-'} className="voice" data-voice={p.name || 'narrator'}>
            <div className="shot-head"><b>{p.name || 'Narrator'}</b>{p.name && <small>{p.lines} {p.lines === 1 ? 'speech' : 'speeches'}</small>}<button className="btn sm" onClick={() => hear(p.name)} data-act="voice-try">Hear</button></div>
            {!!voices?.length && (
              <select aria-label={`Voice for ${p.name || 'the narrator'}`} value={v.voice ?? ''} onChange={(e) => change(p.name, { voice: e.target.value || undefined })}>
                {voices.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.lang})</option>)}
              </select>
            )}
            <div className="two">
              <label className="slide"><span>Pitch</span><input type="range" min="0.5" max="2" step="0.05" value={v.pitch} onChange={(e) => change(p.name, { pitch: +e.target.value })} data-voice-pitch /></label>
              <label className="slide"><span>Speed</span><input type="range" min="0.5" max="2" step="0.05" value={v.rate} onChange={(e) => change(p.name, { rate: +e.target.value })} /></label>
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}

// ---------- dictation ----------
function Dictate() {
  const book = useApp((s) => s.script?.format === 'book');
  const [text, setText] = useState('');
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => { void platform().canListen().then(setCan, () => setCan(false)); return () => stop.current?.(); }, []);
  const lines = useMemo(() => spokenLines(text), [text]);
  const listen = async () => {
    if (on) { stop.current?.(); stop.current = null; setOn(false); return; }
    const base = text.trim();
    try {
      stop.current = await platform().listen((heard) => setText(`${base} ${heard}`.trim()), () => { stop.current = null; setOn(false); });
      setOn(true);
    } catch {
      toast('The microphone is not allowed. You can still use the microphone on your keyboard.');
    }
  };
  return (
    <Sheet title="Dictate">
      <p className="hint">{book ? 'Speak as you would write. “New paragraph” begins one, “scene break” and “new chapter” do as they say. You can also say “comma”, “full stop”, “question mark”, “open quote” and “close quote”.' : 'Say the element, then the words: “scene heading, interior kitchen night”, “action, she pours the tea”, “character Maya”, then her line. “New line” moves on. You can also say “comma”, “full stop” and “question mark”.'}</p>
      {can
        ? <div className="btns"><button className={`btn${on ? ' primary' : ''}`} onClick={() => void listen()} data-act="listen">{on ? 'Listening… press to stop' : 'Start listening'}</button></div>
        : <p className="hint" data-testid="no-listen">{platform().kind === 'windows'
          ? 'The Windows app cannot listen by itself. Windows can: press the box below, then press the Windows key and H together, and speak. Windows types what it hears into the box, and the words are sorted the same way. It also types straight onto the page that way.'
          : 'This device does not let the app listen by itself. Press the box below and use the microphone on your keyboard; the words are sorted the same way.'}</p>}
      <label className="field"><span>What was said</span><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Speak, or type here." data-testid="said" /></label>
      {lines.length > 0 && <div className="lbl">It becomes</div>}
      <div data-testid="spoken">{lines.map((l, i) => <div key={i} className="spoken"><i>{book ? (l.type === 'scene' ? 'Chapter' : l.type === 'transition' ? 'Break' : 'Paragraph') : LABEL[l.type]}</i><div className="mini" data-t={l.type}>{l.text || (book && l.type === 'transition' ? '* * *' : '')}</div></div>)}</div>
      <div className="btns"><button className="btn primary" disabled={!lines.length} onClick={() => { stop.current?.(); insertSpoken(lines); }} data-act="spoken-insert">Put it in the {book ? 'book' : 'script'}</button></div>
    </Sheet>
  );
}

// ---------- timing and the stopwatch ----------
function Timing() {
  const script = useApp((s) => s.script)!;
  const blocks = useApp((s) => s.blocks);
  const scenes = useApp((s) => s.scenes);
  const caret = useApp((s) => s.caret);
  const watch = useApp((s) => s.watch);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!watch?.startedAt) return;
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, [watch?.startedAt]);
  const P = profileOf(script.format), W = wordsOf(P);
  const r = useMemo(() => runtime(blocks, P), [blocks, P]);
  const comic = P.id === 'comic', game = P.id === 'game', aloud = comic || game;
  const where = P.id === 'stage' ? 'on stage' : P.id === 'radio' ? 'on air' : aloud ? 'read aloud' : 'on screen';
  let here = -1;
  scenes.forEach((s, k) => { if (s.i <= caret.i) here = k; });
  const sceneId = watch?.sceneId ?? scenes[Math.max(0, here)]?.id;
  const row = scenes.find((s) => s.id === sceneId);
  const timed = scenes.map((s) => script.scenes[s.id]?.timed ?? 0);
  const timedTotal = timed.reduce((a, b) => a + b, 0);
  const timedCount = timed.filter(Boolean).length;
  const k = scenes.findIndex((s) => s.id === sceneId);
  return (
    <Sheet title="Timing">
      <div className="big" data-testid="runtime"><b>{clock(r.total)}</b><span>about {inWords(r.total)} {where}{aloud ? '' : ` · ${Math.round(r.talkShare * 100)}% talk`}</span></div>
      <p className="hint">{comic ? 'A comic is read, not played, so it has no running time. This is how long the words in its balloons take to read aloud. Pages and panels are counted in Reports.' : game ? 'How long every spoken line takes, on every path together. A player hears only some of it: Reports has the shortest and the longest way through.' : P.id === 'screenplay' ? 'The estimate reads the page: talk runs faster than action. A page is still about a minute.' : 'The estimate reads the words: talk runs faster than what is done or heard between the speeches.'}</p>
      {row && (
        <>
          <div className="lbl">Stopwatch · {P.unit[0]} {row.n}</div>
          <div className="big watch" data-testid="watch"><b>{clock(watchSeconds())}</b><span>{row.head || `Untitled ${W.one}`} · estimate {clock(r.scenes[k]?.seconds ?? 0)}</span></div>
          <div className="btns">
            {watch?.startedAt
              ? <button className="btn primary" onClick={watchStop} data-act="watch-stop">Stop</button>
              : <button className="btn primary" onClick={() => watchStart(row.id)} data-act="watch-start">{watch ? 'Go on' : 'Start'}</button>}
            <button className="btn" disabled={!watch} onClick={watchKeep} data-act="watch-keep">Keep this time</button>
            <button className="btn" disabled={!watch || k >= scenes.length - 1} onClick={watchNext} data-act="watch-next">Keep, next {W.one}</button>
            <button className="btn" disabled={!watch} onClick={watchClear}>Reset</button>
          </div>
        </>
      )}
      {r.acts.length > 0 && <div className="lbl">{W.Act}s</div>}
      {r.acts.map((a) => <div key={a.id ?? 'open'} className="trow"><span className="grow"><b>{a.title}</b><small>{a.scenes} {a.scenes === 1 ? W.one : W.many}</small></span><span className="t">{clock(a.seconds)}</span></div>)}
      <div className="lbl">{W.Many}{timedCount ? ` · ${timedCount} timed, ${clock(timedTotal)} in all` : ''}</div>
      {r.scenes.map((s) => {
        const t = script.scenes[s.id]?.timed;
        return (
          <div key={s.id} className={`trow${s.id === sceneId ? ' on' : ''}`} data-scene-time={s.id}>
            <span className="n">{s.n}</span>
            <button className="grow" onClick={() => { closeSheet(); goToBlock(s.id); }}><b>{s.head || `Untitled ${W.one}`}</b>{t ? <small>timed {clock(t)} · <u role="button" onClick={(e) => { e.stopPropagation(); clearTimed(s.id); }}>forget</u></small> : null}</button>
            <span className="t">{clock(s.seconds)}</span>
            <button className="btn sm" onClick={() => watchStart(s.id)} aria-label={s.n ? `Time ${W.one} ${s.n}` : `Time ${s.head}`}>Time</button>
          </div>
        );
      })}
    </Sheet>
  );
}

// ---------- continuity radar ----------
function Radar() {
  const blocks = useApp((s) => s.blocks);
  const P = profileOf(useApp((s) => s.script?.format)), W = wordsOf(P);
  const r = useMemo(() => {
    const all = radar(blocks, !!P.letters), nobody = (name: string) => P.id === 'comic' && /^(CAPTION|SFX|TITLE)\b/.test(name);
    // Only headings written INT. or EXT. say a time of day; a caption and a sound are nobody to introduce.
    return { ...all, warnings: all.warnings.filter((w) => (P.intExt || w.kind !== 'time') && !(w.kind === 'intro' && nobody(w.text))).map((w) => ({ ...w, text: w.text.replace('from scene', `from ${W.one}`) })), firsts: all.firsts.filter((f) => !nobody(f.name)) };
  }, [blocks, P, W.one]);
  const go = (id: string) => { closeSheet(); goToBlock(id); };
  return (
    <Sheet title="Continuity">
      <p className="hint">Read from the script as it stands. It only points; nothing is changed.</p>
      <div className="lbl">May not add up ({r.warnings.length})</div>
      {r.warnings.length === 0 && <p className="hint" data-testid="radar-clean">Nothing stands out.</p>}
      <div data-testid="radar-warnings">{r.warnings.map((w, i) => <button key={i} className="row warn" onClick={() => go(w.blockId)}><span className="grow"><b>{w.text}</b></span></button>)}</div>
      <div className="lbl">Set-ups and callbacks</div>
      {r.tags.length === 0 && <p className="hint">Write a tag such as #lighter in a note where a thing is set up, and again where it pays off. The radar follows it here.</p>}
      {r.tags.map((t) => (
        <div key={t.tag} className="trow wrap"><span className="grow"><b>#{t.tag}</b></span>{t.uses.map((u, i) => <button key={i} className="tag link" onClick={() => go(u.blockId)}>{W.One} {u.n || '–'}</button>)}</div>
      ))}
      {(P.intExt || r.storyDays > 1) && <><div className="lbl">The days · {r.storyDays} {r.storyDays === 1 ? 'day' : 'days'} of story</div>
      {r.days.map((d) => (
        <button key={d.sceneId} className={`row${d.newDay ? ' newday' : ''}`} onClick={() => go(d.blockId)}><span className="n">{d.n}</span><span className="grow"><b>Day {d.day} · {d.time}</b>{d.newDay && <small>a new day starts here</small>}</span></button>
      ))}</>}
      <div className="lbl">First appearances</div>
      {r.firsts.map((f) => (
        <button key={f.name} className="row" onClick={() => go(f.blockId)}><span className="n">{f.n}</span><span className="grow"><b>{f.name}</b><small>{f.lines} {f.lines === 1 ? 'speech' : 'speeches'}{f.introduced ? '' : ' · not named in the action'}</small></span></button>
      ))}
    </Sheet>
  );
}

// ---------- scratchpad ----------
export function ScratchList({ compact }: { compact?: boolean }) {
  const notes = useApp((s) => s.scratch);
  const sketches = useApp((s) => s.sketches);
  const [text, setText] = useState('');
  const ids = notes.map((n) => n.sketchId).join(',');
  useEffect(() => { void loadSketches(ids.split(',')); }, [ids]);
  const add = () => { if (text.trim()) { void addScratch(text); setText(''); } };
  const draw = async () => { const id = await addScratch(text); setText(''); openSheet('ink', inkArg({ kind: 'scratch', noteId: id })); };
  const book = useApp((s) => s.script?.format === 'book');
  return (
    <div className="scratch" data-testid="scratch">
      <textarea rows={compact ? 2 : 3} value={text} placeholder="An idea, a line, a thing overheard…" onChange={(e) => setText(e.target.value)} data-testid="scratch-new" aria-label="New note" />
      <div className="btns">
        <button className="btn primary" disabled={!text.trim()} onClick={add} data-act="scratch-add">Keep it</button>
        <button className="btn" onClick={() => void draw()} data-act="scratch-draw">Write it by hand</button>
      </div>
      {notes.length === 0 && <p className="hint">Nothing here yet. Notes stay on this device and are not part of any script or book.</p>}
      {notes.map((n) => {
        const sk = n.sketchId ? sketches[n.sketchId] : undefined;
        return (
          <div key={n.id} className="note" data-note={n.id}>
            {sk && <button className="frame" onClick={() => openSheet('ink', inkArg({ kind: 'scratch', noteId: n.id }))} aria-label="Open the drawing"><InkThumb strokes={sk.strokes} w={sk.w} h={sk.h} /></button>}
            <textarea key={n.id + n.rev} rows={Math.min(6, Math.max(1, Math.ceil(n.text.length / 38)))} defaultValue={n.text} placeholder={sk ? 'Add words to the drawing' : ''} onBlur={(e) => void editScratch(n.id, e.target.value)} aria-label="Note" />
            <div className="btns">
              {!sk && <button className="btn sm" onClick={() => openSheet('ink', inkArg({ kind: 'scratch', noteId: n.id }))}>Draw</button>}
              <button className="btn sm" disabled={!n.text.trim()} onClick={() => scratchToScript(n.id)} data-act="scratch-use">Put in the {book ? 'book' : 'script'}</button>
              <button className="btn sm danger" onClick={() => void deleteScratch(n.id)} data-act="scratch-delete">Delete</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
function Scratch() {
  return <Sheet title="Scratchpad"><ScratchList /></Sheet>;
}

export function ToolSheets() {
  const sheet = useApp((s) => s.sheet);
  const arg = useApp((s) => s.sheetArg);
  const book = useApp((s) => s.script?.format === 'book');
  if (sheet === 'ink' && arg) return <Ink key={arg} arg={arg} />;
  if (sheet === 'shots' && arg) return <Shots key={arg} sceneId={arg} />;
  if (sheet === 'read') return book ? <BookRead /> : <Read />;
  if (sheet === 'dictate') return <Dictate />;
  if (sheet === 'timing') return <Timing />;
  if (sheet === 'radar') return <Radar />;
  if (sheet === 'scratch') return <Scratch />;
  return null;
}
