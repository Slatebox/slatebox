// Where a page's bar stands when the page runs past the foot of the canvas: the bar is wide, and there it would lie over the
// zoom, undo and add buttons. It moves sideways between them where it fits, else above them. Pure; boxes are { left, top, right, bottom }.
const GAP = 8, EDGE = 8
export function besideControls(place, { width, height }, canvas, controls) {
  const near = controls.filter((c) => c.top < place.top + height + EDGE && c.bottom > place.top - EDGE)
  const hit = (left, top) => controls.some((c) => left < c.right && left + width > c.left && top < c.bottom && top + height > c.top)
  if (!hit(place.left, place.top)) return {}
  const middle = place.left + width / 2
  const from = Math.max(canvas.left + EDGE, ...near.filter((c) => (c.left + c.right) / 2 < middle).map((c) => c.right + GAP))
  const to = Math.min(canvas.right - EDGE, ...near.filter((c) => (c.left + c.right) / 2 >= middle).map((c) => c.left - GAP))
  if (to - from >= width) return { left: Math.min(Math.max(place.left, from), to - width) }
  const top = Math.min(...near.map((c) => c.top)) - GAP - height
  return top >= canvas.top + EDGE ? { top } : {}
}
/**
 * Something on a page: its bar stands off the whole page, just above it, else just below, where there is that much room
 * (showPage.mjs leaves it); over the page only when there is none. page: { left, top, right, bottom } on the screen.
 */
export function offPage(place, { width, height }, canvas, page, room = 5) {
  if (!(place.left < page.right && place.left + width > page.left && place.top < page.bottom && place.top + height > page.top)) return {}
  if (page.top - height - 2 * room >= canvas.top) return { top: page.top - height - room }
  if (page.bottom + height + 2 * room <= canvas.bottom) return { top: page.bottom + room }
  return {}
}
/** Words of a page's own: every one of these notes lies on a page and holds words, not a picture or a drawing. options: the notes' options. */
export const wordsOnPage = (options) => options.length > 0 && options.every((o) => Boolean(o?.pageId) && !o.page && Boolean(String(o.text ?? '').trim()) && !o.image && !o.artwork)
/** The page (its options) that takes the most of what is on screen, or null when none takes a fifth of it. view: { x, y, width, height } of the slate. */
export function pageMostSeen(notes, view, least = 0.2) {
  const seen = (o) => { const x = o.x ?? o.xPos, y = o.y ?? o.yPos; return Math.max(0, Math.min(x + o.width, view.x + view.width) - Math.max(x, view.x)) * Math.max(0, Math.min(y + o.height, view.y + view.height) - Math.max(y, view.y)) }
  const most = notes.filter((o) => o?.page).map((o) => [seen(o), o]).sort((a, b) => b[0] - a[0])[0]
  return most && most[0] > 0 && most[0] >= view.width * view.height * least ? most[1] : null
}
