import { Slatebox } from 'slateboxjs'

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi

/**
 * A note's outline moved to its own origin. The engine fits a path's own box to the note, so
 * only its shape matters: a path stored in canvas coordinates (around 10000) sent every reader
 * of its bounds (the sibling's line, its preview, the bird's-eye view, animations, exports read
 * from the database) thousands of pixels astray. Every writer stores outlines through this.
 */
/**
 * Whether a path really draws something: a segment past its first move, every number a number, some width or height.
 * An icon search that found nothing gives an empty path or a lone move ('M0,0' once stored), which draws no icon.
 * Never throws: a text that is no path draws nothing.
 */
export function drawsSomething(path) {
  if (typeof path !== 'string' || /nan|infinity/i.test(path)) return false
  const own = path.trimStart()
  if (!/^m/i.test(own)) return false
  // Further numbers after a move are lines, without a letter of their own: 'M0 0 40 40 10 60'.
  const drawn = /[lhvcsqtaz]/i.test(own) || [...own.matchAll(/m([^a-df-z]*)/gi)].some(([, move]) => move.match(NUMBER)?.length > 3)
  if (!drawn) return false
  try {
    const box = Slatebox.utils.getBBox({ path: own })
    return [box?.x, box?.y, box?.width, box?.height].every(Number.isFinite) && (box.width > 0 || box.height > 0)
  } catch {
    return false // a text that is no path
  }
}

export default function pathAtOrigin(path) {
  if (typeof path !== 'string' || !path) return path
  // SVG allows spaces and line breaks before a path; the engine's reader throws on them, and none is stored.
  const own = path.trimStart()
  const box = Slatebox.utils.getBBox({ path: own })
  if (![box?.x, box?.y].every(Number.isFinite) || (box.x === 0 && box.y === 0)) return own
  return Slatebox.utils._transformPath(own, `T${-box.x},${-box.y}`)
}
