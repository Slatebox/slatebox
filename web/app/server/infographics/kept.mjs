// What an infographic run made and the person may still use: the plan of a new one, or the change an update's words asked
// for. Kept KEEP_MS, with the bill of the request that made it (metering/when-made.mjs): putting it on a slate is what
// charges the person, once; one that never gets there charges nobody.
//
// The bill is told what is about to be put on which slate before that starts. When the answer is lost, or the server stops
// in between, onSlate looks for it there: an infographic that reached the slate was made.
//
// Pure: plans (infographicPlans), slates and suggestions (agentSuggestions) are raw MongoDB collections, or stand-ins.
export const KEEP_MS = 30 * 60_000
// One that was shown is kept as long as its preview waits for Keep (exec/held.mjs WAITS_MS), and a little more: what was paid for
// is never made, or charged, a second time.
const SEEN_MS = 25 * 60 * 60_000
// How long a landing may take before the slate itself is asked.
const LANDING_MS = 5 * 60_000

/** The mark a landing leaves on the slate: the infographic's own time (its provenance's builtAt), or its picture's note. */
const holds = (doc, mark) => JSON.stringify(doc ?? null).includes(JSON.stringify(mark))

/**
 * Whether a slate holds what was being put on it, or a suggestion for it does. landing: { userId, shareId (null: a new
 * slate of theirs), mark }.
 */
export async function onSlate({ slates, suggestions }, { userId, shareId, mark }) {
  if (!shareId) return Boolean(await slates.findOne({ userId, 'options.infographic.provenance.builtAt': mark }, { projection: { _id: 1 } }))
  if (holds(await slates.findOne({ shareId }, { projection: { nodes: 1, options: 1 } }), mark)) return true
  return (await suggestions.find({ shareId }).toArray()).some((row) => holds(row, mark))
}

