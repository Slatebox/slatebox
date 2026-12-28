// Where a person last looked on a slate that opens at its beginning (common/first-view.mjs): kept in this browser from the
// moment they move the view themselves, so the slate opens there the next time and never puts them back at its start.
// One name with the last slates' boxes in it, no words; it goes with the session. scripts/first-view.test.mjs
const LAST_VIEW_KEY = 'slatebox:last-view'
const MOST = 40

const readAll = (storage) => { try { const rows = JSON.parse(storage?.getItem(LAST_VIEW_KEY) || '[]'); return Array.isArray(rows) ? rows.filter((row) => row && typeof row.id === 'string') : [] } catch { return [] } }
const here = () => { try { return globalThis.localStorage ?? null } catch { return null } }
const sound = (box) => [box?.x, box?.y, box?.width, box?.height].every(Number.isFinite) && box.width > 0 && box.height > 0

/** The box this person last looked at on this slate, and whether they have seen all of it (seen: they pressed for it); or null. */
export function lastView(shareId, storage = here()) {
  const row = readAll(storage).find(({ id }) => id === shareId)
  return sound(row) ? { x: row.x, y: row.y, width: row.width, height: row.height, seen: row.seen === true } : null
}

/** Remember it (view: { x, y, width, height } on the slate). A browser that keeps nothing opens at the beginning again. */
export function keepLastView(shareId, view, { seen = false, storage = here() } = {}) {
  if (!storage || typeof shareId !== 'string' || !sound(view)) return
  const [x, y, width, height] = [view.x, view.y, view.width, view.height].map((n) => Math.round(n * 10) / 10)
  try { storage.setItem(LAST_VIEW_KEY, JSON.stringify([{ id: shareId, x, y, width, height, ...(seen && { seen }) }, ...readAll(storage).filter(({ id }) => id !== shareId)].slice(0, MOST))) } catch { /* nothing is kept, then */ }
}
