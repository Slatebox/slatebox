// The one preview a page of Ask Slatebox can keep, on its connection, and the infographics planned for it: what they hold
// of the person's agent use goes back as soon as nobody will keep them (metering/when-made.mjs), instead of in half an hour.
//
// A page that is gone (its tab closed, or reloaded) can keep nothing: a new connection has no preview. After PAGE_GONE_MS,
// so that whoever only reloaded and asks for the same gets what was made, its preview is given back; one that was still
// being prepared, once it is. When this server stops first, the call tick does it, in half an hour as before.
//
// No Meteor here. connection: Meteor's (onClose), or a stand-in.
export const PAGE_GONE_MS = 60_000

/**
 * giveBack(userId, planIds, { canceled, since }): infographics/meteor.js plans.giveBack → whether any was given back.
 * put(connection, preview): makes it the one to keep there (exec/held.mjs hold). later(fn, ms): runs fn then.
 */
export function createPreviewPlans({ giveBack, put = (connection, preview) => { connection.slateboxCanvasPreview = preview }, now = Date.now, later = (fn, ms) => { setTimeout(fn, ms).unref?.() } }) {
  const pages = new WeakMap() // connection → { goneAt }
  // before: the one it took the place of, which can still be gone back to (canvasConversation.unrevise)
  const plansOf = (preview) => [...new Set([...(preview.planIds || []), ...(preview.before?.planIds || [])])]
  const drop = (preview, planIds = plansOf(preview), options = {}) =>
    (planIds.length ? giveBack(preview.uid, planIds, { canceled: true, ...options }) : false)

  function gone(connection, since) {
    const preview = connection.slateboxCanvasPreview
    if (!preview || preview.kept || preview.keeping || !plansOf(preview).length) return
    connection.slateboxCanvasPreview = null
    // (since: asked for again on another page meanwhile, it is that page's)
    Promise.resolve(drop(preview, undefined, { since })).catch((error) => console.error('[canvasConversation] what a closed page held could not be given back yet', error.message)) // eslint-disable-line no-console
  }

  // Being sent to its page right now: each of its infographics is shown and charged, or none is. Beside the preview, which is
  // copied and sealed (exec/held.mjs).
  const sending = new WeakMap()
  const sent = (preview) => Promise.resolve(sending.get(preview)).catch(() => {})

  return {
    /** Hears when the page of this connection is gone. Asked at the start of a request, which may outlast its page. */
    watch(connection) {
      if (pages.has(connection) || typeof connection?.onClose !== 'function') return
      const page = { goneAt: null }
      pages.set(connection, page)
      connection.onClose(() => {
        page.goneAt = now()
        later(() => gone(connection, page.goneAt), PAGE_GONE_MS)
      })
    },
    /** preview is the one to keep from now on; the one before it (canceled, its Discard comes after this) cannot be kept any more. */
    async hold(connection, preview) {
      const before = connection.slateboxCanvasPreview
      put(connection, preview)
      // (its ask was stopped, so it took no place: exec/held.mjs)
      if (connection.slateboxCanvasPreview !== preview) return
      if (before) await sent(before)
      if (before && !before.kept && !before.keeping) await drop(before, plansOf(before).filter((planId) => !plansOf(preview).includes(planId)))
      const { goneAt = null } = pages.get(connection) ?? {}
      if (goneAt !== null) later(() => gone(connection, goneAt), Math.max(0, goneAt + PAGE_GONE_MS - now()))
    },
    /** Its answer to its page, worked out once (make): the same one when it is asked for again, and again after what went wrong for a moment. */
    send(preview, make) {
      if (!sending.has(preview)) {
        const answer = make()
        sending.set(preview, answer)
        answer.catch(() => sending.delete(preview))
      }
      return sending.get(preview)
    },
    /** Nobody will keep it (Discard, or Cancel while it was prepared; sending: found too old as it was to be sent). → whether anything was given back */
    async discard(connection, preview, { sending = false } = {}) {
      // (one that holds nothing can be brought back right after, as ever: useWaitingPreview.js)
      if (!plansOf(preview).length) return false
      connection.slateboxCanvasPreview = null
      if (!sending) await sent(preview)
      const given = await drop(preview)
      // nothing came back: it was paid for as it was shown, so it stays theirs to bring back and keep
      if (!given && !sending && !connection.slateboxCanvasPreview) connection.slateboxCanvasPreview = preview
      return given
    },
  }
}