/** bills: when-made.mjs createBills; made(landing): onSlate. */
export function createKeptPlans({ plans, bills, made, newId, now = Date.now }) {
  // a plan whose bill was settled without it (its server stopped) is gone, though its document is still there
  const usable = async (row) => (row && (!row.bill || await bills().waiting(row.bill)) ? row : null)
  const quiet = (what) => (error) => console.error(`[infographics] ${what}`, error.message)
  /** One that was marked as shown (seen: when-made.mjs shown) is charged where it is. */
  async function chargeShown(row, seen) {
    // (nobody pays for it: only its time is new)
    if (!row.bill) await plans().updateOne({ _id: row._id }, { $set: { expiresAt: new Date(now() + SEEN_MS) } }).catch(quiet('a plan could not be marked'))
    if (!seen?.past) return null
    // the plan is theirs now, whatever becomes of its bill. What cannot be written at once (also when this server stops here)
    // is charged by Keep or by the call tick, so it is said all the same. The plan first: one that still named a bill that
    // is settled would be gone, and what was paid for could not be kept.
    try {
      await plans().updateOne({ _id: row._id }, { $unset: { bill: '' }, $set: { expiresAt: new Date(now() + SEEN_MS) } })
      await bills().settle(row.bill, true)
    } catch (error) { quiet('a preview that was shown could not be charged yet')(error) }
    return { route: seen.route, inside: seen.inside, free: seen.free }
  }
  return {
    /** bill: the running request's (context.mjs currentAIAction().bill), or null where the person is not charged. */
    async put(userId, plan, { key = null, bill = null } = {}) {
      const _id = newId()
      await plans().insertOne({ _id, userId, plan, ...(key && { key }), ...(bill && { bill }), createdAt: new Date(now()), expiresAt: new Date(now() + KEEP_MS) })
      return _id
    },
    /** The newest one made for the same request, or null. → { planId, plan } */
    async find(userId, key) {
      const row = await usable(await plans().findOne({ userId, key, expiresAt: { $gt: new Date(now()) } }, { sort: { createdAt: -1 } }))
      if (!row) return null
      // it is on somebody's screen again (drop, since)
      await plans().updateOne({ _id: row._id }, { $set: { askedAt: now() } }).catch(quiet('a plan could not be marked'))
      return { planId: row._id, plan: row.plan }
    },
    async get(userId, planId) {
      return (await usable(await plans().findOne({ _id: planId, userId, expiresAt: { $gt: new Date(now()) } })))?.plan || null
    },
    /**
     * One the person will not use (Discard, or a change that can never be used): nothing was made, so what it holds goes
     * back now. One being put on a slate, or paid for already, is left as it is. canceled: its person canceled, or closed the
     * page, before they saw it. since (a time): not when it was asked for again after that. failed(): it is one of the day's
     * failures, not a discarded or canceled preview (when-made.mjs giveUp). → whether it was given up
     */
    async drop(planId, { userId = null, canceled = false, since = null, failed = () => {} } = {}) {
      const row = await plans().findOne({ _id: planId, ...(userId && { userId }) })
      if (since !== null && row?.askedAt > since) return false
      const given = row?.bill ? await bills().giveUp(row.bill, { canceled }) : null
      if (!given) return false
      if (given.failure) failed()
      await plans().deleteOne({ _id: planId })
      return true
    },
    /**
     * The finished pages of these plans are shown to their person together, or none is: when one was given up, or its time ran
     * out, there is nothing to show any more, nothing is charged, and the others wait as they did (→ null). When they have no
     * more free previews today (when-made.mjs shown) each is charged now, kept or not, and stays theirs to keep:
     * → for each { route, inside, free } (who pays; free: when-made.mjs), or null.
     */
    async shownAll(planIds) {
      const rows = await Promise.all(planIds.map((planId) => plans().findOne({ _id: planId })))
      if (!(await Promise.all(rows.map(usable))).every(Boolean)) return null
      const seen = await Promise.all(rows.map((row) => (row.bill ? bills().shown(row.bill) : null)))
      if (rows.some((row, i) => row.bill && !seen[i])) {
        // given up between the two
        await Promise.all(rows.map((row, i) => (seen[i]?.first ? bills().unshown(row.bill) : null)))
        return null
      }
      return Promise.all(rows.map((row, i) => chargeShown(row, seen[i])))
    },
    /** The same for one; { gone: true } when there is nothing to show any more. */
    async shown(planId) {
      const all = await this.shownAll([planId])
      return all ? all[0] : { gone: true }
    },
    /** The bill of a plan, or null when there is none to settle. */
    billOf: async (planId) => (await plans().findOne({ _id: planId }))?.bill ?? null,
    /**
     * Says what is about to be put on a slate: a kept plan (planId), or what a bill's request just made (bill).
     * → { made(), failed(error) }, one of which is called when it is over, or null when it can no longer be used. Neither
     * throws: what cannot be written now is settled by the call tick, which looks at the slate. failed() says what became
     * of it: 'made' (it is on the slate and only the answer was lost), 'nothing', or null when it may still get there.
     */
    async landing({ userId, planId = null, bill = null, shareId = null, mark, once = false }) {
      if (planId) {
        // given up (Discard) or used once since it was read
        const row = await plans().findOne({ _id: planId, userId })
        if (!row) return null
        bill ??= row.bill ?? null
      }
      const landing = { id: newId(), userId, shareId, mark }
      if (bill && !await bills().expect(bill, landing, LANDING_MS)) return null
      const settled = async () => {
        if (bill) await bills().settle(bill, true).catch(quiet('a bill could not be settled yet'))
        // paid for: another look of the same plan is free, as it always was; a change asked for in words is used once
        if (planId) await (once ? plans().deleteOne({ _id: planId }) : plans().updateOne({ _id: planId }, { $unset: { bill: '' } })).catch(quiet('a plan could not be marked'))
      }
      return {
        made: settled,
        async failed(error = null) {
          if (!bill) return null
          try {
            if (await made(landing)) { await settled(); return 'made' }
            // a picture is made for one place, so it is given up now
            if (!planId) { await bills().settle(bill, false); return 'nothing' }
            // refused, so it is not on its way: the plan can still be put somewhere, and its bill waits with it
            if (!(error?.status >= 400 && error.status < 500)) return null
            await bills().unexpect(bill, landing)
            return 'nothing'
          } catch (wrong) {
            quiet('a bill could not be settled yet')(wrong)
            return null
          }
        },
      }
    },
  }
}

// what became of a landing that ended in an error (failed() above)
const failures = new WeakMap()
/** 'made', 'nothing', null (only the slate can say), or undefined when error was no landing's. */
export const landedOf = (error) => (error instanceof Object ? failures.get(error) : undefined)

/** Puts something on a slate and settles who pays for it. landing: createKeptPlans' (null: gone). gone(): the refusal. */
export async function landAndSettle(landing, land, gone) {
  if (!landing) throw gone()
  let landed
  try {
    landed = await land()
  } catch (error) {
    const became = await landing.failed(error)
    if (error instanceof Object) failures.set(error, became)
    throw error
  }
  await landing.made()
  return landed
}
