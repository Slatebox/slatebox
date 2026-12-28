// An attached SVG as the picture of it: drawn by the app's own renderer (a process of its own, no scripts, nothing fetched), so
// neither the page, the agent nor the slate ever gets the file itself. Large enough to stay sharp where a logo is shown large.
import { pictureHeader } from '../common/picture-header.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'

export const DRAWN = Object.freeze({ side: 2000, least: 1200, density: 200, most: 2400, maxInputBytes: 5 * 1024 * 1024, timeoutMs: 8000, waitMs: 20_000 })

export async function drawSvg(bytes, { who, render = renderSvgToPng } = {}) {
  const { side, least, density, most, ...limits } = DRAWN
  const drawn = (at) => render(bytes, { who, density: at, resize: { width: side, height: side, fit: 'inside', withoutEnlargement: true }, ...limits })
  let made = await drawn(density)
  const long = Math.max(made.width, made.height)
  // an icon of 24 by 24 is drawn again, finer
  if (long < least) made = await drawn(Math.min(most, Math.ceil(density * side / Math.max(1, long))))
  const { width, height } = pictureHeader(made.png)
  return { bytes: made.png, width, height, type: 'image/png', ext: 'png' }
}
