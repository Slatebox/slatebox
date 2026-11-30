// "Attach a picture of this slate" in Send feedback: the open canvas (pages/Canvas.jsx) registers how to
// draw itself while it is open, and the dialog asks for a picture only when the person ticks the box.
// The picture stays private: it goes with the feedback only, never to a cloud link (utils.getCloudLink
// makes a public address, so it is never used here). It is a JPEG, at most MAX_SIDE pixels on its long
// side and LIMITS.shotBytes bytes.
import { LIMITS } from '../../../api/common/feedback.mjs'

export const MAX_SIDE = 1600
export const QUALITY = 0.8
let draw = null

/** pages/Canvas.jsx: register the slate's own drawing (() => Promise<a PNG: a data URL or its base64>). → unregister */
export function registerCapture(fn) {
  draw = fn
  return () => { if (draw === fn) draw = null }
}

/** Whether a slate is open to draw (the dialog shows the checkbox only then). */
export const canCapture = () => typeof draw === 'function'

/** The size a picture is drawn at: its long side at most MAX_SIDE. */
export function fitSize(width, height, max = MAX_SIDE) {
  const w = Math.max(1, Math.round(width) || 1)
  const h = Math.max(1, Math.round(height) || 1)
  const scale = Math.min(1, max / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

const bytesOfDataUrl = (url) => {
  const data = String(url).split(',')[1] || ''
  return Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image()
  image.onload = () => resolve(image)
  image.onerror = () => reject(new Error('The slate could not be drawn.'))
  image.src = src
})

/**
 * The drawing as a data URL. The engine's png({ base64: true }) answers the base64 part only (no
 * "data:image/png;base64," head); a full data URL is kept as it is; anything else (an empty slate
 * answers '') is null.
 */
export function asDataUrl(png) {
  if (typeof png !== 'string' || !png) return null
  if (png.startsWith('data:image/')) return png
  return /^[A-Za-z0-9+/]+={0,2}$/.test(png) ? `data:image/png;base64,${png}` : null
}

/**
 * A picture of the open slate: { type: 'image/jpeg', data (base64), url (a data URL to preview) }, or
 * null when no slate is open. Drawn smaller until it fits LIMITS.shotBytes.
 */
export async function captureSlate() {
  if (!canCapture()) return null
  const png = asDataUrl(await draw())
  if (!png) return null
  const image = await loadImage(png)
  let size = fitSize(image.naturalWidth || image.width, image.naturalHeight || image.height)
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    // a JPEG has no transparency: the slate's clear background becomes white
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(image, 0, 0, size.width, size.height)
    const url = canvas.toDataURL('image/jpeg', QUALITY)
    if (bytesOfDataUrl(url) <= LIMITS.shotBytes) return { type: 'image/jpeg', data: url.split(',')[1], url }
    size = fitSize(size.width, size.height, Math.round(Math.max(size.width, size.height) * 0.75))
  }
  return null
}
