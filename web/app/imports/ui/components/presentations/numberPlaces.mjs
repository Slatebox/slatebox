// Where the numbers of the steps stand on the drawing while its boundaries show (PresentSlate.jsx): each at the corner of
// its own frame, and the next free place beside that where another number is already, so that every one can be pressed.

/** What one number takes on the drawing, with a little air around it. */
export const NUMBER_SIDE = 44
const crosses = (a, b, side) => Math.abs(a.x - b.x) < side && Math.abs(a.y - b.y) < side

/** corners: where each step's number would stand, in the order of the steps (null: it has none) → where each stands, none on another. */
export function numberPlaces(corners, side = NUMBER_SIDE) {
  const taken = []
  // (one number is in the way of four places at most, so among this many rings one is free)
  const rings = Math.ceil(Math.sqrt(corners.length)) + 1
  const around = []
  for (let right = -rings; right <= rings; right += 1) for (let down = -rings; down <= rings; down += 1) around.push({ right, down })
  // the nearest first; of two as near, the one to the right, then the one below
  around.sort((a, b) => Math.hypot(a.right, a.down) - Math.hypot(b.right, b.down) || b.right - a.right || b.down - a.down)
  return corners.map((corner) => {
    if (!corner) return null
    const place = around.map(({ right, down }) => ({ x: corner.x + right * side, y: corner.y + down * side })).find((spot) => !taken.some((other) => crosses(spot, other, side)))
    taken.push(place)
    return place
  })
}
