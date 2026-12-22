// The page worker: reads pages, robots.txt and attached files apart from the app's own thread (page-pool.mjs starts it).
// This file is the source; scripts/page-worker.mjs bundles it with what it imports into private/page-reader/worker.cjs,
// which is what the server runs: a worker cannot import from Meteor's own bundle. It fetches nothing and opens nothing.
import { parentPort } from 'node:worker_threads'
import { PAGE_TASKS } from './page-tasks.mjs'

parentPort.on('message', ({ id, task, input }) => {
  let reply
  try {
    reply = { id, ok: true, value: PAGE_TASKS[task](input) }
  } catch (error) {
    reply = { id, ok: false, message: String(error?.message || error).slice(0, 300) }
  }
  parentPort.postMessage(reply)
})
parentPort.postMessage({ ready: true })
