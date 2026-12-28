// The small pictures in the strip of steps (SceneEditor.jsx): each step's own frame of the flat slate, all of them cut from
// one drawing of it. A step in 3D gets a picture of its scene once it has been on screen (livePresenter.mjs scene.picture).
import { slatePng } from '../../common/slatePicture.mjs'
import { settledView } from './presentationCamera.mjs'

export const THUMB = Object.freeze({ width: 236, height: 132 })
const MOST = 2600
const idle = () => new Promise((go) => { if (globalThis.requestIdleCallback) requestIdleCallback(() => go(), { timeout: 400 }); else setTimeout(go, 30) })

/** Which steps are cut from one drawing, and which get one of their own: small on a big slate, or without some of its notes. */
export function thumbPlan(steps) {
  const views = steps.map((step) => (step.box && !step.deep ? settledView(step, { aspect: THUMB.width / THUMB.height }) : null))
  const plain = views.flatMap((view, k) => (view && !steps[k].hide?.length ? [k] : []))
  const boxes = plain.map((k) => views[k].bounds)
  const [left, top] = ['x', 'y'].map((name) => Math.min(...boxes.map((box) => box[name])))
  const frame = { x: left, y: top, width: Math.max(...boxes.map((box) => box.x + box.width)) - left, height: Math.max(...boxes.map((box) => box.y + box.height)) - top }
  const scale = Math.min(MOST / Math.max(frame.width, frame.height), Math.max(...plain.map((k) => THUMB.width / views[k].width)))
  const shared = new Set(plain.filter((k) => views[k].width * scale >= THUMB.width * 0.6))
  return { views, frame, scale, shared }
}

/** draw(index, dataUrl) for each step as it is ready. → a function that stops it. */
export function flatThumbs({ engine, steps, draw }) {
  let on = true
  const nodes = engine?.nodes?.allNodes ?? []
  const pictureOf = async (frame, scale, these) => {
    const blob = await slatePng(engine, { frame, scale, asBinary: true, ...(these && { nodes: these }) })
    return blob?.size ? createImageBitmap(blob) : null
  }
  const cut = (picture, frame, scale, view) => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, THUMB)
    const ink = canvas.getContext('2d')
    const k = THUMB.width / view.width
    ink.translate(THUMB.width / 2, THUMB.height / 2)
    ink.rotate((view.roll * Math.PI) / 180)
    ink.scale(k, k)
    ink.translate(-(view.x + view.width / 2), -(view.y + view.height / 2))
    ink.drawImage(picture, frame.x, frame.y, picture.width / scale, picture.height / scale)
    return canvas.toDataURL('image/webp', 0.85)
  }
  ;(async () => {
    const { views, frame, scale, shared } = thumbPlan(steps)
    await idle()
    if (shared.size && on) {
      const all = await pictureOf(frame, scale)
      for (const k of shared) { if (!on) break; if (all) draw(k, cut(all, frame, scale, views[k])); await idle() }
      all?.close?.()
    }
    for (const [k, view] of views.entries()) {
      if (!on) return
      if (!view || shared.has(k)) continue
      const hidden = new Set((steps[k].hide || []).map(String))
      const own = THUMB.width / view.bounds.width
      const one = await pictureOf(view.bounds, own, hidden.size ? nodes.filter((node) => !hidden.has(String(node.id))) : null)
      if (one && on) draw(k, cut(one, view.bounds, own, view))
      one?.close?.()
      await idle()
    }
  })().catch((error) => console.error('The steps could not be pictured:', error))
  return () => { on = false }
}

/** The colors a scene may have behind it: the slate's own and its notes', then a few that go with most. */
const USUAL = ['#fffef8', '#dce6d2', '#bfddeb', '#f2c9b8', '#2b8d9c', '#1f4a8c', '#24331f', '#10162e']
const HEX = /^#[0-9a-f]{6}$/i
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const far = (a, b) => rgb(a).reduce((sum, v, k) => sum + Math.abs(v - rgb(b)[k]), 0)
const lum = (hex) => { const [r, g, b] = rgb(hex); return 0.3 * r + 0.59 * g + 0.11 * b }
export function spaceColors(slate) {
  const uses = new Map()
  for (const node of slate?.nodes || []) { const color = String((node.options ?? node).backgroundColor || '').toLowerCase(); if (HEX.test(color)) uses.set(color, (uses.get(color) || 0) + 1) }
  const own = [slate?.options?.containerStyle?.backgroundColor, ...[...uses].sort((a, b) => b[1] - a[1]).map(([color]) => color)].filter((color) => HEX.test(color || '')).slice(0, 5)
  const out = []
  // two that look the same are one
  for (const color of [...own, ...USUAL]) if (out.length < 8 && out.every((other) => far(other, color) > 48)) out.push(color.toLowerCase())
  return out.sort((a, b) => lum(b) - lum(a))
}
/** Four gradients made of them: from light to dark, each of two neighbors that differ enough to be one. */
export const spaceGradients = (colors) => [[0, 2], [1, 3], [4, 6], [5, 7]].map(([a, b]) => ({ type: 'linear', angle: 180, colors: [colors[a] ?? colors[0], colors[b] ?? colors.at(-1)] }))
