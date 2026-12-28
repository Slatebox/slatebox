// A file's name where there is no room for all of it: cut in its middle, so its first letters and its ending are both there, with
// the dots right between the two ("service-li…tter.pdf"). CSS alone leaves up to a letter's width of air after its dots.
const TAIL = 8

/** name: the whole of it. room: px. wide(text): how wide a text is. → the name, or as much of it as fits. */
export function fitName(name, room, wide) {
  const letters = [...String(name)]
  if (!(room > 0) || letters.length <= TAIL + 2 || wide(name) <= room) return String(name)
  const tail = letters.slice(-TAIL).join('')
  let low = 1, high = letters.length - TAIL - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (wide(`${letters.slice(0, mid).join('')}…${tail}`) <= room) low = mid
    else high = mid - 1
  }
  return `${letters.slice(0, low).join('').trimEnd()}…${tail}`
}
