// 3D in the page: a SolidEngine (slateboxjs/solid types.ts: build, check, write, picture, destroy) whose work is done in
// a worker, so a slate of any size never holds a frame. The worker and the mesh kernel are files of their own
// (public/solid, scripts/solid-files.mjs), asked for by the first call: a page that never opens 3D asks for neither.
// This file holds none of the engine; keep it so, and load the view (slateboxjs/solid/view) with a dynamic import.
import { SOLID_FILES } from '../common/solids/files.mjs'

/** The release this page came from is gone from the server, or the files did not arrive. */
export const SOLID_FILES_GONE = 'Slatebox was updated. Reload to open 3D.'
export const SOLID_TOO_LONG = 'This slate takes too long to work out in 3D. Simplify its longest outlines or artwork, or set those notes to stay flat.'
/** A build that takes longer than this is given up; the next call starts a new worker. */
export const SOLID_PATIENCE_MS = 60_000

const failure = (message, code) => Object.assign(new Error(message), { code })
/** An error from the worker, as itself: the engine's refusal is known by its name and has its issues. */
function rebuilt({ name, message, issues }) {
  if (/kernel did not load|Failed to fetch|NetworkError|Load failed/i.test(message)) return failure(SOLID_FILES_GONE, 'solid_files_gone')
  return Object.assign(new Error(message), { name: name || 'Error', ...(issues && { issues }) })
}

/**
 * → SolidEngine. A worker that dies or is given up is replaced at the next call, and what the view has drawn stays right:
 * the first build of the new one is a whole one, says which parts are gone, and its rev goes on counting up.
 */
export function createSolidEngine({ files = SOLID_FILES, WorkerClass = globalThis.Worker, patienceMs = SOLID_PATIENCE_MS } = {}) {
  let worker = null
  let ready = false
  let ids = 0
  let queue = []
  let ended = false
  const calls = new Map()
  // What the view has drawn, for the build after a worker was replaced.
  let drawn = new Set()
  let whole = false
  let revs = 0
  let last = 0
  let builds = 0

  function drop(error) {
    worker?.terminate()
    worker = null
    ready = false
    queue = []
    whole = true
    revs = last
    for (const { reject, timer } of calls.values()) { clearTimeout(timer); reject(error) }
    calls.clear()
  }

  function start() {
    try { worker = new WorkerClass(files.worker) } catch { throw failure(SOLID_FILES_GONE, 'solid_files_gone') }
    const mine = worker
    worker.onmessage = ({ data }) => {
      if (mine !== worker) return
      if (data.ready) {
        ready = true
        for (const message of queue.splice(0)) worker.postMessage(message)
        return
      }
      const call = calls.get(data.id)
      if (!call) return
      calls.delete(data.id)
      clearTimeout(call.timer)
      if (data.error) call.reject(rebuilt(data.error))
      else call.resolve(data.answer)
    }
    // Before it said it is ready its file did not load; after, it ran out of memory or broke.
    worker.onerror = (event) => {
      event?.preventDefault?.()
      if (mine === worker) drop(ready ? failure(SOLID_TOO_LONG, 'solid_too_long') : failure(SOLID_FILES_GONE, 'solid_files_gone'))
    }
  }

  const ask = (op, request) => new Promise((resolve, reject) => {
    if (ended) return reject(failure('3D is closed.', 'solid_closed'))
    try { if (!worker) start() } catch (error) { return reject(error) }
    // A slate on the canvas holds more than plain data; what is saved of it is what the engine reads.
    const message = { id: ++ids, op, request: JSON.parse(JSON.stringify(request)) }
    const timer = setTimeout(() => drop(failure(SOLID_TOO_LONG, 'solid_too_long')), patienceMs)
    calls.set(message.id, { resolve, reject, timer })
    if (ready) worker.postMessage(message)
    else queue.push(message)
  })

  return {
    /** How many builds were asked for, by anyone: a build with `changed` is told against the one before it, whoever asked for that. */
    get builds() { return builds },
    async build(request) {
      builds++
      const { changed, ...all } = request
      const again = whole || !changed
      const answer = await ask('build', again ? all : request)
      let removed = answer.removed
      if (again) {
        // The whole slate: what was drawn and is not in it is gone, whichever worker drew it.
        const now = new Set(answer.parts.map((part) => part.id))
        removed = [...drawn].filter((id) => !now.has(id))
        whole = false
        drawn = now
      } else {
        for (const part of answer.parts) drawn.add(part.id)
        for (const id of removed) drawn.delete(id)
      }
      last = answer.rev + revs
      return { ...answer, removed, rev: last }
    },
    check: (request) => ask('check', request),
    write: (request) => ask('write', request),
    picture: (request) => ask('picture', request),
    destroy() {
      drop(failure('3D is closed.', 'solid_closed'))
      ended = true
    },
  }
}
