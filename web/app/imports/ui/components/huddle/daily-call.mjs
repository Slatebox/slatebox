// The page's one Daily call object, once a huddle has loaded Daily (HuddleIsland), or null before that.
// What runs outside the huddle (the huddle switch's AI-listening toggle, the AI listener) reaches the call
// here instead of through Daily's React hooks, so it never needs Daily loaded.
let call = null
// the open call this page is in (daily.join's callId), for telling the server when the page leaves it
let joinedId = null
// one more each time the page leaves the call: a join still on its way when it changes does not go on
let turn = 0
// a call object being let go of (destroy, after leaving a slate): the next huddle waits for it, then makes its own
let releasing = null
const released = new WeakSet()

export const dailyCall = () => call
export function setDailyCall(next) {
  call = next ?? null
}
export function setJoinedCall(callId) {
  joinedId = callId ?? null
}
export const joinedCall = () => joinedId
export const callTurn = () => turn
/** A promise while the last call object is being let go of, else null. */
export const callReleasing = () => releasing

const MEDIA = ['audio', 'video', 'screenAudio', 'screenVideo']
function localTracks(daily) {
  try {
    const local = daily.participants?.()?.local
    return MEDIA.map((kind) => local?.tracks?.[kind]?.persistentTrack).filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Leave the call now. Turning the huddle off leaves it; every way off a slate (the canvas going, the right to see it
 * gone) also lets go of the page's media (`release`): nobody stays in a call they can no longer see, and the
 * microphone and camera stop (the browser's recording light goes out). The call object is then destroyed, so no later
 * call reuses a stopped track: the next huddle makes a new one (callReleasing). The server hears it (`tell(callId)`,
 * daily.leave) when the page was in a call. Everything is read at once, before any wait, so it holds while the page
 * moves on. Safe twice and with no call.
 * input: { daily? (the call object; the page's own by default), tell?, release? } → a promise, never rejected
 */
export function leavePageCall({ daily = call, tell, release = false } = {}) {
  turn += 1
  const callId = joinedId
  joinedId = null
  const gone = daily && released.has(daily)
  const tracks = daily && release && !gone ? localTracks(daily) : []
  let state = null
  try { state = daily?.meetingState?.() ?? null } catch { /* a call object being destroyed */ }
  const leaving = daily && !gone && state !== 'new' && state !== 'left-meeting'
    ? Promise.resolve().then(() => daily.leave()).catch(() => {})
    : Promise.resolve()
  let done = leaving
  if (release && daily && !gone) {
    released.add(daily)
    if (call === daily) call = null
    done = leaving.then(() => {
      tracks.forEach((track) => {
        try { if (track.readyState === 'live') track.stop() } catch { /* gone already */ }
      })
      return Promise.resolve().then(() => daily.destroy?.()).catch(() => {})
    })
    const mine = done.finally(() => { if (releasing === mine) releasing = null })
    releasing = mine
  }
  return done.then(async () => {
    if (callId && tell) await Promise.resolve().then(() => tell(callId)).catch(() => {})
  })
}
