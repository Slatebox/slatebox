// The composited camera for slates that are only looked at (owner 2026-12-07: "GPU transform? love it"): the engine's
// gpuCamera moves the whole view as one GPU layer while it flies or a person pans or zooms, and draws it again once it
// settles, so a camera move costs no layout or paint of the slate (course-perf 2026-12-07: gpt-from-scratch flights at
// 19-31 fps at 4x CPU, each frame a whole-SVG relayout). Which slates: the live presenter (Present, a course, the
// library's live slate) and a view-only canvas (a view-only link, the full view). Never an editor.
//
// It moves the <svg> into its layer: attach it before the slate loads and before the host pins the view cull.

/** The localStorage key that turns it off ('0') or on ('1') in this browser (on by default). */
export const GPU_CAMERA_KEY = 'slatebox:gpuCamera'

/** Whether the composited camera is on: this browser's switch (GPU_CAMERA_KEY), else on. Never throws. */
export function gpuCameraOn({ storage = null } = {}) {
  let local = null
  try { local = (typeof storage === 'function' ? storage() : storage)?.getItem?.(GPU_CAMERA_KEY) ?? null } catch { local = null }
  return local !== '0'
}

/**
 * Attach the composited camera to `slate` (the engine, `facade.v2`). Resolves with its handle ({ moving, settle, stats,
 * destroy }), or null when it is off or the engine has none (the viewBox camera, as before). Never throws.
 */
export async function composeCamera(slate, { storage = null, load = () => import('slateboxjs') } = {}) {
  if (!slate?.canvas?.node || !gpuCameraOn({ storage })) return null
  try {
    const engine = await load()
    return typeof engine?.gpuCamera === 'function' ? await engine.gpuCamera(slate) : null
  } catch {
    return null
  }
}
