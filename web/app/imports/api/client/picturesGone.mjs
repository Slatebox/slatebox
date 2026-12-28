// Whether a slate names a picture that is not kept any more. The files of a slate deleted for good go after some days
// (server/common/upload-removal.mjs), and somebody who was offline for longer may still save a copy of their words, with
// the pictures' addresses in it. The server that has the files is asked, and only its plain 404 counts: a server that is
// busy, slow or away says nothing about the picture. It answers the same for a picture another Slatebox server keeps, so what
// a person reads of it says 'may' (offlineCanvas.js).
import { isOldPhotoKey, isStoredPhotoKey, storedPhotoAddress } from '../common/stored-photo.mjs'

const ADDRESS = /(?:https?:\/\/|\/files\/)[^\s"'()<>\\]+/g
// (the names those removals know: a person's own, the agent's for them, a presentation's)
const KEY = /\d{4}\/\d{2}\/(?:\d{2}\/(?:u|ai)|presentation)_[^/]+$/
const ASKED = 20
const WAIT_MS = 4000

/** Where to ask this app for each picture of ours the notes show, at most ASKED. */
export function picturesToAsk(nodes, origin) {
  const found = new Set()
  // (a note's words may hold an address too: that is not a picture of it)
  const looks = JSON.stringify((nodes ?? []).map((note) => ({ ...note?.options, text: undefined })))
  for (const [address] of looks.matchAll(ADDRESS)) {
    let url
    try { url = new URL(address, origin) } catch { continue }
    const key = KEY.exec(url.pathname)?.[0]
    if (!key || !isStoredPhotoKey(key) || isOldPhotoKey(key)) continue
    const at = url.origin === origin ? `${origin}${url.pathname}` : storedPhotoAddress(url.href, origin)
    if (at) found.add(at)
    if (found.size === ASKED) break
  }
  return [...found]
}

/** Whether the server has one of the notes' pictures no more, as far as it said within WAIT_MS. Never throws. */
export async function picturesGone(nodes, { origin = globalThis.location?.origin, ask = (...args) => fetch(...args), waitMs = WAIT_MS } = {}) {
  let timer
  try {
    const asked = origin ? picturesToAsk(nodes, origin) : []
    if (!asked.length) return false
    const gone = async (at) => { try { return (await ask(at, { method: 'HEAD', cache: 'no-store' })).status === 404 } catch { return false } }
    const late = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, false) })
    // (the first 404 is enough: one slow answer does not hide it)
    const answers = asked.map(gone)
    const first = new Promise((resolve) => { answers.forEach((answer) => answer.then((is) => { if (is) resolve(true) })) })
    return await Promise.race([first, Promise.all(answers).then((all) => all.includes(true)), late])
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
