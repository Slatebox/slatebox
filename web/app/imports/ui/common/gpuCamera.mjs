// The composited camera for slates that are only looked at (owner 2026-12-07: "GPU transform? love it"): the engine's
// gpuCamera moves the whole view as one GPU layer while it flies or a person pans or zooms, and draws it again once it
// settles, so a camera move costs no layout or paint of the slate (course-perf 2026-12-07: gpt-from-scratch flights at
// 19-31 fps at 4x CPU, each frame a whole-SVG relayout). Which slates: the live presenter (Present, a course, the
// library's live slate), a view-only canvas (a view-only link, the full view) and, since 2026-12-25 (request 41: a fast
// pan and zoom everywhere, on old devices too), the editor (`editor`, below).
//
// It moves the <svg> into its layer: attach it before the slate loads and before the host pins the view cull.
//
// The editor works on a slate that is already there, so for it (`editor: true`):
// - nothing is fetched until a pointer, a wheel or a finger is on the canvas: opening a slate costs what it did;
// - the <svg> is moved only while nobody types in it, holds a note or has a finger on it (moving it would drop those);
// - a press anywhere or a key ends the move first, so a drag, a line, a handle, a menu or 3D always starts on a slate
//   that is drawn where it is shown;
// - a browser that cannot say where a drawing stands inside a moved layer keeps the camera it had (layerCounts).

/** The localStorage key that turns it off ('0') or on ('1') in this browser (on by default). */
export const GPU_CAMERA_KEY = 'slatebox:gpuCamera'

/** Whether the composited camera is on: this browser's switch (GPU_CAMERA_KEY), else on. Never throws. */
export function gpuCameraOn({ storage = null } = {}) {
  let local = null
  try { local = (typeof storage === 'function' ? storage() : storage)?.getItem?.(GPU_CAMERA_KEY) ?? null } catch { local = null }
  return local !== '0'
}

/** Resolves at the first pointer, wheel or finger on `el`, or when `signal` ends the wait. */
const firstTouched = (el, signal) => new Promise((done) => {
  const kinds = ['pointermove', 'pointerdown', 'wheel', 'touchstart'], options = { capture: true, passive: true }
  const come = () => { for (const kind of kinds) el.removeEventListener(kind, come, options); done() }
  for (const kind of kinds) el.addEventListener(kind, come, options)
  signal?.addEventListener('abort', come, { once: true })
})

/** Whether `slate` moves as one layer now: its viewBox then stands still during a move, and settles after it. */
export const movesAsLayer = (slate) => Boolean(slate?.__gpuCamera)

/** Whether somebody types in the <svg>, holds anything on it or has a finger there. */
const inHand = (svg) => {
  const at = svg.ownerDocument.activeElement
  return svg.matches(':active') || (at !== svg && svg.contains(at))
}
/** Resolves when nobody does. */
const handsOff = (svg, signal) => new Promise((done) => {
  const look = () => {
    if (signal?.aborted || !inHand(svg)) done()
    else setTimeout(look, 250)
  }
  look()
})

/**
 * Whether this browser counts a moved layer in when it says where a drawing stands (getScreenCTM): what the bar over a
 * note, a line's end and other people's pointers go by while the view moves. One that does not keeps the plain camera.
 */
function layerCounts(doc) {
  const layer = doc.createElement('div'), svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  layer.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;visibility:hidden;transform-origin:0 0;transform:translate3d(16px,0,0) scale(2)'
  svg.style.cssText = 'display:block;width:8px;height:8px'
  svg.setAttribute('viewBox', '0 0 8 8')
  layer.append(svg)
  doc.body.append(layer)
  const m = svg.getScreenCTM()
  layer.remove()
  return Boolean(m) && Math.abs(m.a - 2) < 0.01 && Math.abs(m.e - 16) < 0.01
}

/** How long the layer stands still before it is drawn sharp here (the engine does it after 120 ms, unless it still waits for a hand). */
const AT_REST_MS = 300

/**
 * The camera as an editor has it: a press anywhere or a key first draws the slate where it is shown (window, capture:
 * before anybody else hears it), and the zoom control's percentage, which goes by the viewBox, follows the layer too.
 * The shadows stay: a layer moves with them as it is, and the engine's setting them aside looked through every note at
 * every step (a tenth of the time of a move on 1,500 notes) and had the whole layer painted again, twice.
 * A note that passes under a resting pointer shows no line dots (the engine's _moving, as while a note is carried across
 * it): drawn on one note after another they took nearly half of a wheel pan there. At rest the note under it has them.
 * A view that rests with nothing held is drawn sharp also when the end of a press never came (let go outside the window),
 * which the engine's own settle waits for.
 */
