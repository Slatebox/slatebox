/* eslint-env worker */
/* eslint-disable no-restricted-globals */
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The app's code ahead of Edit on /draw (public/draw-link/code.js, made by scripts/draw-page.mjs), started once the
// diagram is on the screen and the page is idle (page.entry.mjs warm). The app's bundle and the list of module versions go
// to the browser's own cache; the canvas's modules go where the app's import() looks first: Meteor's IndexedDB copy
// (packages/dynamic-import/cache.js: same database, version and store). All of it is text here: none of it runs.
//
// It is never told anything of the diagram: not its text, name or size. At Edit it is told to stop: what has come is kept,
// the app fetches the rest. Any failure is silent, and the app then loads as it would have without this.
//
// in: { scripts, key } the bundle's addresses and the build's key; { stop: true }.
const DATABASE = ['MeteorDynamicImportCache', 2]
const STORE = 'sourcesByVersion'
const BATCH = 60 // modules a write: a slow phone's store keeps up, and a stop loses little

const stopped = new AbortController()
const quiet = (url, signal) => fetch(url, { priority: 'low', credentials: 'same-origin', signal })
const asked = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })

function opened() {
  const request = indexedDB.open(...DATABASE)
  // (as cache.js makes it)
  request.onupgradeneeded = () => {
    const db = request.result
    for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name)
    db.createObjectStore(STORE, { keyPath: 'version' })
  }
  return asked(request)
}
const put = (db, rows) => new Promise((resolve, reject) => {
  const write = db.transaction([STORE], 'readwrite')
  const store = write.objectStore(STORE)
  for (const [version, source] of rows) store.put({ version, source })
  write.oncomplete = resolve
  write.onerror = () => reject(write.error)
  write.onabort = () => reject(write.error)
})

/** The canvas's modules, as they arrive: lines of [version, source] (server/first-load/slate-code.mjs). */
async function modules(key) {
  const db = await opened()
  db.onversionchange = () => db.close()
  // this build's are all here already: the last row says so
  const whole = `slate-code ${key}`
  if (await asked(db.transaction([STORE]).objectStore(STORE).get(whole))) return
  const answer = await quiet(`/draw-link/modules.${key}.js`, stopped.signal)
  if (!answer.ok) return
  const reader = answer.body.getReader()
  const words = new TextDecoder()
  let left = ''
  let rows = []
  for (;;) {
    const { done, value } = await reader.read() // eslint-disable-line no-await-in-loop
    const lines = (left + (done ? words.decode() : words.decode(value, { stream: true }))).split('\n')
    left = done ? '' : lines.pop()
    for (const line of lines) if (line) rows.push(JSON.parse(line))
    if (rows.length >= BATCH || done) { await put(db, rows); rows = [] } // eslint-disable-line no-await-in-loop
    if (done) break
  }
  await put(db, [[whole, '']])
}

async function bring({ scripts, key }) {
  // (read to the end, or the browser keeps nothing)
  for (const url of scripts) await (await quiet(url)).arrayBuffer() // eslint-disable-line no-await-in-loop
  if (!/^[0-9a-f]{32}$/.test(key ?? '') || stopped.signal.aborted) return
  await (await quiet(`/__meteor__/dynamic-import/versions/${key}.json`)).arrayBuffer()
  await modules(key)
}

self.onmessage = ({ data }) => {
  if (data.stop) { stopped.abort(); return }
  bring(data).catch(() => {}).then(() => self.close())
}
