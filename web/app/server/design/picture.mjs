// The true picture of a design, for the model that looks at it and for the code that measures it: the same notes a save
// makes, drawn by the server's own painter (common/slate-picture.mjs, the one exports use), never by a browser.
//
// A design draws several pictures, so they have a line of their own: one at a time on each server, a few waiting, so a
// person's exports and share cards never wait behind them. A line that is full says busy, and the run goes on without
// that look.
import { slateSvg } from '../common/slate-export-svg.mjs'
import { slatePicture } from '../common/slate-picture.mjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { isRasterImage } from '../common/upload-kinds.mjs'
import { slateOf } from './page.mjs'

export class PictureBusy extends Error {
  constructor() {
    super('The server is drawing other pictures.')
    this.name = 'PictureBusy'
    this.code = 'busy'
  }
}

export function createLine({ running = 1, waiting = 12, waitMs = 5000 } = {}) {
  let now = 0
  const queue = []
  const next = () => { const go = queue.shift(); if (go) go(); else now -= 1 }
  return async function inLine(work) {
    if (now < running) now += 1
    else {
      if (queue.length >= waiting) throw new PictureBusy()
      await new Promise((resolve, reject) => {
        const go = () => { clearTimeout(timer); resolve() }
        const timer = setTimeout(() => { queue.splice(queue.indexOf(go), 1); reject(new PictureBusy()) }, waitMs)
        queue.push(go)
      })
    }
    try { return await work() } finally { next() }
  }
}
const line = createLine()

/** Notes as a picture ready to draw: → draw({ width, hide, frame }) → PNG bytes. Notes are read once. */
export async function pictureOf(notes, page, { render = renderSvgToPng, inLine = line } = {}) {
  const picture = await slatePicture(slateOf(notes))
  if (picture.warnings?.some((warning) => /left out/.test(warning) && !/hadow/.test(warning))) throw new Error(picture.warnings[0])
  return async function draw({ width, hide = [], frame = null } = {}) {
    const box = frame ?? { x: 0, y: 0, width: page.width, height: page.height }
    const w = Math.round(width), h = Math.max(1, Math.round((width * box.height) / box.width))
    const svg = slateSvg(picture, { frame: box, width: w, height: h, hide })
    try {
      const { png } = await inLine(() => render(svg, { density: 72, timeoutMs: 8000, waitMs: 5000, maxInputBytes: 8 * 1024 * 1024 }))
      return png
    } catch (error) {
      if (error?.code === 'busy') throw new PictureBusy()
      throw error
    }
  }
}

/** A PNG's pixels: { data (RGB), width, height }. */
export async function pixelsOf(png) {
  if (!isRasterImage(png)) throw new Error('Not a picture.')
  const { data: seen, width, height } = await drawPicture(png, { as: 'raw', maxMadeBytes: 64 * 1024 * 1024 })
  const data = Buffer.allocUnsafe(width * height * 3)
  for (let from = 0, to = 0; to < data.length; from += 4, to += 3) { data[to] = seen[from]; data[to + 1] = seen[from + 1]; data[to + 2] = seen[from + 2] }
  return { data, width, height }
}
