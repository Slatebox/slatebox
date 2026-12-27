// The switch for the start conversation: typed words on /new open a slate and a talk with the agent.
// SLATEBOX_START_TEXT_TALK (1, true or on; 0, false or off) says it first, then settings.start.textTalk. Where neither
// says anything it is on wherever this server's own agent can hold the talk, and off (typed words build a board) where no
// model answers. The server enforces it, not only the page: off, firstSlate.open and a talk's turns are refused, so
// turning it off is one config change.
const ON = ['1', 'true', 'on']
const OFF = ['0', 'false', 'off']
const word = (value) => String(value ?? '').trim().toLowerCase()

/** What the operator said: true, false, or null for nothing. */
export function textTalkSaid(env, settings) {
  const given = word(env?.SLATEBOX_START_TEXT_TALK)
  if (ON.includes(given)) return true
  if (OFF.includes(given)) return false
  const kept = settings?.start?.textTalk
  if (kept === true) return true
  return OFF.includes(word(kept)) ? false : null
}

/** Whether the server's own route (ai-settings-core.mjs resolveFor) can answer a talk: a model, its key, and tools. */
export const canHoldTalk = (route) => Boolean(route?.connection && !route.disabled && !route.error && !route.gap)

/**
 * The switch as this server answers it.
 *   route()       the server's own route for the talk, asked only where the operator said nothing
 *   guestsMay()   whether a guest may use the agent here (only where the meter runs: the guest allowance)
 *   blocked(id)   whether this part is turned off for the person: by an administrator, or by their team's agent policy
 *   generation()  moves with every change in Admin > AI (a key, a model, a part turned off)
 */
export function createTextTalk({ env, settings, route, guestsMay, blocked, generation }) {
  const on = async () => {
    const said = textTalkSaid(env, settings)
    if (said !== null) return said
    try { return canHoldTalk(await route()) } catch { return false }
  }
  const show = (value) => {
    settings.public = settings.public || {}
    if (settings.public.start?.textTalk !== value) settings.public.start = { ...(settings.public.start || {}), textTalk: value }
  }
  show(textTalkSaid(env, settings) === true)
  let read = null
  return {
    on,
    /** For one person, so nobody opens a talk that refuses them: where it is on, guests may use the agent, and this part isn't blocked. */
    async forUser(user) {
      if (user?.isAnonymous && !guestsMay()) return false
      return (await on()) && !(user && await blocked(user._id))
    },
    /** Keeps the setting every page reads (public.start.textTalk) in step with Admin > AI, with no restart. */
    async refresh() {
      if (textTalkSaid(env, settings) !== null) return
      const now = generation()
      if (read === now && settings.public.start.textTalk) return
      show(await on())
      read = now
    },
  }
}
