// A pen seen once stays seen while the app is open, on every canvas: from then on only the pen
// draws, so a hand resting on the glass leaves no mark (see mayDraw in ink.ts).
let seen = false;
export const penSeen = (): boolean => seen;
/** Told about every press: answers whether this is the first pen. */
export function sawPointer(pointerType: string): boolean {
  if (pointerType !== 'pen' || seen) return false;
  seen = true;
  return true;
}
