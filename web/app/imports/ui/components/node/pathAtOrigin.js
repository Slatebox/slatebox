import { Slatebox } from 'slateboxjs'

/**
 * A note's outline moved to its own origin. The engine fits a path's own box to the note, so
 * only its shape matters: a path stored in canvas coordinates (around 10000) sent every reader
 * of its bounds (the sibling's line, its preview, the bird's-eye view, animations, exports read
 * from the database) thousands of pixels astray. Every writer stores outlines through this.
 */
/**
 * Whether a path really draws something: a segment past its first move, every number a number, some width or height.
 * An icon search that found nothing gives an empty path or a lone move ('M0,0' once stored), which draws no icon.
 */
export function drawsSomething(path) {
  if (typeof path !== 'string' || /nan|infinity/i.test(path)) return false
  if (!/[LHVCSQTAZ]/i.test(path.trim().replace(/^[Mm][^A-Za-z]*/, ''))) return false
  const box = Slatebox.utils.getBBox({ path })
  return [box?.x, box?.y, box?.width, box?.height].every(Number.isFinite) && (box.width > 0 || box.height > 0)
}

export default function pathAtOrigin(path) {
  if (typeof path !== 'string' || !path) return path
  const box = Slatebox.utils.getBBox({ path })
  if (![box?.x, box?.y].every(Number.isFinite) || (box.x === 0 && box.y === 0)) return path
  return Slatebox.utils._transformPath(path, `T${-box.x},${-box.y}`)
}
