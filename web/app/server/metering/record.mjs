// One metered use: an append-only event, the counters, and the wallet debit.
// The event's ref is unique (an AIAudit id, callId:tick or a search id), so a replay
// records nothing twice. The io object is the Mongo glue in meteor.js, or a test double.
import { meterAmounts } from './prices.mjs'
import { dayKey, monthKey } from './policy.mjs'
import { takeFromHold } from './holds.mjs'
import { lineShare } from './absorbed.mjs'

const MONTH_FIELD = { ai: 'aiMicros', imageSearch: 'aiMicros', imageGeneration: 'aiMicros', voice: 'voiceMinutes', video: 'videoMinutes' }

/** The event of one use and what it costs. → { event, amounts } */
export function meterEvent({ ref, payer, actorId, kind, route, feature, model, units, costMicros, now, settings, absorbedFrom = null }) {
  const amounts = meterAmounts({ costMicros, route, marginPercent: settings.marginPercent })
  const month = monthKey(now), day = dayKey(now)
  const event = {
    ref, payerType: payer.type, payerId: payer.id, actorId, kind, route, feature, model: model ?? null, units,
    costMicros: amounts.costMicros, chargeMicros: amounts.chargeMicros,
    ...(amounts.providerMicros !== undefined && { providerMicros: amounts.providerMicros }),
    ...(route === 'absorbed' && { absorbedFrom: absorbedFrom ?? null }),
    ...(route === 'staff' && { plan: 'staff' }),
    month, day, created: now,
  }
  return { event, amounts }
}

