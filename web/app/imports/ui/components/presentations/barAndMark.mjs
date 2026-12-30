// The published player's bar and the "Made with Slatebox" mark (MadeWithSlatebox.jsx) share the foot of the screen and never the
// same place (2026-12-29: under a long title the bar ran beneath the mark, over "Create your own" and the last button). The bar
// stands in the middle. Where its buttons and a little of the title fit between the corners, the mark stays in its corner and the
// title gives way, down to NAME_LEAST; where they don't, the mark stands over the bar. Both are measured: what the bar holds and
// how long the mark is change from page to page (BasePresent.jsx looks again whenever one of them does).

/** The air between the two, and the least of a title that is still worth its room, in px. */
export const MARK_GAP = 12
export const NAME_LEAST = 140

/**
 * bar: { tools: the width of everything in it but the title, name: the title's own (0: none) }, mark: { width, edge: how far from
 * the side } → { most: the widest the bar may be, or null where the mark is no matter to it, over: the mark stands over the bar }.
 */
export function placesOf({ width, bar, mark }) {
  const most = Math.floor(width - 2 * (mark.width + mark.edge + MARK_GAP))
  return bar.tools + Math.min(bar.name, NAME_LEAST) <= most ? { most, over: false } : { most: null, over: true }
}

// A mark over the bar stays there on a screen of the same width: the bar has fewer buttons while it plays, and the mark would jump
// at every press of Play. (mark → that width)
const lifted = new WeakMap()
const px = (value) => Number.parseFloat(value) || 0
/** What the bar holds: neither number changes with the room the bar is given. */
function held(bar) {
  const name = bar.querySelector(':scope > .sb-presentation-name'), style = getComputedStyle(bar)
  const inside = [...bar.children].filter((el) => el !== name && getComputedStyle(el).position !== 'absolute' && el.offsetWidth > 0), named = name?.offsetWidth > 0
  const gaps = Math.max(0, inside.length + (named ? 1 : 0) - 1) * px(style.columnGap)
  return {
    tools: Math.ceil(inside.reduce((sum, el) => sum + el.getBoundingClientRect().width, gaps + px(style.paddingLeft) + px(style.paddingRight))),
    name: named ? Math.ceil(name.firstElementChild?.scrollWidth ?? 0) : 0,
  }
}

/** Puts the two in their places, now. stage: what the player draws on (the mark stands beside it in the page), bar: the player's, or null while it has none. */
export function keepApart(stage, bar) {
  const page = stage?.parentElement, mark = page?.querySelector(':scope > [data-made-with-chip]') ?? null
  // (one that plays by itself has only a Restart at its foot)
  const foot = bar ?? page?.querySelector(':scope > .footer-slide') ?? null
  if (!mark || !foot) { bar?.style.removeProperty('--sb-bar-most'); mark?.style.removeProperty('--sb-mark-foot'); return }
  const here = stage.getBoundingClientRect(), edge = here.right - mark.getBoundingClientRect().right
  const asked = placesOf({ width: here.width, bar: held(foot), mark: { width: Math.ceil(mark.offsetWidth), edge } })
  const over = asked.over || lifted.get(mark) === here.width, most = over ? null : asked.most
  if (over) lifted.set(mark, here.width); else lifted.delete(mark)
  if (most === null) foot.style.removeProperty('--sb-bar-most'); else foot.style.setProperty('--sb-bar-most', `${most}px`)
  // (where the bar stands, also while it slides in and out)
  const top = (foot.offsetParent?.getBoundingClientRect().top ?? 0) + foot.offsetTop
  mark.style.setProperty('--sb-mark-foot', `${over ? Math.ceil(here.bottom - top + MARK_GAP) : Math.round(edge)}px`)
  // a sheet that is open over the bar has the place over it to itself
  const sheet = foot.querySelector('[role="dialog"]')?.getBoundingClientRect(), at = sheet && mark.getBoundingClientRect()
  mark.style.visibility = sheet && at.left < sheet.right && at.top < sheet.bottom && at.right > sheet.left && at.bottom > sheet.top ? 'hidden' : ''
}
