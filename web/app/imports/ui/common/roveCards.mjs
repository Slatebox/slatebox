/** The card on the next row down (dir 1) or up (dir -1), nearest across. */
export function rowNeighbor(buttons, index, dir) {
  const me = buttons[index]
  if (!me) return index
  const place = buttons.map((button, i) => { const box = button?.getBoundingClientRect?.(); return { i, top: Math.round(box?.top ?? 0), left: box?.left ?? 0 } })
  const here = place[index]
  const beyond = place.filter((card) => (dir > 0 ? card.top > here.top + 4 : card.top < here.top - 4))
  if (!beyond.length) return index
  const top = dir > 0 ? Math.min(...beyond.map((card) => card.top)) : Math.max(...beyond.map((card) => card.top))
  return beyond.filter((card) => Math.abs(card.top - top) <= 4).reduce((best, card) => (Math.abs(card.left - here.left) < Math.abs(best.left - here.left) ? card : best)).i
}
/** Arrow keys, Home and End move between cards as they are laid out, a grid of any width; Tab reaches the grid once. */
export function roveCards(event, buttons, index, setActive) {
  const last = buttons.length - 1
  const next = { ArrowRight: () => index + 1, ArrowLeft: () => index - 1, ArrowDown: () => rowNeighbor(buttons, index, 1), ArrowUp: () => rowNeighbor(buttons, index, -1), Home: () => 0, End: () => last }[event.key]?.()
  if (next === undefined) return
  event.preventDefault()
  const to = Math.min(last, Math.max(0, next))
  setActive(to)
  buttons[to]?.focus()
}
