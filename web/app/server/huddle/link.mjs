// The huddle's link (huddle.link): where a person joins the call on a slate, for an agent to hand them. A huddle is
// one Daily call per slate (server/methods/daily.js): the first person to press Join starts it and pays for it from
// their included calls, own key or balance; everyone after joins the same call. So this link never makes a call or a
// room and never joins anyone: it is the slate's address with ?huddle=join, which opens the huddle's Join call card
// there, and the call starts (or is joined) only on the person's own click. One room per slate is daily.join's rule
// (it joins the open call); Daily is never asked for anything here, so an agent cannot spend calls.
// A person or agent asking again and again is held to HUDDLE_LINK_LIMITS per slate (a window quota), besides the
// registry's per-token rate limit.
// Pure: the open call reader, the switch, the quota and the origin are passed in (link-meteor.js gives the real ones).

export const HUDDLE_LINK_LIMITS = Object.freeze({ perSlateHour: 30 })
export const HUDDLE_OFF_WORDS = Object.freeze({
  selfhost: 'Calls are unavailable. Ask your administrator to configure the Daily provider for this instance.',
  cloud: 'Calls are unavailable on this instance.',
})

const problem = (status, code, message, extra = {}) => Object.assign(new Error(message), { status, code, ...extra })

/**
 * openCall(shareId, at) → { mode, participants, roomExpAt, provider } | null — the open call on the slate
 * configured() → null | 'selfhost' | 'cloud' (null: calls run here; otherwise the words for why not)
 * quota: { take(key, windows) → { allowed, retryAfter } } (actions/rate-limit.mjs createWindowQuota)
 */
export function createHuddleLinks({ openCall, configured, quota = null, appOrigin, now = Date.now, limits = HUDDLE_LINK_LIMITS }) {
  return {
    async link(principal, slate) {
      const shareId = slate.shareId
      const off = configured()
      if (off) return { available: false, shareId, url: null, open: false, mode: null, people: 0, joinsOnClick: true, message: HUDDLE_OFF_WORDS[off] || HUDDLE_OFF_WORDS.cloud }
      if (quota) {
        const taken = await quota.take(`huddle-link:${principal.userId}:${shareId}`, [{ count: limits.perSlateHour, seconds: 3600 }])
        if (!taken.allowed) throw problem(429, 'rate_limited', 'The huddle link was asked for many times on this slate. Wait and try again.', { retryAfter: taken.retryAfter })
      }
      const at = now()
      const call = await openCall(shareId, at)
      const live = Boolean(call && !(call.provider === 'slatebox' && call.roomExpAt <= at))
      return {
        available: true,
        shareId,
        url: new URL(`/canvas/${shareId}?huddle=join`, appOrigin()).href,
        open: live,
        mode: live ? (call.mode === 'video' ? 'video' : 'voice') : null,
        people: live ? (Array.isArray(call.participants) ? call.participants.length : 0) : 0,
        joinsOnClick: true,
      }
    },
  }
}
