// The picture a link to a public slate shows (its page's head, Slack's preview). One taken while a quiz stood there that is gone
// now is drawn anew, as whoever opens the slate finds it: one at a time on each server, and few wait for their turn.
import { quizzesOn } from './past-quizzes.mjs'
import { publicSlate, slateShareImage } from './share-image.mjs'
import { oneAtATime } from './turns.mjs'

/**
 * start(slate): the slate as somebody who comes to it gets it. base(): the image store's address. draw(slate): draws its picture
 * anew and keeps it → its address, or null. → look(slate, { wait }) → { url, soon }: wait gives a new drawing up to waitMs
 * (a chat app keeps a link's card for days); soon: there is none yet, and the next look may have it.
 */
export function createPictureLook({ start, base, draw, waitMs = 2000, most = 8, restMs = 10 * 60 * 1000, now = Date.now }) {
  const making = new Map(), failed = new Map()
  function drawn(slate) {
    const id = slate._id
    if (making.has(id)) return making.get(id)
    for (const [one, until] of failed) if (until <= now()) failed.delete(one)
    if (making.size >= most || failed.has(id)) return null
    const job = oneAtATime('old slate pictures', () => draw(slate)).catch(() => null).then((url) => {
      making.delete(id)
      if (!url) failed.set(id, now() + restMs)
      return url
    })
    making.set(id, job)
    return job
  }
  return async function look(slate, { wait = false } = {}) {
    const shown = await start(slate), url = slateShareImage(shown, base())
    if (url || !publicSlate(slate) || !slate.options.staticImage || shown.options.staticImage || quizzesOn(slate).length) return { url, soon: false }
    const job = drawn(slate)
    let timer
    const made = job && wait ? await Promise.race([job, new Promise((done) => { timer = setTimeout(done, waitMs, null) })]) : null
    clearTimeout(timer)
    return { url: made, soon: !made }
  }
}
