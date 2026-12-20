// Story templates: a set of beats with where each usually falls. The descriptions are Scriptwright's own.
import { makeBlock, now, uid } from '../model/ast';
import type { Beat, Block } from '../model/ast';

export interface TemplateBeat { title: string; hint: string; at: number }
export interface Template { id: string; name: string; about: string; acts: { title: string; at: number }[]; beats: TemplateBeat[] }

const T = (title: string, at: number, hint: string): TemplateBeat => ({ title, at, hint });

export const TEMPLATES: Template[] = [
  {
    id: 'cat', name: 'Save the Cat', about: '15 beats for a feature film.',
    acts: [{ title: 'Act One', at: 0 }, { title: 'Act Two', at: 0.2 }, { title: 'Act Three', at: 0.77 }],
    beats: [
      T('Opening Image', 0, 'One picture of the world before anything changes.'),
      T('Theme Stated', 0.05, 'Someone says, in passing, what the story is really about.'),
      T('Set-Up', 0.06, 'Who is here, what they want, and what is missing in their life.'),
      T('Catalyst', 0.1, 'The thing that happens and cannot be undone.'),
      T('Debate', 0.12, 'Should they go? The last doubt before the step.'),
      T('Break into Two', 0.2, 'They choose, and leave the old world behind.'),
      T('B Story', 0.22, 'A second thread, often a friendship or a love, that carries the theme.'),
      T('Fun and Games', 0.3, 'The promise of the idea: what people came to see.'),
      T('Midpoint', 0.5, 'A false win or a false loss. The stakes go up.'),
      T('Bad Guys Close In', 0.55, 'Pressure from outside and cracks inside.'),
      T('All Is Lost', 0.68, 'The worst moment. Something or someone is gone.'),
      T('Dark Night of the Soul', 0.7, 'They sit with it. Why go on?'),
      T('Break into Three', 0.77, 'The answer arrives, usually from the B story.'),
      T('Finale', 0.8, 'They act on what they learned and the world is put right or remade.'),
      T('Final Image', 0.99, 'The opening picture again, changed.'),
    ],
  },
  {
    id: 'circle', name: 'Story Circle', about: '8 steps, out and back again.',
    acts: [],
    beats: [
      T('You', 0, 'A character in a place they know.'),
      T('Need', 0.12, 'But they want something.'),
      T('Go', 0.25, 'They step into a place they do not know.'),
      T('Search', 0.37, 'They adapt to it, the hard way.'),
      T('Find', 0.5, 'They get what they wanted.'),
      T('Take', 0.62, 'And pay a heavy price for it.'),
      T('Return', 0.75, 'They go back to where they started.'),
      T('Change', 0.88, 'Changed by what happened.'),
    ],
  },
  {
    id: 'three', name: 'Classic 3-Act', about: 'Beginning, middle and end, with the turns between.',
    acts: [{ title: 'Act One', at: 0 }, { title: 'Act Two', at: 0.25 }, { title: 'Act Three', at: 0.75 }],
    beats: [
      T('Opening', 0, 'The world and the person at its centre.'),
      T('Inciting Incident', 0.1, 'What starts the trouble.'),
      T('First Turn', 0.25, 'No way back: the story proper begins.'),
      T('Rising Trouble', 0.35, 'Each try makes things harder.'),
      T('Midpoint', 0.5, 'Everything changes direction.'),
      T('Second Turn', 0.75, 'The lowest point, and the last plan.'),
      T('Climax', 0.88, 'The question of the story is answered.'),
      T('Resolution', 0.96, 'What life looks like now.'),
    ],
  },
  {
    id: 'half', name: 'Half-Hour Comedy', about: 'Cold open, three acts and a tag.',
    acts: [{ title: 'Cold Open', at: 0 }, { title: 'Act One', at: 0.08 }, { title: 'Act Two', at: 0.38 }, { title: 'Act Three', at: 0.72 }, { title: 'Tag', at: 0.94 }],
    beats: [
      T('Cold Open', 0, 'A quick laugh that may or may not start the story.'),
      T('The Problem', 0.1, 'What this episode is about lands on someone.'),
      T('The Plan', 0.25, 'A bad idea, eagerly taken up.'),
      T('It Gets Worse', 0.45, 'The plan meets the world.'),
      T('The Mess', 0.65, 'Everything collides at once.'),
      T('The Fix', 0.8, 'A way out, at some cost to pride.'),
      T('Tag', 0.95, 'One last joke after the story is over.'),
    ],
  },
];

export const template = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);

const COLORS = ['#C2664A', '#7C9A82', '#5E7285'];

/** The beat cards of a template, ready to put on the board. */
export function beatsFrom(t: Template): Beat[] {
  const act = (at: number) => { let k = 0; t.acts.forEach((a, i) => { if (at >= a.at) k = i; }); return k; };
  return t.beats.map((b) => ({ id: uid(), title: b.title, text: b.hint, at: b.at, color: COLORS[act(b.at) % COLORS.length], rev: 1, updatedAt: now() }));
}

/** For an empty script: the act lines of a template, each with an empty scene to start in. */
export function scaffold(t: Template): Block[] {
  const out: Block[] = [];
  for (const a of t.acts) out.push(makeBlock('section', a.title), makeBlock('scene', ''), makeBlock('action', ''));
  return out.length ? out : [makeBlock('scene', ''), makeBlock('action', '')];
}

/** True when there is nothing written yet. */
export const isEmptyScript = (blocks: readonly Block[]): boolean => blocks.every((b) => !b.text.trim());
