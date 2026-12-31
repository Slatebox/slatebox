// A design being made with the design studio off: one of it at a time, each better version in the last one's place on the canvas,
// any of them to keep (NativeCanvasConversation's own preview). With the studio on it is a choice of three (talk.mjs).
import { watchDesign } from '../../../api/common/design/watch.mjs'
import { designEndWords } from '../../../api/common/chat-words.mjs'

/**
 * run: a ref to what is followed now; onStep(step or null); onVersion(shown) a newer one to draw; onEnd() no more is made.
 * → { shown } the first one, { reply, failed } when none came, or { unfit: id } when it is to be asked for the usual way.
 */
export async function followRun({ call, shareId, res, run, onStep, onVersion, onEnd }) {
  const mine = watchDesign({ call, shareId, id: res.id, onState: (now) => {
    if (run.current !== mine) return
    onStep(now.running ? now.step : null)
    if (now.n) onVersion({ ...res, n: now.n, labels: now.labels, ours: now.ours, left: now.left, lang: now.lang, say: now.say, canvas: now.canvas })
    if (!now.running) { run.current = null; onEnd() }
  } })
  run.current = mine
  const now = await mine.first
  // (it did not hold all they said: the same words once more, the usual way, and nothing is said of it)
  if (!now.n && now.reason === 'unfit') return { unfit: res.id }
  return now.n ? { shown: { ...res, labels: now.labels, ours: now.ours, left: now.left, lang: now.lang, say: now.say, canvas: now.canvas } } : { reply: designEndWords({ ...now, label: res.title }), failed: !(now.state === 'question' || now.reason === 'stopped') }
}
