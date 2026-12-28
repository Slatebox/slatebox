// After a walkthrough is saved: its transcript, chapter titles and summary, in the background.
//   1. the speech-to-text connection bound to Walkthroughs (walkthrough.listen; resolveListen). None, or
//      the part turned off: the walkthrough keeps its step-named chapters, transcript none.
//   2. the recording to text (transcribe.mjs), as one metered use (feature walkthrough-listen): the
//      model's price per minute (prices.mjs listenPrice), paid as every agent use is (the free agent
//      allowance first, then Pro credits or a balance; a server with no meter pays its own provider).
//      A refusal (nothing left) leaves transcript none, reason allowance.
//   3. the words by chapter (walkthroughs.mjs withTranscript).
//   4. the text model bound to Walkthroughs (walkthrough, following Presentation planning) names the
//      chapters and writes the summary through the name_walkthrough tool (feature walkthrough). A
//      failure keeps the step names and no summary; the transcript stays.
// No model is named here: both come from AI control. Pure apart from the injected deps.
import { audioFileName, readSummary, summaryInput, withTranscript } from '../../imports/api/common/walkthroughs.mjs'
import { FILE_PROTOCOLS, transcribeRecording } from './transcribe.mjs'

export const LISTEN_FEATURE = 'walkthrough-listen'

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.byteLength }
  return out
}

/**
 * deps: {
 *   store: core.mjs's,
 *   resolveListen({ userId }) → AI control's resolveFor(walkthrough-listen, forRequest) choice, or null
 *   fetchFor(url, rules) → fetch through the endpoint rules (endpoint-policy.mjs connectionFetch)
 *   meter(opts, fn(action)) → runAIAction; record(action, entry) → its charge, which waits until the use ends
 *   price(model) → listenPrice; costMicros(minutes, price) → listenCostMicros
 *   summarize({ userId, input }) → the name_walkthrough arguments (or null), through req and the meter
 *   slateName(doc) → the slate's name, log
 * }
 * → process(id): never throws; the walkthrough row says what happened.
 */
export function createWalkthroughProcessor(deps) {
  const { store, resolveListen, fetchFor, meter, record, price, costMicros, summarize, slateName = async () => '', log = console } = deps

  async function transcript(doc) {
    const choice = await resolveListen({ userId: doc.userId }).catch(() => null)
    if (choice?.disabled) return { state: 'none', reason: 'turned-off' }
    const connection = choice?.connection
    if (!choice || choice.error || !connection || !FILE_PROTOCOLS.includes(connection.protocol) || (connection.protocol !== 'whisper-http' && !connection.apiKey))
      return { state: 'none', reason: 'no-model' }
    const parts = await store.audio(doc._id)
    if (!parts) return { state: 'failed', reason: 'provider' }
    const minutes = doc.durationMs / 60_000
    const listenPrice = price(connection.model)
    const cost = costMicros(minutes, listenPrice)
    // whether the meter let the use start: a throw before it is the meter's refusal (nothing left to pay with)
    let started = false
    try {
      const heard = await meter({ feature: LISTEN_FEATURE, kind: 'ai', userId: doc.userId, estimateMicros: cost, countsAsDraft: false, allOrNothing: true }, async (action) => {
        started = true
        const out = await transcribeRecording({
          connection, rules: choice.rules ?? null, fetchFor, audio: concat(parts), type: doc.type, fileName: audioFileName(doc.type), durationMs: doc.durationMs,
        })
        if (action) await record(action, { ref: `walkthrough:${doc._id}:listen`, provider: connection.protocol, model: connection.model, costMicros: cost })
        // nobody spoke: there is no transcript, and it costs them nothing
        return out.segments.length ? out : { ...out, abort: true }
      })
      if (!heard.segments.length) return { state: 'none', reason: 'empty', segments: [] }
      return { state: 'done', segments: heard.segments, approximate: heard.approximate }
    } catch (error) {
      if (!started) return { state: 'none', reason: 'allowance' }
      log.warn?.(`[walkthroughs] transcript failed for ${doc._id}: ${String(error?.code || error?.message || error).slice(0, 200)}`)
      return { state: 'failed', reason: 'provider' }
    }
  }

  return async function run(id) {
    let doc
    try {
      doc = await store.read(id)
      if (!doc || doc.status !== 'ready') return null
      const heard = await transcript(doc)
      let chapters = doc.chapters
      let summary = ''
      if (heard.state === 'done') {
        chapters = withTranscript(doc.chapters, heard.segments, { approximate: heard.approximate })
        try {
          const answer = await summarize({ userId: doc.userId, input: summaryInput({ slateName: await slateName(doc), chapters }) })
          const read = readSummary(answer, chapters.length)
          if (read) {
            summary = read.summary
            chapters = chapters.map((c) => (read.titles.has(c.index) ? { ...c, title: read.titles.get(c.index) } : c))
          }
        } catch (error) {
          log.warn?.(`[walkthroughs] summary failed for ${id}: ${String(error?.message || error).slice(0, 200)}`)
        }
      }
      const { segments, ...state } = heard
      const result = { transcript: state, chapters, summary }
      await store.setResult(id, result)
      return result
    } catch (error) {
      log.error?.(`[walkthroughs] processing ${id}: ${String(error?.message || error).slice(0, 200)}`)
      await store.setResult(id, { transcript: { state: 'failed', reason: 'provider' }, chapters: doc?.chapters || [], summary: '' }).catch(() => {})
      return null
    }
  }
}
