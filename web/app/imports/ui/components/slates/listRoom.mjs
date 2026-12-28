// The room the parts of a slate list took the last time it was open here, so the page keeps that room while they load and
// nothing below them moves: { mine: { tags, bar, forYou }, team: { tags, bar } }, heights in px. Of this browser; no words.
const KEY = 'slatebox:list-room'
const read = () => { try { return JSON.parse(window.localStorage.getItem(KEY)) || {} } catch { return {} } }

export function roomKept(list, part, otherwise = 0) {
  const kept = read()[list]?.[part]
  // (it is written into a style: a number, whatever is stored there)
  return Math.round(Number.isFinite(kept) && kept >= 0 && kept < 2000 ? kept : otherwise)
}

export function keepRoom(list, part, height) {
  const rooms = read()
  const now = Math.round(height)
  if (rooms[list]?.[part] === now) return
  try { window.localStorage.setItem(KEY, JSON.stringify({ ...rooms, [list]: { ...rooms[list], [part]: now } })) } catch { /* a browser that keeps nothing */ }
}
