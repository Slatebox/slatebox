// The engine's worker is a file of its own, which the 3D stage asks for once it is here: on a slow network a second wait
// after the first. It is asked for beside the stage, and the browser has it by the time the worker is made.
import { SOLID_FILES } from '../../../api/common/solids/files.mjs'

let asked = null
/** Once a page. One that does not come is asked for again by the next call, and by the worker itself. */
export function engineBeside(get = globalThis.fetch) {
  asked ??= Promise.resolve(get(SOLID_FILES.worker)).then((response) => { if (!response.ok) throw new Error('not there'); return response.arrayBuffer() }).then(() => true).catch(() => { asked = null; return false })
  return asked
}