// hold: the running request's hold (holds.mjs), if any. What this use spends moves out of it.
// pro: spent from Pro credits (a Pro hold, or a call started on Pro). It counts on the person's
// day and month like any included use, but on the global keys as proMicros, never as the
// freeMicros the shared budget's stages, its daily rule and its alerts read: paying people's use
// never pauses anyone else's free use. Admin totals show both.
// pool: a Business team's pool (pool.mjs) a call started on: its minutes count on the team's month.
// absorbedFrom: on the 'absorbed' route, the route the request ran on (free, balance, ...), kept on the event.
// open: what this use is for isn't there yet: { by, what } (open-charges.mjs). It is noted on the event before anything is taken.
// unmade: a picture that was not made. The day counts it apart (picturesUnmadeMicros), never toward the ceiling past which
// nobody's request is tried again (absorbed.mjs).
export async function recordUsage(io, { payer, actorId, kind, route, feature, units, now, hold = null, pro = false, pool = null, absorbedFrom = null, unmade = false, open = null, ...use }) {
  const { event, amounts } = meterEvent({ payer, actorId, kind, route, feature, units, now, absorbedFrom, ...use })
  const { month, day } = event
  if (open) {
    const { month: monthRow, day: dayRow, global } = hold?.keys ?? {}
    event.open = { at: now, by: open.by, ...(open.what && { what: open.what }), ...((pro === true || hold?.pro === true) && { pro: true }), ...(monthRow && dayRow && global && { keys: { month: monthRow, day: dayRow, global } }) }
  }
  if (!await io.insertEvent(event)) return { duplicate: true }
  // an absorbed attempt is not the person's: nothing moves out of their hold
  let released = route === 'absorbed' ? 0 : takeFromHold(hold, amounts)
  // the hold's lease shrinks before the rows do (hold-leases.mjs). Gone: the hold was given back already, so nothing
  // comes off the rows and the request stops (meter-core.mjs). Unknown (an error): the rows keep it held, never too little.
  if (released && hold?.leaseId) {
    const kept = await io.leases.take(hold, released).catch(error => { console.error('[meter] a hold could not be updated', error.message); return null })
    if (kept === false) hold.leftMicros = 0
    if (!kept) released = 0
  }

  if (route === 'free') {
    const onPro = pro === true || hold?.pro === true
    const ai = MONTH_FIELD[kind] === 'aiMicros'
    const own = ai ? amounts.costMicros : units
    // a hold is taken on the same keys it was set on, even across midnight
    const keys = hold?.keys || { day: `user:${payer.id}:${day}`, month: pool?.id ? `org:${pool.id}:${month}` : `user:${payer.id}:${month}`, global: `global:${month}` }
    // (one that is open: the row says that it took it, or that it came back already, and then nothing is counted)
    const take = event.open && io.takeOnce ? (key, fields) => io.takeOnce(key, event.ref, fields, now) : async (key, fields) => { await io.inc(key, fields); return true }
    if (!await take(keys.month, { [MONTH_FIELD[kind]]: own, ...(released && { heldAiMicros: -released }) })) return { duplicate: true }
    if (!await take(keys.day, { freeMicros: amounts.costMicros, ...(released && { heldMicros: -released }) })) return { duplicate: true }
    if (onPro) {
      await io.inc(keys.global, { proMicros: amounts.costMicros, [`proByKind.${kind}`]: amounts.costMicros, ...(released && { heldProMicros: -released }) })
      await io.inc(`global:${day}`, { proMicros: amounts.costMicros })
    } else {
      await io.inc(keys.global, { freeMicros: amounts.costMicros, [`freeByKind.${kind}`]: amounts.costMicros, ...(released && { heldMicros: -released }) })
      await io.inc(`global:${day}`, { freeMicros: amounts.costMicros })
    }
  }
  // The personalization allowance (allowance.mjs): Slatebox pays and the person is charged nothing.
  // It counts in the shared budget (freeMicros and freeByKind, so its stages and ceiling bound it and
  // the admin page's lines by kind add up to the month) and on its own keys (allowanceMicros, by
  // feature) so operators see it; the person's own day keeps its share apart from the included
  // amount's freeMicros. A use that spent anything is not given back.
  if (route === 'allowance') {
    // the free agent allowance (agent-allowance.mjs) also counts on its own fields: the person's day and
    // Cloud's day (spent, and out of what is held), and its uses on Cloud's day (by tier) for the admin page
    const agent = hold?.agent === true
    const firstUse = agent && hold.counted && !hold.used && !hold.usesRecorded
    if (hold) hold.used = true
    if (firstUse) hold.usesRecorded = true
    // guests and unconfirmed members: their address's spend and their part of Cloud's day (agent-allowance.mjs guestShare)
    // (and the start page's guest allowance: allowance.mjs holdAllowance, in all guests' share of Cloud's day)
    const guestShare = hold?.guestShare === true
    const keys = hold?.keys || { day: `user:${payer.id}:${day}`, global: `global:${month}` }
    const byFeature = `allowanceByFeature.${String(feature).replace(/[^A-Za-z0-9]/g, '_')}`
    await io.inc(keys.day, { allowanceMicros: amounts.costMicros, ...(agent && { agentMicros: amounts.costMicros, ...(released && { agentHeldMicros: -released }) }) })
    await io.inc(keys.global, { freeMicros: amounts.costMicros, [`freeByKind.${kind}`]: amounts.costMicros, allowanceMicros: amounts.costMicros, [byFeature]: amounts.costMicros, ...(released && { heldMicros: -released }) })
    await io.inc(keys.globalDay || `global:${day}`, {
      freeMicros: amounts.costMicros, allowanceMicros: amounts.costMicros,
      ...(agent && { agentMicros: amounts.costMicros, ...(released && { agentHeldMicros: -released }), ...(firstUse && { agentUses: 1, [`agentUsesBy.${hold.tier}`]: 1 }) }),
      ...(guestShare && { agentGuestMicros: amounts.costMicros, ...(released && { agentGuestHeldMicros: -released }) }),
    })
    if (agent && guestShare && keys.address) await io.inc(keys.address, { agentMicros: amounts.costMicros, ...(released && { agentHeldMicros: -released }) })
  }
  // A paid plan's own feature (policy.mjs PLAN_PAID_FEATURES, Slatebox Live): Slatebox pays and the
  // person is charged nothing, on nothing of theirs. It counts in the shared budget (freeMicros and
  // freeByKind, so its stages and ceiling bound it) and on its own keys (planMicros, by feature) so
  // operators see it.
  if (route === 'plan') {
    const keys = hold?.keys || { global: `global:${month}` }
    const byFeature = `planByFeature.${String(feature).replace(/[^A-Za-z0-9]/g, '_')}`
    await io.inc(keys.global, { freeMicros: amounts.costMicros, [`freeByKind.${kind}`]: amounts.costMicros, planMicros: amounts.costMicros, [byFeature]: amounts.costMicros, ...(released && { heldMicros: -released }) })
    await io.inc(`global:${day}`, { freeMicros: amounts.costMicros, planMicros: amounts.costMicros })
  }
  // Slatebox staff (staff.mjs): Slatebox pays and nobody is charged. It counts on the staff month counter
  // (staffMicros, by person and by feature) and on the global month as staffMicros, never as the freeMicros
  // or proMicros the shared budget and customer totals read, and never on the person's own day or month.
  if (route === 'staff') {
    const keys = hold?.keys || { staff: `staff:${month}` }
    const byFeature = `staffByFeature.${String(feature).replace(/[^A-Za-z0-9]/g, '_')}`
    const byUser = `staffByUser.${String(actorId ?? payer.id).replace(/[^A-Za-z0-9]/g, '_')}`
    await io.inc(keys.staff, { staffMicros: amounts.costMicros, [byFeature]: amounts.costMicros, [byUser]: amounts.costMicros, ...(released && { heldStaffMicros: -released }) })
    await io.inc(`global:${month}`, { staffMicros: amounts.costMicros })
  }
  // An errored provider attempt (a 5xx, a timeout, a dropped connection: req.js absorbFailedAttempt): Slatebox
  // paid the provider and the person is charged nothing, on nothing of theirs (no day, month, hold or wallet).
  // It counts on its own global keys (absorbedMicros, by kind and by the route the request ran on), outside
  // the shared budget's freeMicros, so the admin page shows it apart: "we paid, not charged".
  if (route === 'absorbed') {
    const from = `absorbedByRoute.${String(absorbedFrom ?? 'unknown').replace(/[^A-Za-z0-9]/g, '_')}`
    await io.inc(`global:${month}`, { absorbedMicros: amounts.costMicros, [`absorbedByKind.${kind}`]: amounts.costMicros, [from]: amounts.costMicros })
    // on the day's ceiling (absorbed.mjs) no more than one person's share of it
    const counted = unmade ? amounts.costMicros : await lineShare(io, { person: actorId ?? payer.id, address: hold?.keys?.address, costMicros: amounts.costMicros, day, now, dailyMicros: use.settings?.absorbed?.dailyMicros })
    if (counted) await io.inc(`global:${day}`, { [unmade ? 'picturesUnmadeMicros' : 'absorbedMicros']: counted })
  }
  let debit = null
  if (route === 'balance' && amounts.chargeMicros > 0) {
    debit = await io.debitWallet(`${payer.type}:${payer.id}`, amounts.chargeMicros, event, released)
  }
  return { ...amounts, debit }
}
