// The quiet tip on an empty line: what belongs there, in this format, just after what was written.
// One short line each, about the writing, never about keys (a phone has no Tab). Pure.
import type { Block, BlockType } from './ast';
import type { FormatId, Profile } from './formats';

type Kind = 'scene' | 'action' | 'character' | 'paren' | 'dialogue' | 'transition' | 'shot' | 'section';
/** `first`: for the first line of its kind in the script, when the writer is just starting. */
type Tips = Partial<Record<Kind, string | { first: string; then: string }>>;

const TIPS: Record<FormatId, Tips> = {
  screenplay: {
    scene: { first: 'INT. or EXT., the place - DAY', then: 'INT. PLACE - NIGHT' },
    action: { first: 'What we see and hear, now', then: 'Only what the camera can see' },
    character: 'Who speaks', paren: '(only if it could be misread)', dialogue: 'What they say', transition: 'CUT TO: (rarely needed)', shot: 'CLOSE ON the thing that matters',
  },
  stage: {
    section: 'Act One', scene: 'Where and when, or leave it empty',
    action: { first: 'Who is on stage as the lights rise', then: 'What the audience sees them do' },
    character: 'Who speaks', paren: '(quietly) or (to SAM)', dialogue: 'What they say', transition: 'BLACKOUT. or LIGHTS FADE.', shot: 'SETTING: a room, in one breath',
  },
  sitcom: {
    section: 'Cold Open, Act One, Tag', scene: { first: 'INT. THE MAIN SET - DAY', then: 'INT. PLACE - DAY' },
    action: { first: 'NAME ENTERS. She has a problem', then: 'What the audience in the room sees' },
    character: 'Who speaks', paren: '(HOW, IN A WORD OR TWO)', dialogue: 'Short, and end on the funny word', transition: 'CUT TO:', shot: 'ANGLE ON',
  },
  radio: {
    section: 'Part One', scene: 'Where are we? It is heard, not seen',
    action: 'A note for the actors or the studio', character: 'Who speaks', paren: '(off), (close) or (fading)',
    dialogue: 'What they say: name the unseen', transition: 'FADE OUT.', shot: { first: 'SOUND: one clear noise, how, where', then: 'SOUND: or MUSIC: then what we hear' },
  },
  comic: {
    section: 'Chapter One', scene: 'Counted for you, or type Spread', shot: 'Counted for you: go on below',
    action: 'What the artist draws: one moment', character: 'NAME, CAPTION or SFX', paren: '(thought), (whisper), (off)', dialogue: 'The lettering: keep it short', transition: 'TO BE CONTINUED.',
  },
  game: {
    section: 'Chapter One', scene: { first: 'Where the story starts: The harbour', then: 'A name you will know it by' },
    action: { first: 'What the player sees and hears', then: 'What happens. Enter again: a choice' },
    character: 'Who speaks', paren: '(how it is said)', dialogue: 'What they say, short',
    shot: { first: 'What the player can do: Knock', then: 'Another thing the player can do' }, transition: 'Press Leads to, and pick the scene',
  },
  book: {
    section: 'Part One, or a name', scene: 'A title, or leave it empty',
    action: { first: 'Begin.', then: 'Go on' },
    character: 'A line in the middle', paren: 'A line of a poem or a song', dialogue: 'A letter, a quotation, a diary', shot: 'A heading inside the chapter',
  },
};

/** The tip for block i, or null when it is not empty or has nothing to say. */
export function hintFor(P: Profile, blocks: readonly Block[], i: number): string | null {
  const b = blocks[i];
  if (!b || b.text) return null;
  const tip = (TIPS[P.id] as Partial<Record<BlockType, Tips[Kind]>>)[b.type];
  if (!tip) return null;
  if (typeof tip === 'string') return tip;
  return blocks.some((x, k) => k !== i && x.type === b.type && x.text.trim()) ? tip.then : tip.first;
}
