// 3D in the page's own worker: the engine's solids (slateboxjs/solid) answering messages, so working a slate out never
// holds a frame. scripts/solid-files.mjs bundles this into public/solid/worker.<hash>.js, one file; the mesh kernel beside
// it (MANIFOLD) is fetched only by the first shape that needs it. imports/api/client/solidEngine.mjs is the other end.
import { loadKernel, solidEngine } from 'slateboxjs/solid'

/* global MANIFOLD */
const engine = solidEngine({ kernel: () => loadKernel(new URL(MANIFOLD, self.location.href).href) })
const ANSWERS = ['build', 'check', 'write', 'picture']

self.onmessage = async ({ data }) => {
  const { id, op, request } = data
  try {
    if (!ANSWERS.includes(op)) throw new Error(`3D does not know ${op}.`)
    self.postMessage({ id, answer: await engine[op](request) })
  } catch (error) {
    // An error loses its own fields on the way out of a worker, so they are sent as they are.
    self.postMessage({ id, error: { name: error?.name, message: String(error?.message ?? error), ...(Array.isArray(error?.issues) && { issues: error.issues }) } })
  }
}
self.postMessage({ ready: true })
