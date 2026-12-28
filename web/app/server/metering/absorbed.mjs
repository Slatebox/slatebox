// Absorbed spend: provider attempts that failed after they were sent (a 5xx, a timeout, a dropped connection, a
// cancelled hedge), which Slatebox pays for and charges nobody (record.mjs route 'absorbed', methods/ai/req.js
// absorbFailedAttempt). Before it, a failed attempt was charged to the person, so their own caps bounded it; now a
// day's ceiling does (global:<day>.absorbedMicros against metering.absorbed.dailyMicros). At the ceiling every request
// makes one attempt only, with no retry, hedge or fallback that could add absorbed cost; the features keep working.
// Operators are told at half the ceiling and at the ceiling (meteor.js checkAlerts). Pure: no Meteor.

// $10 a day. The shared budget's daily ceiling is $50 ($1,000 a month / 20) and Cloud's free agent day is $45
// (the December launch cap), so failed attempts may cost at most a fifth of a normal free day. At the 5,000 µ$
// estimate an unanswered attempt is absorbed at, that is 2,000 failed attempts a day, far above what a healthy day
// shows (a handful on TEST); a provider outage that retries and hedges into it is what the ceiling stops.
export const DEFAULT_ABSORBED = Object.freeze({ dailyMicros: 10_000_000 })
export const ABSORBED_ALERT_STAGES = Object.freeze([50, 100])

const valid = (value) => Number.isSafeInteger(value) && value >= 0

/**
 * The ceiling from the deploy settings (metering.absorbed) and then an administrator's stored value. A wrong deploy
 * value stops the start, as the other metering settings do; a wrong stored one is left out. 0: one attempt always.
 * → { dailyMicros }
 */
export function resolveAbsorbed({ deploy, stored } = {}) {
  const out = { ...DEFAULT_ABSORBED }
  if (deploy?.dailyMicros !== undefined) {
    if (!valid(deploy.dailyMicros)) throw new Error('settings metering.absorbed.dailyMicros is the most failed provider attempts may cost Slatebox a day, in micro-dollars (10000000 is $10).')
    out.dailyMicros = deploy.dailyMicros
  }
  if (valid(stored?.dailyMicros)) out.dailyMicros = stored.dailyMicros
  return out
}

/** Whether today's absorbed spend has reached the ceiling: then a request makes one attempt only. */
export function absorbedCapReached({ absorbedMicros = 0, dailyMicros = DEFAULT_ABSORBED.dailyMicros } = {}) {
  return (absorbedMicros || 0) >= dailyMicros
}

const usd = (micros) => `$${(micros / 1_000_000).toFixed(2)}`

/**
 * The alerts today's absorbed spend has earned, each once a day: once(key) → true the first time a key is seen
 * (meteor.js once), send(text) delivers it. → the texts sent
 */
export async function absorbedAlerts({ absorbedMicros = 0, dailyMicros, day, once, send }) {
  const sent = []
  if (!(dailyMicros > 0)) return sent
  for (const stage of ABSORBED_ALERT_STAGES) {
    if ((absorbedMicros || 0) * 100 < stage * dailyMicros) continue
    if (!await once(`alert:absorbed:${stage}:${day}`)) continue
    const text = stage >= 100
      ? `Failed provider attempts reached today's absorbed ceiling (${usd(dailyMicros)}): until midnight UTC each agent request makes one attempt, with no retries, hedges or fallbacks. Nothing is charged to people.`
      : `Failed provider attempts have cost ${usd(absorbedMicros)} today, ${stage}% of the absorbed ceiling (${usd(dailyMicros)}). Nothing is charged to people.`
    await send(text)
    sent.push(text)
  }
  return sent
}

/**
 * The alert when what requests that made nothing cost today, given back (nothing-made.mjs, at most half the ceiling) reach three
 * tenths of it: $3 of $10. unmadeMicros: the same for infographics that failed or were canceled (when-made.mjs), told apart.
 */
export async function givenBackAlert({ givenBackMicros = 0, unmadeMicros = 0, dailyMicros = DEFAULT_ABSORBED.dailyMicros, day, once, send }) {
  const reached = (micros) => dailyMicros > 0 && (micros || 0) * 10 >= 3 * dailyMicros
  if (reached(unmadeMicros) && await once(`alert:unmade:${day}`)) await send(`Infographics that failed or were canceled have cost ${usd(unmadeMicros)} today, charged to nobody. At ${usd(dailyMicros / 2)} nobody starts another today, except whoever pays and had none of them.`)
  if (!reached(givenBackMicros) || !await once(`alert:given-back:${day}`)) return null
  const text = `Requests that made nothing have cost ${usd(givenBackMicros)} today, given back to the people who asked. At ${usd(dailyMicros / 2)} the rest of the day's are charged as any request.`
  await send(text)
  return text
}
