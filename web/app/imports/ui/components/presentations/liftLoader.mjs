// What it takes to play the steps a presentation shows in 3D (docs/3d.md), on a server with 3D on (solidsHere). All a flat
// presentation ever loads of 3D is this file: the stage, the engine's view and its worker come with the first step in 3D
// that is about to be shown.

/** Whether this browser draws 3D with a graphics chip: with none, or one drawn in software, a talk stays flat. */
export function drawsSolids(doc = globalThis.document) {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|software|basic render/i.test(name)
  } catch {
    return false
  }
}

/** What the one who presents reads where 3D cannot be shown, by what a talk says went wrong. The talk goes on flat. */
export const flatWords = (code) => WORDS[code] || 'This browser can\'t show 3D here. The presentation plays in 2D.'
const WORDS = {
  load_failed: 'Could not open 3D. The presentation plays in 2D.',
  slow: '3D is too slow on this computer right now. The presentation plays in 2D. Press 3D to try again.',
  stuck: 'This step could not be shown in 3D just now. It plays in 2D. Press 3D to try again.',
}

export async function loadLift() {
  if (!drawsSolids()) throw new Error('no_webgl')
  // (its own small file, which a slate with the 3D button has already; the talk does not wait for it, nor for its failing)
  import('../solid/beside.mjs').then(({ engineBeside }) => engineBeside()).catch(() => {})
  const [{ mountLift }, { mountSolidView }, { createSolidEngine }] = await Promise.all([
    import('./liftStage.mjs'), import('slateboxjs/solid/view'), import('../../../api/client/solidEngine.mjs'),
  ])
  return { mountLift, mountView: mountSolidView, engine: createSolidEngine() }
}
