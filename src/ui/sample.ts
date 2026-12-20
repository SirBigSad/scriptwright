// The script a new writer sees first. Original to Scriptwright.
import { makeBlock as B, newScript, uid } from '../model/ast';
import type { Script } from '../model/ast';

export function sampleScript(): Script {
  const g = uid();
  const s = newScript('The Lamplighter', [
    B('scene', 'EXT. HILL STREET - DUSK'),
    B('action', 'A steep street of shuttered shops. One gas lamp after another stands dark. NELL OKAFOR, 60s, climbs with a long brass pole over her shoulder.'),
    B('action', 'She stops under the first lamp, reaches up, and it catches. Warm light spills onto the cobbles.'),
    B('character', 'NELL'),
    B('paren', '(to the lamp)'),
    B('dialogue', 'There you are.'),
    B('action', 'A BOY, 10, watches from a doorway with a paper bag of chestnuts.'),
    B('character', 'BOY'),
    B('dialogue', 'Why do you still do it? They have the electric ones down the hill.'),
    B('character', 'NELL'),
    B('dialogue', 'Down the hill they have a switch. Up here they have me.'),
    B('action', 'She moves to the next lamp. The boy follows, three steps behind.'),
    B('character', 'BOY', { dualGroup: g, dualSide: 'L' }),
    B('dialogue', 'Can I try?', { dualGroup: g, dualSide: 'L' }),
    B('character', 'NELL', { dualGroup: g, dualSide: 'R' }),
    B('dialogue', 'You can carry.', { dualGroup: g, dualSide: 'R' }),
    B('action', 'She hands him the pole. It is much heavier than he expected.'),
    B('transition', 'CUT TO:'),
    B('scene', 'INT. NELL\'S KITCHEN - NIGHT'),
    B('action', 'A small room lit by a single lamp of the same kind. The pole leans by the door. The boy\'s chestnut bag sits empty on the table.'),
    B('note', 'This is your sample script. Type anywhere to change it, or open the menu to start a new one.'),
  ]);
  s.titlePage.author = '';
  return s;
}
