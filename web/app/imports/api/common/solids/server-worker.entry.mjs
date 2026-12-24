// 3D on the server: one question about one slate, answered in a worker thread that then ends. scripts/solid-files.mjs
// bundles this into private/solid/worker.cjs, because a thread cannot import from Meteor's own bundle.
// server/common/solid-worker.mjs starts it, holds it to its time and memory, and says a refusal in words.
//
// workerData: { wasm: the kernel's path, memoryMb: what the kernel may grow to, fileBytes: the largest file handed back }
// message:    { op: 'check' | 'write' | 'picture', slate, options } → one answer:
//   { answer }                 what the engine gave; a picture also has the size and the check's issues
//   { issues }                 the engine refused, and says why
//   { tooLarge: bytes }        the file is past fileBytes
//   { failed, noteIds }        the engine broke; noteIds: the part it broke on, when one can be found
import { readFileSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import { isSolidRefusal, loadKernel, loadSolids, solidEngine } from 'slateboxjs/solid'

// The kernel's memory is not on the thread's heap, so the heap's limit does not hold it.
const grow = WebAssembly.Memory.prototype.grow
WebAssembly.Memory.prototype.grow = function (pages) {
  if (this.buffer.byteLength + pages * 65536 > workerData.memoryMb * 1048576) throw new RangeError('The 3D kernel is past its memory limit.')
  return grow.call(this, pages)
}

const engine = solidEngine({
  kernel: () => {
    const { buffer, byteOffset, byteLength } = readFileSync(workerData.wasm)
    return loadKernel(buffer.slice(byteOffset, byteOffset + byteLength))
  },
})

const work = {
  check: (request) => engine.check({ for: 'any', ...request }),
  write: (request) => engine.write(request),
  async picture({ slate, ids, space, ...options }) {
    const seen = await engine.check({ slate, ids, space, for: 'any' })
    return { ...(await engine.picture({ slate, ids, space, ...options })), size: seen.size, issues: seen.issues }
  },
}

/** The part the engine broke on: the first that breaks alone. The thread's time limit ends a long search. */
async function culprit(op, { slate, ids, space, ...options }) {
  const { resolveSolids } = await loadSolids()
  const { solids, cuts } = resolveSolids(slate, { ids, space })
  for (const solid of solids) {
    const own = [...solid.noteIds, ...cuts.filter((cut) => cut.solidIds.includes(solid.id)).map((cut) => cut.noteId)]
    try { await work[op]({ slate, ids: own, space, ...options }) } catch (error) { if (!isSolidRefusal(error)) return own }
  }
  return []
}

parentPort.once('message', async ({ op, slate, options }) => {
  const request = { slate, ...options }
  let answer
  try {
    const made = await work[op](request)
    answer = made.bytes?.length > workerData.fileBytes ? { tooLarge: made.bytes.length } : { answer: made }
  } catch (error) {
    if (isSolidRefusal(error)) answer = { issues: error.issues }
    else {
      const failed = String(error?.message ?? error).slice(0, 300)
      answer = { failed, noteIds: await culprit(op, request).catch(() => []) }
    }
  }
  parentPort.postMessage(answer)
})
