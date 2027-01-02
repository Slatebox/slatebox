// A preview that waits for Keep. It is held by the connection it was made on, as before, and by nobody else on the server: the page
// that shows it has it too, sealed (AES-256-GCM), and hands it back when its connection was lost or another server answers it
// (`bring` in methods/canvas-conversation.js and native-conversation.js). So no plan of a person's is stored anywhere, and it ends
// with their page. What is handed back is the very preview this app made, for that person and that slate, a day old at the most: it is
// read by nobody else and cannot be changed. Whether it may still be kept is asked of the slate and of their rights, as every time.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { deflateSync, inflateSync } from 'node:zlib'
import { wasStopped } from '../common/stopped-ask.mjs'
import { waitingFor } from './waiting.mjs'

/** How long a preview waits. */
export const WAITS_MS = 24 * 60 * 60_000
/** A preview larger than this, sealed, stays with its connection alone (characters). */
export const SEAL_MOST = 1_500_000
const OPEN_MOST = 24 * 1024 * 1024, IV = 12, TAG = 16

/** secret() → the text every server of this app shares (common/presence-secret.mjs). stoppable: metering/left-asks.mjs. orFree(fn): fn, and what was charged in it comes back when it throws (metering/context.mjs shownOrFree). */
export function createHeld({ secret, now = Date.now, orFree = (fn) => fn(), stoppable = (_ask, fn) => fn() }) {
  const keyFor = () => createHmac('sha256', String(secret())).update('a preview that waits for Keep').digest()
  const whose = (key, { uid, boardId }) => Buffer.from(JSON.stringify([key, uid, boardId]))

  // What an ask that was stopped came to all the same: set apart until it goes (dropped), and never in the place of what its person had,
  // or asked for since. connection → id → preview
  const apart = new WeakMap()
  const apartOn = (connection) => apart.get(connection) ?? apart.set(connection, new Map()).get(connection)
  /** Hold this one: the connection's newest preview of its kind (key). */
  function hold(connection, key, p) {
    p.until = now() + WAITS_MS
    if (wasStopped()) { apartOn(connection).set(p.id, p); return p }
    connection[key] = p
    return p
  }
  /** The preview of this name on this connection, or undefined. */
  function find(connection, key, id) {
    const here = waitingFor(connection, key, id)
    return here?.id === id ? here : undefined
  }
  /** What is shown of a preview, with the preview sealed in it (seal); an answer that is no preview of this connection's goes as it is. */
  function sealed(connection, key, shown) {
    const p = connection[key]
    // (an infographic nobody was sent yet is no page's to hand back; one made with a person's file stays here: the page writes nothing of a file down, and which addresses it may open cannot be)
    if (!shown?.id || shown.reply || shown.tellShown || p?.id !== shown.id || [p, p.before].some((one) => one?.mayOpen || one?.ofFile)) return shown
    const iv = randomBytes(IV), cipher = createCipheriv('aes-256-gcm', keyFor(), iv)
    cipher.setAAD(whose(key, p))
    const body = Buffer.concat([cipher.update(deflateSync(JSON.stringify({ ...p, drawing: false, asking: null }))), cipher.final()])
    const seal = Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
    return seal.length > SEAL_MOST ? shown : { ...shown, seal }
  }
  /** A sealed preview back on this connection. → whether it is there: false for one that is not theirs, not this slate's, changed or too old. */
  function bring(connection, key, seal, { uid, boardId }) {
    if (typeof seal !== 'string' || !uid || !boardId || seal.length > SEAL_MOST) return false
    try {
      const all = Buffer.from(seal, 'base64'), cipher = createDecipheriv('aes-256-gcm', keyFor(), all.subarray(0, IV), { authTagLength: TAG })
      cipher.setAAD(whose(key, { uid, boardId }))
      cipher.setAuthTag(all.subarray(IV, IV + TAG))
      const p = JSON.parse(inflateSync(Buffer.concat([cipher.update(all.subarray(IV + TAG)), cipher.final()]), { maxOutputLength: OPEN_MOST }))
      if (p.uid !== uid || p.boardId !== boardId || !(p.until >= now())) return false
      connection[key] = p
      return true
    } catch { return false }
  }
  /** What was made for an ask that was stopped: nobody saw it, so it waits for nobody, and the one it was to take the place of is there again. giveBack: what was set aside for it; stopRun: a design begun for it; asShown: this same one as they saw it, before it was drawn again. */
  async function dropped({ connection, userId }, key, answer, { giveBack, stopRun, asShown }) {
    if (answer?.run === true) { await stopRun?.({ id: answer.id, userId }); return }
    const late = apartOn(connection).get(answer?.id)
    apartOn(connection).delete(answer?.id)
    const p = late ?? (answer?.id ? find(connection, key, answer.id) : null)
    if (!p || p.kept || p.keeping) return
    const was = asShown?.(p)
    if (was) { Object.assign(p, was); return }
    Object.assign(p, { left: true, lands: false })
    if (late) connection[key] ??= null
    else connection[key] = p.before ? { ...p.before, drawing: false } : null
    const own = (p.planIds ?? []).filter((planId) => !p.before?.planIds?.includes(planId))
    if (own.length) await giveBack?.(p.uid, own, { canceled: true })
  }
  /**
   * A method whose answer shows a preview, that preview sealed in it. One that ends in an error showed nothing, and costs nothing (orFree); nor
   * does one that was stopped before its answer (view.lands or view.ask, the name its page gave it). ways.atOnce(...args): whether this
   * page's next call is heard from the first moment on, before anything is looked at here.
   */
  const sealing = (key, run, ways = {}) => async function sealedAnswer(...args) {
    const view = args[4]
    if (ways.atOnce?.(...args)) this.unblock?.()
    return orFree(async () => sealed(this.connection, key, await stoppable({ userId: this.userId, ask: view?.lands ?? view?.ask, dropped: (answer) => dropped(this, key, answer, ways), freed: () => this.unblock?.() },
      () => run.apply(this, args))))
  }
  return { hold, find, sealed, bring, sealing }
}