function inEditor(slate, camera, svg) {
  const win = svg.ownerDocument.defaultView, kinds = ['pointerdown', 'keydown'], first = { capture: true }
  // (each finger, pen and mouse by its own id: one finger lifted, or the mouse passing by, says nothing of the others)
  const held = new Map()
  let rest = 0
  const press = (event) => {
    // the first of its kind to come down: any other still counted is one whose end was never told
    if (event.isPrimary) for (const [id, kind] of held) if (kind === event.pointerType) held.delete(id)
    held.set(event.pointerId, event.pointerType)
  }
  const free = (event) => { held.delete(event.pointerId) }
  // (a move with no button is the end a press never told of; the window hears the blur of every field too, and that is none)
  const passes = (event) => { if (event.buttons === 0) free(event) }, left = (event) => { if (!event.target?.nodeType) held.clear() }
  const hand = [['pointerdown', press], ['pointerup', free], ['pointercancel', free], ['pointermove', passes], ['blur', left]]
  const rested = () => {
    if (slate._moving !== 'view') return
    slate._moving = null
    const under = slate._hoverNode
    if (under?.svgGroup?.node?.matches?.(':hover')) under.revealConnHandlesOnHover?.()
  }
  const follow = () => {
    clearTimeout(rest)
    if (!camera.moving()) { rested(); return }
    rest = setTimeout(() => { if (held.size) follow(); else settle() }, AT_REST_MS)
    slate._moving ??= 'view'
    slate.zoomSlider?.update?.()
  }
  const settle = () => { if (camera.moving()) { camera.settle(); follow() } }
  for (const kind of kinds) win.addEventListener(kind, settle, first)
  for (const [kind, hear] of hand) win.addEventListener(kind, hear, first)
  const moved = typeof win.MutationObserver === 'function' ? new win.MutationObserver(follow) : null
  moved?.observe(svg.parentNode, { attributes: true, attributeFilter: ['style'] })
  if (slate.panZoom) slate.panZoom.viewMoving = () => {}
  return { ...camera, destroy() {
    for (const kind of kinds) win.removeEventListener(kind, settle, first)
    for (const [kind, hear] of hand) win.removeEventListener(kind, hear, first)
    clearTimeout(rest)
    moved?.disconnect()
    if (slate.panZoom) delete slate.panZoom.viewMoving
    camera.destroy()
    rested()
  } }
}

/**
 * Attach the composited camera to `slate` (the engine, `facade.v2`). Resolves with its handle ({ moving, settle, stats,
 * destroy }), or null when it is off or the engine has none (the viewBox camera, as before). Never throws.
 * `editor`: a slate a person edits (above); `signal` ends the wait for a quiet moment.
 */
export async function composeCamera(slate, { storage = null, load = () => import('slateboxjs'), editor = false, signal = null } = {}) {
  const svg = slate?.canvas?.node
  if (!svg || !gpuCameraOn({ storage })) return null
  try {
    if (editor) await firstTouched(slate.element ?? svg, signal)
    if (signal?.aborted) return null
    const engine = await load()
    if (typeof engine?.gpuCamera !== 'function') return null
    if (!editor) return await engine.gpuCamera(slate)
    if (!layerCounts(svg.ownerDocument)) return null
    // (its code first, asked for with no slate: the quiet moment is then used at once)
    await engine.gpuCamera({})
    // (asked again right before the <svg> is moved: a press may have come since)
    do await handsOff(svg, signal); while (!signal?.aborted && inHand(svg))
    if (signal?.aborted) return null
    const at = svg.ownerDocument.activeElement, overflow = svg.style.overflow
    const camera = await engine.gpuCamera(slate)
    // What the layer needs of the <svg> is said in main.css (.sb-gpu-camera), so a drawing saved from here carries none of it.
    svg.removeAttribute('data-gpu-camera')
    svg.style.overflow = overflow
    if (at === svg) svg.focus?.({ preventScroll: true })
    return inEditor(slate, camera, svg)
  } catch {
    return null
  }
}
