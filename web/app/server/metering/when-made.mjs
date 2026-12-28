// A person is charged for an infographic only when one was made (owner, 2026-12-21: "let's not charge with nothing is
// made"), and so for a picture (owner, 2026-12-28: methods/stabilityai.js, charged once it is stored). Nothing is charged and given back: the charge waits until it is known whether there is one.
//
// While such a request runs, the money it may cost stays set aside, whole, on every count it was taken on: the person's
// day and month, their network address, their team's pool or wallet, and Cloud's own day and month. What each provider
// call cost is added up on one document in meterHolds, the request's bill. Then the bill is settled, once:
//   made     the counts and the wallet are charged what it cost, with one line in the ledger;
//   nothing  the person is charged nothing, and their request comes back. Slatebox paid the provider: it is shown as ours
//            (unchargedMicros, and route 'absorbed' on its events, record.mjs), and it stays under the caps it was asked under.
//            On the free agent allowance it stays on the person's day, their network address and Cloud's shared budget, as
//            for every free request that made nothing (nothing-made.mjs). On credits or a balance their counts and wallet get
//            all of it back, and it is absorbed, like a failed attempt (absorbed.mjs), never in the budget free use shares.
// A plan is kept 30 minutes for the person to use (state 'waiting', holding only what it cost): using it is what charges
// them.
//
// Nothing on a slate is one of three things, counted apart (unmade-limit.mjs). A failure: nothing was made, or it never reached
// the person. It is never charged and counts against no allowance. A discarded preview: the finished thing was shown (shown
// below), and they did not keep it. Only so many of those a day are free: past that a request's bill is marked `past`, and
// showing it is what charges the person. Its failure still charges nobody. A canceled one: the person canceled, or closed the
// page, before they saw it. It is neither of the two; many in a row make their own person wait a little, as failures do.
//
// Exactly once, whatever stops half way. Each row keeps an entry for every bill open on it, with how much that bill holds
// there. Taking money writes the entry in the same update, and settling removes it in the same update as the change it
// makes, so an update sent twice, by two servers, or landing late finds no entry and changes nothing. The bill's state is
// decided by one conditional update, and that is the truth when an answer is lost. The server running a request marks its
// bill; the call tick (sweep) settles one that was quiet for QUIET_MS as nothing made, ends one whose plan ran out, and
// finishes one that was being settled. Until then the money stays held, never too little.
//
// A row gives back no more than it still holds, and never what other open bills hold there (givenBack): a server of an
// earlier release clears held money after 15 minutes whoever holds it, and a count under zero would be money from nothing.
//
// Failing on purpose is not free spending: the caps above count it, many failures in a row make their own person wait a little
// (unmade-limit.mjs pausedFor, and a line in our log), and a message may have TRIES of them failed or running. A person who
// pays may cost us PAYER_MICROS a day in ones that failed or were canceled (oursMicros on their count of the day), and
// everybody's together as much as other requests that made nothing (unmadeMicros, a count of its own, so that neither uses up
// what the other may be given back): past that, free ones pause for the day, and whoever pays goes on. What one
// may cost is taken on both before it starts and before it uses more (unmadeHeldMicros), never only looked at. Discarded
// previews: on the free agent allowance `perPerson` are counted, and `perAddress` for a network address; on credits or a
// balance `perPayer`, whatever others on the network do. Those running or waiting count toward a person's, so many at once
// cannot pass it. A network address's counts those that ended. One message of Ask Slatebox is one failure and one discarded
// preview at most, whatever its program does: the row keeps the messages that are counted on it (asks, discardedAsks), and
// counts none twice. A try after a failed one takes that failure's place (`again`), so there is none when it is made.
//
// coll(name): the raw MongoDB collections holds (meterHolds), counters (meterTotals), wallets, events (meterEvents) and
// ledger (walletLedger), or stand-ins with the same methods (scripts/fixtures/mongo-lite.mjs).
import { guardFilter } from './holds.mjs'
import { debit } from './ledger.mjs'
import { dayKey, monthKey } from './policy.mjs'
import { QUIET_MS } from './hold-leases.mjs'
import { givenBackMost } from './nothing-made.mjs'
import { DEFAULT_NOTHING_MADE, isPicture, oursWords, PAYER_MICROS, pausedFor, picturesPausedWords, ROW_MS, rowOf, triesWords, TRY_MICROS } from './unmade-limit.mjs'

/** How many infographics of one request may have failed or be running (methods/ai/exec-chat.mjs: the first try, and three more). */
export const TRIES = 4
/** One of a request's plans was given back while it runs: one of its tries, and the failure the next one takes the place of. */
export const failedTry = (tries) => Object.assign(tries, { failed: true, n: tries.n + 1 })
// How long a bill that was settled for a server that stood still while it opened it is kept: what that server still writes
// on the counts when it goes on, even if it stops again right after, is taken off them by the next tick.
const OPENING_MS = 30 * 60_000

/** The routes a person is charged on, one way or another: the free agent allowance, credits (Pro, a pool), a balance. */
export const chargesPerson = (action) => ['free', 'balance'].includes(action?.route) || (action?.route === 'allowance' && action?.hold?.agent === true)

const clean = (name) => String(name).replace(/[^A-Za-z0-9]/g, '_')
/** What those of people on credits or a balance that run, or wait to be kept, may still cost us: on the person's count of the day and on everybody's. */
const OURS = 'unmadeHeldMicros'
/** The same for free pictures, on the person's count and their address's (unmade-limit.mjs freePicturesMicros). */
const LOST = 'lostHeldMicros'
const nonZero = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v))

/**
 * What a bill is for, kept on its document so any server can settle it.
 * route: 'allowance' (the free agent allowance) | 'free' (credits) | 'balance'. place: the caller's network address as it
 * is counted (address-store.mjs), or null. inside: it runs in a request of Ask Slatebox, which is charged for itself.
 * what: the text it is made from, as a hash, or null.
 */
export function billTerms({ route, payer, feature, at, inside = false, place = null, tier = null, field = null, counted = false, draft = false, guestShare = false, addressKey = null, monthCounter = null, pro = false, what = null }) {
  const day = dayKey(at)
  const month = monthKey(at)
  const own = `user:${payer.id}`
  return {
    route, feature, at, asker: payer.asker ?? payer.id, ...(inside && { inside: true }), ...(what && { what }),
    ...(route === 'allowance' && { tier, field, counted, guestShare }), ...(route === 'free' && { draft, pro }),
    keys: {
      global: `global:${month}`, globalDay: `global:${day}`,
      ...(route !== 'balance' && { day: `${own}:${day}` }), ...(route === 'free' && { month: monthCounter || `${own}:${month}` }),
      ...(route === 'allowance' && addressKey && { address: addressKey }), ...(route === 'balance' && { wallet: `${payer.type}:${payer.id}` }),
    },
    // counted for the person who asked, whoever pays; discarded previews also for their network, only on the free agent allowance
    unmade: { person: `user:${payer.asker ?? payer.id}:unmade:${day}`, ...(place && route === 'allowance' && { address: `address:unmade:${place}:${day}` }) },
  }
}

/** What a bill settled as nothing made was: 'discarded' (its finished preview was shown), 'canceled' (they did not wait to see it), 'failed', or null when nothing was tried. */
const endedAs = ({ again = null }, { costMicros = 0, tried = false, stopped = false, opening = null, shown = false, canceled = false } = {}) => (shown ? 'discarded' : canceled ? 'canceled'
  // it cost something, it took a failure's place, or its server stopped in the middle, when a call may have been paid for that nobody saw answered
  : costMicros > 0 || tried || Boolean(again) || (stopped && !opening) ? 'failed' : null)

/** Every row a bill touches: { store, key, held: the fields its money is held in, cloud?, ask? (what a failure or a discard on it is of), person? (their count of the day), inc(made) } */
function rowsOf(terms, bill = {}) {
  const { route, feature, tier, field, counted, guestShare, draft, pro, keys, unmade, ask = null } = terms
  const { byKind = {}, costMicros: cost = 0, ownServed = false } = bill
  const spent = cost > 0
  const kinds = (prefix) => Object.fromEntries(Object.entries(byKind).map(([kind, micros]) => [`${prefix}.${kind}`, micros]))
  const ours = (made) => (made ? {} : { unchargedMicros: cost })
  const shared = { freeMicros: cost, ...kinds('freeByKind') }
  // its request goes back when nothing was made, or when the person's own connection answered it (req.js)
  const back = (made) => counted && (!made || (ownServed && !spent))
  const ending = (made) => (made ? null : endedAs(terms, bill))
  const rows = []
  if (route === 'allowance') {
    const agent = { freeMicros: cost, allowanceMicros: cost }
    // a picture nobody got takes nothing of the person's own day, its money neither (the lead, 2026-12-28); Cloud's day knows of it
    const theirs = (made) => (made || !isPicture(feature) ? { agentMicros: cost } : {})
    rows.push(
      { store: 'counters', key: keys.day, held: ['agentHeldMicros'], inc: (made) => ({ allowanceMicros: cost, ...theirs(made), ...(back(made) && { [field]: -1 }) }) },
      ...(keys.address ? [{ store: 'counters', key: keys.address, held: guestShare ? ['agentHeldMicros'] : [], inc: (made) => ({ ...(guestShare && theirs(made)), ...(back(made) && { [field]: -1 }) }) }] : []),
      { store: 'counters', key: keys.globalDay, cloud: true, held: ['agentHeldMicros', ...(guestShare ? ['agentGuestHeldMicros'] : [])], inc: (made) => ({ ...agent, agentMicros: cost, ...(guestShare && { agentGuestMicros: cost }), ...(counted && spent && { agentUses: 1, [`agentUsesBy.${tier}`]: 1 }), ...ours(made) }) },
      { store: 'counters', key: keys.global, cloud: true, held: ['heldMicros'], inc: (made) => ({ ...shared, allowanceMicros: cost, [`allowanceByFeature.${clean(feature)}`]: cost, ...ours(made) }) },
    )
  } else {
    // taken on both of our ceilings (OURS) before it starts, given back when it ends
    if (route === 'free') {
      rows.push(
        { store: 'counters', key: keys.day, held: ['heldMicros'], inc: (made) => ({ ...(made && { freeMicros: cost }), ...(!made && draft && { aiActions: -1 }) }) },
        { store: 'counters', key: keys.month, held: ['heldAiMicros'], inc: (made) => (made ? { aiMicros: cost } : {}) },
      )
    } else rows.push({ store: 'wallets', key: keys.wallet, held: ['heldMicros'], inc: () => ({}) })
    // made: on credits as record.mjs counts them, a balance on neither. Nothing made: Slatebox's own, absorbed. The day's
    // ceilings count what failed or was canceled, never on the one for failed attempts (absorbed.mjs): what somebody's infographics
    // came to takes no retry, and no request given back, from anybody else. Discarded previews have their number a day instead.
    const absorbed = (made, whole) => (whole ? { absorbedMicros: cost, ...kinds('absorbedByKind'), [`absorbedByRoute.${route}`]: cost }
      : ending(made) === 'discarded' ? {} : { unmadeMicros: cost })
    const cloud = (made, whole) => (!made ? { ...absorbed(made, whole), ...ours(false) }
      : route !== 'free' ? {} : pro ? { proMicros: cost, ...(whole && kinds('proByKind')) } : whole ? shared : { freeMicros: cost })
    rows.push(
      { store: 'counters', key: keys.global, cloud: true, held: route === 'free' ? [pro ? 'heldProMicros' : 'heldMicros'] : [], inc: (made) => cloud(made, true) },
      { store: 'counters', key: keys.globalDay, cloud: true, held: [OURS], inc: (made) => cloud(made, false) },
    )
  }
  if (unmade) {
    // what a free picture nobody got cost, which their own day knows nothing of: open stops new ones at so much of it
    const free = route === 'allowance' && isPicture(feature)
    const lost = (made) => (free && !made ? { lostMicros: cost } : {})
    rows.push({ store: 'counters', key: unmade.person, held: free ? [LOST] : route === 'allowance' ? [] : [OURS], ask, person: true, inc: (made) => ({ unmadeRunning: -1, ...(ending(made) === 'failed' && { unmade: 1 }), ...(ending(made) === 'discarded' && { discarded: 1 }),
      ...(route !== 'allowance' && ['failed', 'canceled'].includes(ending(made)) && { oursMicros: cost }), ...lost(made) }) })
    if (unmade.address) rows.push({ store: 'counters', key: unmade.address, held: free ? [LOST] : [], ask, inc: (made) => ({ ...(ending(made) === 'discarded' && { discarded: 1 }), ...lost(made) }) })
  }
  return rows
}

/** What a row's open bills hold in one of its fields, as the database adds it up. */
const heldThere = (field) => ({ $sum: { $map: { input: { $ifNull: ['$bills', []] }, as: 'one', in: { $cond: [{ $in: [field, { $ifNull: ['$$one.on', []] }] }, '$$one.held', 0] } } } })
/**
 * Taking micros off what entry holds on a row's fields: { filter, inc }, for one conditional update. What the row's other
 * open bills hold there stays held, whatever cleared the count meanwhile, so it is never under zero.
 */
function givenBack(doc, entry, micros) {
  const filters = [], inc = {}
  if (!micros) return { filter: {}, inc }
  for (const field of entry.on || []) {
    const all = doc.bills.reduce((sum, one) => sum + (one.on?.includes(field) ? one.held : 0), 0)
    const now = doc[field] || 0
    if (now >= all) {
      // checked when it is written, against the bills open then: bills closing at the same moment never wait for each other
      filters.push({ $expr: { $gte: [{ $ifNull: [`$${field}`, 0] }, heldThere(field)] } })
      inc[field] = -micros
    } else {
      // the count was cleared under them: put back to what the others hold, if nothing moved since it was read
      filters.push({ [field]: doc[field] ?? null, bills: doc.bills })
      inc[field] = all - micros - now
    }
  }
  return { filter: filters.length ? { $and: filters } : {}, inc }
}

/**
 * insertEvent: record.mjs's. madeCheck(landing) → whether the slate holds what was being put there when its server stopped
 * (infographics/kept.mjs onSlate); it may be a promise. onSettled(): a bill was settled, so Cloud's counts moved (alerts).
 */
export function createBills({ coll, insertEvent, newId, now = Date.now, madeCheck = async () => false, onSettled = () => {}, pauseMs = 40 }) {
  // the bills of the requests this server is running: id → hold
  const live = new Map()
  const holds = () => coll('holds')
  const counters = () => coll('counters')
  const wallets = () => coll('wallets')
  const ledger = () => coll('ledger')
  const events = () => coll('events')

  /** Tries again after an error: every write here is safe to send twice. */
  async function again(fn, tries = 3) {
    for (let n = 1; ; n += 1) {
      try { return await fn(n > 1) } catch (error) {
        if (n >= tries) throw error
        await new Promise((resolve) => setTimeout(resolve, pauseMs * n))
      }
    }
  }
  const entryIn = (doc, id) => doc?.bills?.find((entry) => entry.id === id) ?? null
  const entryOf = async (store, key, id) => entryIn(await coll(store).findOne({ _id: key }), id)

  // ---------- one row, one conditional update ----------
  /**
   * Opens the bill's entry on a row, with inc. inc.unmade -1 takes the place of the message's failure (ask) there, so it is
   * taken off only while the row holds that failure: another of the message's infographics may have taken its place
   * already. guards: the update's (holds.mjs).
   */
  async function openRow(id, { store, key, held: on, ask }, held, { unmade = 0, ...inc }, guards) {
    if (store === 'counters') {
      await again(() => coll(store).updateOne({ _id: key }, { $setOnInsert: { created: now() } }, { upsert: true }).catch((error) => { if (error?.code !== 11000) throw error }))
    }
    let was = null
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const there = unmade < 0 && Boolean((await again(() => coll(store).findOne({ _id: key })))?.asks?.includes(ask))
      // refused, and the failure is there or not as it was: the guards said no
      if (there === was) return false
      was = there
      const change = there ? { ...inc, unmade } : inc
      const opened = await again(async (retried) => {
        const { modifiedCount } = await coll(store).updateOne({ _id: key, 'bills.id': { $ne: id }, ...(unmade < 0 && { asks: there ? ask : { $ne: ask } }), ...guardFilter(guards) },
          { ...(Object.keys(change).length && { $inc: change }), $push: { bills: { id, held, on } }, ...(there && { $pull: { asks: ask } }), $set: { updated: now(), heldAt: now() } })
        return modifiedCount === 1 || (retried && Boolean(await entryOf(store, key, id)))
      })
      if (opened) return true
      if (!(unmade < 0)) return false
    }
    return false
  }
  async function growRow(id, { store, key, held: fields }, was, add, guards = []) {
    return again(async (retried) => {
      const { modifiedCount } = await coll(store).updateOne({ _id: key, bills: { $elemMatch: { id, held: was } }, ...guardFilter(guards) },
        { $inc: { ...Object.fromEntries(fields.map((field) => [field, add])), 'bills.$.held': add }, $set: { updated: now(), heldAt: now() } })
      return modifiedCount === 1 || (retried && (await entryOf(store, key, id))?.held === was + add)
    })
  }
  /** It goes on holding only `to` there. */
  async function shrinkRow(id, { store, key }, to) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const done = await again(async () => {
        const doc = await coll(store).findOne({ _id: key })
        const entry = entryIn(doc, id)
        if (!entry || entry.held <= to) return true
        const { filter, inc } = givenBack(doc, entry, entry.held - to)
        const { modifiedCount } = await coll(store).updateOne({ _id: key, bills: { $elemMatch: { id, held: entry.held } }, ...filter },
          { $inc: { ...inc, 'bills.$.held': to - entry.held }, $set: { updated: now(), heldAt: now() } })
        return modifiedCount === 1
      })
      if (done) return
    }
    throw new Error(`the count ${key} kept changing`)
  }
  /** Gives back what the bill holds there and makes its change, in one update that also takes its entry away. A failure is counted once for what it is of (ask). */
  async function closeRow(id, { store, key, ask }, { unmade, discarded, ...inc }, row = null) {
    // a bill has at most one of the two
    const [count, asks] = discarded ? ['discarded', 'discardedAsks'] : unmade ? ['unmade', 'asks'] : []
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const done = await again(async () => {
        const doc = await coll(store).findOne({ _id: key })
        const entry = entryIn(doc, id)
        if (!entry) return true
        const back = givenBack(doc, entry, entry.held)
        const already = Boolean(count) && Boolean(doc[asks]?.includes(ask))
        const more = (row && row(doc)) || {}
        const change = nonZero({ ...inc, ...(count && !already && { [count]: 1 }), ...back.inc, ...more.inc })
        const { modifiedCount } = await coll(store).updateOne({ _id: key, bills: { $elemMatch: { id, held: entry.held } }, ...(count && { [asks]: already ? ask : { $ne: ask } }), ...more.filter, ...back.filter },
          { ...(Object.keys(change).length && { $inc: change }), ...(count && !already && { $push: { [asks]: ask } }), $pull: { bills: { id } }, $set: { updated: now(), ...more.set } })
        return modifiedCount === 1
      })
      if (done) return
    }
    throw new Error(`the count ${key} kept changing`)
  }
  /** The wallet: what it holds goes back and what it is charged comes off, in one update; then the ledger's line. */
  async function closeWallet(id, { key }, chargeMicros, feature) {
    let locked = false
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const done = await again(async () => {
        const wallet = await wallets().findOne({ _id: key })
        const entry = entryIn(wallet, id)
        if (!entry) return true
        const back = givenBack(wallet, entry, entry.held)
        // A wallet being refunded is not debited just now. A refund ends at once where money is held, as it is for this bill, so
        // it is tried again, here or by the call tick: asking for a refund at that moment makes nothing free.
        locked = Boolean(wallet.refunding) && chargeMicros > 0
        if (locked) return false
        const out = debit({ balanceMicros: 0, refundableMicros: 0, ...wallet }, chargeMicros)
        const change = nonZero({ ...back.inc, balanceMicros: -out.debitedMicros, refundableMicros: out.refundableDeltaMicros })
        const { modifiedCount } = await wallets().updateOne(
          { _id: key, bills: { $elemMatch: { id, held: entry.held } }, balanceMicros: wallet.balanceMicros ?? null, refundableMicros: wallet.refundableMicros ?? null, refunding: wallet.refunding ?? null, ...back.filter },
          { ...(Object.keys(change).length && { $inc: change }), $pull: { bills: { id } }, $set: { updated: now() },
            // until its line is in the ledger, so a server that stops in between leaves enough to write it
            ...(out.debitedMicros && { $push: { unwritten: { id, micros: out.debitedMicros, refundableDeltaMicros: out.refundableDeltaMicros } } }) },
        )
        return modifiedCount === 1
      })
      if (locked) await new Promise((resolve) => { setTimeout(resolve, 25) })
      if (!done) continue
      const line = await again(async () => (await wallets().findOne({ _id: key }))?.unwritten?.find((one) => one.id === id))
      if (!line) return
      await again(() => ledger().insertOne({
        _id: `spend-${id}`, walletId: key, type: 'spend', idempotencyKey: `spend:${id}`, amountMicros: -line.micros,
        refundableDeltaMicros: line.refundableDeltaMicros, billId: id, note: `ai (${feature})`, created: now(),
      }).catch((error) => { if (error?.code !== 11000) throw error }))
      await again(() => wallets().updateOne({ _id: key }, { $pull: { unwritten: { id } } }))
      return
    }
    throw new Error(locked ? 'the balance is being refunded' : 'the balance kept changing')
  }

  // ---------- the bill ----------
  /**
   * The person's failures in a row (unmade-limit.mjs pausedFor), changed in the update that closes the bill there: one more
   * for a message that failed under their eyes (not one a stopped server or a wait that ran out left behind), however often
   * it tries, a picture only when its words were refused (theirs; not when the image service was out), and none once something was made. And when they canceled their last ones, one time for a message. filter: what it was worked out from still holds when it is written, so two that
   * fail at one moment are two. told.failed: it was such a failure.
   */
  const inARow = ({ terms, stopped, expired, ...bill }, made, told) => (doc) => {
    const picture = isPicture(terms.feature), mine = rowOf(picture)
    if (made) return { set: { ...(doc[mine.n] && { [mine.n]: 0 }), ...(!picture && doc.canceledAt?.length && { canceledAt: [] }) } }
    const ended = endedAs(terms, bill)
    if (ended === 'canceled') {
      if (doc.canceledAt?.length && doc.canceledBy === terms.ask) return {}
      told.canceled = true
      return { filter: { canceledAt: doc.canceledAt ?? null }, set: { canceledAt: [...(doc.canceledAt ?? []), now()].slice(-terms.limit.canceledInARow), canceledBy: terms.ask } }
    }
    if (stopped || expired || ended !== 'failed' || (picture && bill.theirs !== true)) return {}
    told.failed = true
    const fresh = !(doc[mine.n] > 0) || now() - doc[mine.at] > ROW_MS
    const another = !fresh && doc[mine.by] !== terms.ask
    return {
      ...(fresh && { filter: { [mine.n]: doc[mine.n] ?? null, [mine.at]: doc[mine.at] ?? null } }),
      ...(another && { filter: { [mine.by]: { $ne: terms.ask } }, inc: { [mine.n]: 1 } }),
      set: { ...(fresh && { [mine.n]: 1 }), [mine.at]: now(), [mine.by]: terms.ask, [mine.what]: terms.what ?? null },
    }
  }
  /** Many failures of one person in a row are ours to see: a line in the log at the first pause and at each one after it. */
  async function tellUs({ terms, costMicros }, canceled = false) {
    const row = await counters().findOne({ _id: terms.unmade.person })
    const { failuresInARow, pauseMinutes } = terms.limit
    if (canceled) {
      if (pausedFor({ canceledAt: row?.canceledAt }, terms.limit, { now: now(), what: 'any' }))
        console.error(`[infographics] ${row.canceledAt.length} previews in a row were canceled by one person (${terms.asker}): they wait ${pauseMinutes} minutes. Last: ${terms.feature}, ${costMicros} micros, paid by us. Not charged.`)
      return
    }
    const picture = isPicture(terms.feature), failed = row?.[rowOf(picture).n]
    if (!(failed >= failuresInARow)) return
    console.error(`[${picture ? 'pictures' : 'infographics'}] ${failed} in a row could not be made for one person (${terms.asker}): they wait ${pauseMinutes} minutes. Last: ${terms.feature}, ${costMicros} micros, paid by us. Not charged.`)
  }
  /**
   * Makes the bill's changes on every row, finishing what another try left. Safe to run twice, and by two servers at once.
   * swept: by the call tick, not by the server the bill is of.
   */
  async function apply(bill, swept = false) {
    const told = {}
    const made = bill.state === 'made'
    for (const row of rowsOf(bill.terms, bill)) {
      if (row.store === 'wallets') await closeWallet(bill._id, row, made ? bill.chargeMicros : 0, bill.terms.feature)
      else await closeRow(bill._id, row, nonZero(row.inc(made)), row.person && inARow(bill, made, told))
    }
    if (!made && bill.refs.length) {
      await again(() => events().updateMany({ ref: { $in: bill.refs } }, { $set: { route: 'absorbed', absorbedFrom: bill.terms.route, chargeMicros: 0, madeNothing: true } }))
    }
    // its server may still be opening it
    if (swept && bill.opening && now() - bill.opening < OPENING_MS) await again(() => holds().updateOne({ _id: bill._id }, { $set: { seen: now() } }))
    else await again(() => holds().deleteOne({ _id: bill._id }))
    if (told.failed || told.canceled) await tellUs(bill, told.canceled).catch((error) => console.error('[meter] failures in a row could not be read', error.message))
  }
  const OPEN = { $in: ['open', 'waiting'] }
  /**
   * Decides, once, whether something was made, and settles it. unlanded: only a plan nobody is putting on a slate, and not one that was shown past the free ones: it is charged (shown).
   * waitedOut: only one whose wait is over by then (a Keep may have just begun).
   * → the bill as it was settled (state 'made' or 'nothing'), or null when it was settled before (or is being used)
   */
  async function decide(id, made, { quietSince = null, ownServed = false, unlanded = false, waitedOut = null, swept = false, tried = false, theirs = false, canceled = false } = {}) {
    live.delete(id)
    // a call whose adding was not answered is on the bill before it is decided, or its cost would be on nobody's totals
    await addMissed(id)
    await again(() => holds().updateOne({ _id: id, state: unlanded ? 'waiting' : OPEN, ...(unlanded && { 'landings.0': { $exists: false }, $or: [{ past: { $ne: true } }, { shown: { $ne: true } }] }), ...(waitedOut && { until: { $lt: waitedOut } }), ...(quietSince && { seen: { $lt: quietSince } }) },
      { $set: { state: made ? 'made' : 'nothing', seen: now(), ...(ownServed && { ownServed: true }), ...(swept && { stopped: true }), ...(waitedOut && { expired: true }), ...(tried && { tried: true }), ...(theirs && { theirs: true }), ...(canceled && { canceled: true }) } }))
    const bill = await again(() => holds().findOne({ _id: id }))
    if (!bill || (bill.state !== 'made' && bill.state !== 'nothing')) return null
    await apply(bill, swept)
    onSettled()
    return bill
  }
  const settle = async (id, made, options) => (await decide(id, made, options))?.state ?? null
  /** Whether a settled bill is one of the day's failures. */
  const failed = (bill) => bill?.state === 'nothing' && Boolean(bill.terms.unmade) && endedAs(bill.terms, bill) === 'failed'

  /**
   * Nobody will use this plan, and nobody is putting it on a slate now. canceled: its person canceled it, or left, and did not wait to see it.
   * → { failure: whether it is one, not a discarded or canceled preview }, or null when it is in use or settled
   */
  async function giveUp(id, { canceled = false } = {}) {
    const bill = await decide(id, false, { unlanded: true, canceled })
    return bill?.state === 'nothing' ? { failure: failed(bill) } : null
  }

  /** A provider call answered after its bill was settled (its server was frozen for minutes): Slatebox's own cost, on every cap a free request is under. */
  async function late(terms, event) {
    const { unmade: _, again: _again, ...cloud } = terms
    Object.assign(cloud, { counted: false, draft: false })
    // once is enough, but for a server that stands still again in the middle of this: that try is settled without the call
    for (let n = 1; n <= 5; n++) {
      const id = `late-${event.ref}${n > 1 ? `-${n}` : ''}`
      await write(id, cloud, [event.ref])
      // its rows first: with its event there, whoever finishes it counts it on Cloud's day and month alike
      for (const row of rowsOf(cloud).filter((one) => one.cloud || cloud.route === 'allowance')) await openRow(id, row, 0, {}, [])
      await again(() => insertEvent(event))
      if (await note(id, event)) { await settle(id, false); return }
      await apply({ _id: id, state: 'nothing', terms: cloud, refs: [] })
      if (await settledWith(event.ref)) return
    }
    throw new Error('this server kept standing still while a call was written down')
  }
  /** Whether a call is on a bill that was settled with nothing made: its cost is on Cloud's totals. */
  const settledWith = (ref) => again(async () => (await events().findOne({ ref }))?.madeNothing === true)
  const write = (id, terms, calls = []) => again(() => holds().insertOne({ _id: id, state: 'open', seen: now(), opening: now(), terms, keys: { ...terms.keys, ...terms.unmade }, costMicros: 0, chargeMicros: 0, byKind: {}, refs: [], calls })
    .catch((error) => { if (error?.code !== 11000) throw error }))
  /** Names a call on the bill before its event is written, so one whose server stopped in between is still added (addMissed). → false when the bill is settled */
  const expectCall = (id, ref) => again(async () => (await holds().updateOne({ _id: id, state: 'open' }, { $addToSet: { calls: ref }, $set: { seen: now() } })).matchedCount === 1)
  async function addMissed(id) {
    const bill = await again(() => holds().findOne({ _id: id, state: 'open' }))
    for (const ref of (bill?.calls || []).filter((one) => !bill.refs.includes(one))) {
      const event = await again(() => events().findOne({ ref }))
      if (event && (event.billId === id || id.startsWith(`late-${ref}`))) await note(id, event, false)
    }
  }
  /** Adds one call to the bill. → false when the bill was settled already */
  const note = (id, { ref, kind, costMicros, chargeMicros }, running = true) => again(async () => {
    const { modifiedCount } = await holds().updateOne({ _id: id, state: 'open', refs: { $ne: ref } },
      { $inc: { costMicros, chargeMicros, [`byKind.${kind}`]: costMicros }, $push: { refs: ref }, ...(running && { $set: { seen: now() } }) })
    return modifiedCount === 1 || Boolean((await holds().findOne({ _id: id }))?.refs.includes(ref))
  })

  return {
    live,
    settle,
    /**
     * Opens a bill before anything is held. io: the meter's (holds.mjs); terms: billTerms. limit: unmade-limit.mjs's.
     * tries: the request's it runs inside (context.mjs triesOf), or null: that request is one of the day's failures at most, and
     * a try after a failed one takes its place, so none once it is made. A plan of that request that was refused (its numbers
     * had no source) and is planned again is given back first.
     * paid: the request it runs inside was charged for something itself. mostADay: what everybody's may cost us in a day (nothing-made.mjs givenBackMost).
     * reserve: what is taken on the two ceilings of ours before it starts, in the wallet's money on a balance (mostMicros, or what is left there, never under leastMicros).
     * → { refused: words, freeOnly? } (freeOnly: only what is free stops, so a balance goes on) when the request started TRIES already, or the person waits after many failures in a row
     *   (unmade-limit.mjs); else { id, reserved, ceilings (holds.mjs raiseHold's rows for the two), io, taken(), drop(), record(event, amounts), park(ms), settle(made) }
     */
    async open(io, terms, limit, tries = null, { paid = false, mostADay = givenBackMost(), reserve = { mostMicros: TRY_MICROS, leastMicros: TRY_MICROS } } = {}) {
      const id = newId()
      limit = { ...DEFAULT_NOTHING_MADE, ...limit }
      for (const refused of tries?.refused.splice(0) ?? []) {
        // one that cannot be given back now waits for the call tick
        const given = await giveUp(refused).catch((error) => { console.error('[meter] a plan could not be given back yet', error.message); return null })
        if (given?.failure) failedTry(tries)
      }
      if (tries && tries.n >= TRIES) return { refused: triesWords(TRIES) }
      const today = await io.get('counters', terms.unmade.person)
      const wait = pausedFor(today, limit, { now: now(), what: terms.what, ask: tries?.ask, paid, picture: isPicture(terms.feature) })
      if (wait) return { refused: wait }
      // on credits or a balance it would be ours whole if nothing came of it: not past the day's ceilings for that
      const pays = terms.route !== 'allowance'
      const picture = isPicture(terms.feature)
      // A stranger's failures never stop somebody who pays (owner): everybody's ceiling is for free use only. Whoever pays (a balance,
      // Slatebox Pro, a Business team, which is Pro here: pool.mjs) has their own one, and counts on everybody's.
      const payer = terms.route === 'balance' || terms.pro === true
      const everybody = { sum: { unmadeMicros: 1, [OURS]: 1 }, max: mostADay }
      const own = { sum: { oursMicros: 1, [OURS]: 1 }, max: PAYER_MICROS }
      const least = Math.max(1, reserve.leastMicros)
      const left = ({ sum, max }, row) => max - Object.keys(sum).reduce((all, field) => all + (row?.[field] || 0), 0)
      const noPlace = (cloud) => (payer || left(everybody, cloud) >= least ? null : oursWords(mostADay - (cloud?.unmadeMicros || 0) < least ? 'everybody' : 'crowded', { paid, picture }))
      const full = pays && noPlace(await io.get('counters', terms.keys.globalDay))
      if (full) return { refused: full }
      // one message is one failure, also when midnight passes in the middle of it
      terms = { ...terms, limit, ask: tries ? tries.ask ??= id : id, unmade: tries ? tries.unmade ??= terms.unmade : terms.unmade }
      const before = tries?.failed ?? false
      if (tries) Object.assign(tries, { failed: false, n: tries.n + 1 })
      let trying = Boolean(tries)
      /** It ended with something, or cost nothing: not one of the request's failed tries. */
      const notFailed = () => { if (trying) tries.n -= 1; trying = false }
      if (before) terms = { ...terms, again: true }
      const rows = new Map(rowsOf(terms).map((row) => [row.key, row]))
      const held = new Map()
      let ready = false
      let tried = false // a call was sent that got no answer: nothing on its bill, and a try all the same
      let theirs = false // it was refused for what it says, not because the service was out
      let past = false // over the day's discarded previews that cost nothing
      const unit = (row, inc) => Math.abs(row.held.length ? inc[row.held[0]] || 0 : 0)
      const others = (row, inc) => Object.fromEntries(Object.entries(inc).filter(([field]) => !row.held.includes(field)))
      const take = async (key, inc, guards) => {
        const row = rows.get(key)
        if (!await openRow(id, row, unit(row, inc), inc, guards)) return false
        held.set(key, unit(row, inc))
        return true
      }
      const grow = async (key, add, guards) => {
        if (!await growRow(id, rows.get(key), held.get(key), add, guards)) return false
        held.set(key, held.get(key) + add)
        return true
      }
      const shrink = async (key, to) => {
        await shrinkRow(id, rows.get(key), to)
        held.set(key, to)
      }
      const close = async (made, options) => {
        const done = await decide(id, made, { ...options, tried, theirs })
        // settled while this server stood still: what it wrote on the rows since is taken off them again
        if (!done && !ready) await apply({ _id: id, state: 'nothing', terms, refs: [] })
        const failure = failed(done)
        if (failure && tries) tries.failed = true
        if (done && !failure) notFailed()
        return done?.state ?? null
      }
      const drop = () => close(false).catch((error) => console.error('[meter] a bill could not be closed yet', error.message))
      const bill = {
        id, terms, drop,
        unanswered: () => { tried = true },
        wordsRefused: () => { theirs = true },
        // the meter's io, whose holds are taken, raised and lowered on the bill's own entries
        io: {
          get: io.get,
          incIf: (_store, key, inc, guards) => (held.has(key) ? grow(key, unit(rows.get(key), inc), guards) : take(key, inc, guards)),
          async add(_store, key, fields) {
            const row = rows.get(key)
            if (ready) { await shrink(key, held.get(key) - unit(row, fields)); return }
            await closeRow(id, row, others(row, fields))
            held.delete(key)
          },
        },
        /** Its money is held: the rows it has nothing on yet are opened, so settling it can count there. */
        async taken() {
          for (const key of rows.keys()) if (!held.has(key)) await take(key, {}, [])
          const { matchedCount } = await again(() => holds().updateOne({ _id: id, state: 'open' }, { $set: { seen: now(), ...(past && { past: true }) }, $unset: { opening: '' } }))
          if (!matchedCount) throw new Error('this server stood still while a request started')
          ready = true
        },
        /** One provider call. → false for a ref recorded before */
        async record(asked, amounts, hold) {
          const event = { ...asked, costMicros: amounts.costMicros, chargeMicros: amounts.chargeMicros, billId: id }
          if (await expectCall(id, event.ref)) {
            let unsure = false
            const fresh = await again(() => insertEvent(event).catch((error) => { unsure = true; throw error }))
            if (!fresh && !unsure) return false
            if (await note(id, event)) return true
          }
          hold.freed = true
          // it stood still just after the event was written: whoever settled the bill counted this call
          if (!await settledWith(event.ref)) await late(terms, event)
          return true
        },
        /** The request ended with something the person may use for ms: it goes on holding only what it cost. */
        async park(ms, { ownServed = false } = {}) {
          live.delete(id)
          notFailed()
          await addMissed(id)
          const owed = (await again(() => holds().findOne({ _id: id })))?.[terms.route === 'balance' ? 'chargeMicros' : 'costMicros'] ?? 0
          for (const [key, micros] of held) if (rows.get(key).held.length && micros > owed) await shrink(key, owed)
          await again(() => holds().updateOne({ _id: id, state: 'open' }, { $set: { state: 'waiting', until: now() + ms, seen: now(), ...(ownServed && { ownServed: true }) } }))
        },
        settle: close,
        watch: (hold) => live.set(id, hold),
      }
      await write(id, terms)
      try {
        const { person, address } = terms.unmade
        const most = terms.route === 'allowance' ? limit.perPerson : limit.perPayer
        const start = { unmadeRunning: 1, ...(terms.again && { unmade: -1 }) }
        /** Its place on the person's count: one of the day's free previews where there are any, else marked as past them. */
        const takePerson = async (more, guards, mine) => {
          const place = address && limit.freePreviews === true ? await io.get('counters', address) : null
          const free = limit.freePreviews === true && (mine?.discarded || 0) + (mine?.unmadeRunning || 0) < most && !(address && (place?.discarded || 0) >= limit.perAddress)
            && await take(person, { ...more, ...start }, [{ sum: { discarded: 1, unmadeRunning: 1 }, max: most - 1 }, ...guards])
          past = !free
          return free || take(person, { ...more, ...start }, guards)
        }
        if (pays) {
          // both are taken here, each in one conditional update, before anything is asked of a model: never only looked at
          const cloud = terms.keys.globalDay
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const [day, all] = await Promise.all([io.get('counters', person), io.get('counters', cloud)])
            const refused = left(own, day) < least ? oursWords(PAYER_MICROS - (day?.oursMicros || 0) < least ? 'person' : 'running', { paid, picture }) : noPlace(all)
            if (refused) { await drop(); return { refused } }
            const micros = Math.max(least, Math.min(reserve.mostMicros, left(own, day), payer ? Infinity : left(everybody, all)))
            const within = ({ sum, max }) => ({ sum, max: max - micros })
            if (!await take(cloud, { [OURS]: micros }, payer ? [] : [within(everybody)])) continue
            if (await takePerson({ [OURS]: micros }, [within(own)], day)) {
              bill.reserved = micros
              bill.ceilings = [{ key: person, fields: [OURS], caps: [{ ...own, held: OURS }] }, { key: cloud, fields: [OURS], caps: payer ? [] : [{ ...everybody, held: OURS, shared: true }] }]
              return bill
            }
            await closeRow(id, rows.get(cloud), {})
            held.delete(cloud)
          }
          await drop()
          return { refused: oursWords('running', { paid, picture }) }
        }
        if (picture) {
          // free, and nothing of it would be on their own day: what it may cost is taken here before it starts, for them and for their address
          const mine = { sum: { lostMicros: 1, [LOST]: 1 }, max: limit.freePicturesMicros }, near = { ...mine, max: limit.freePicturesMicrosPerAddress }
          const stops = (cap, row, why) => (left(cap, row) >= least ? null : cap.max - (row?.lostMicros || 0) < least ? picturesPausedWords({ network: why === 'crowded' }) : oursWords(why, { paid, picture }))
          const within = ({ sum, max }) => ({ sum, max: max - least })
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const [day, there] = await Promise.all([io.get('counters', person), address ? io.get('counters', address) : null])
            const refused = stops(mine, day, 'running') || (address ? stops(near, there, 'crowded') : null)
            if (refused) { await drop(); return { refused, freeOnly: true } }
            if (address && !await take(address, { [LOST]: least }, [within(near)])) continue
            if (await takePerson({ [LOST]: least }, [within(mine)], day)) return bill
            if (address) { await closeRow(id, rows.get(address), {}); held.delete(address) }
          }
          await drop()
          return { refused: oursWords('running', { paid, picture }), freeOnly: true }
        }
        if (!await takePerson({}, [], await io.get('counters', person))) throw new Error(`the count ${person} kept changing`)
        return bill
      } catch (error) {
        await drop()
        throw error
      }
    },
    /** What is about to be put on a slate ({ id, ... }: two may be at once), so a server that stops in the middle leaves enough to see whether it got there. → false when the bill is settled */
    expect: (id, landing, ms) => again(async () => (await holds().updateOne({ _id: id, state: 'waiting' }, { $addToSet: { landings: landing }, $max: { until: now() + ms } })).matchedCount === 1),
    /** It is not being put there after all (the slate refused it). */
    unexpect: (id, landing) => again(() => holds().updateOne({ _id: id, state: 'waiting' }, { $pull: { landings: { id: landing.id } } })),
    giveUp,
    /**
     * The finished thing a waiting bill is for was shown to its person: from now on it is a discarded preview when they do not
     * keep it, never a failure. → { past, free, route, inside } (past: no free one is left today, or none ever is (free false),
     * so its caller settles it as made now; first: it was not marked so before), or null when nothing waits
     */
    async shown(id) {
      const { modifiedCount } = await again(() => holds().updateOne({ _id: id, state: 'waiting', shown: { $ne: true } }, { $set: { shown: true } }))
      const { matchedCount } = await again(() => holds().updateOne({ _id: id, state: 'waiting' }, { $set: { shown: true } }))
      const bill = matchedCount ? await again(() => holds().findOne({ _id: id })) : null
      if (!bill) return null
      if (bill.terms.unmade) await again(() => counters().updateOne({ _id: bill.terms.unmade.person, $or: [{ failedInARow: { $gt: 0 } }, { 'canceledAt.0': { $exists: true } }] }, { $set: { failedInARow: 0, canceledAt: [] } }))
      return { past: bill.past === true, free: bill.terms.limit?.freePreviews === true, route: bill.terms.route, inside: bill.terms.inside === true, first: modifiedCount === 1 }
    },
    /** It was not sent after all: what it was to be shown with is gone. */
    unshown: (id) => again(() => holds().updateOne({ _id: id, state: 'waiting' }, { $unset: { shown: '' } })),
    /** Who would pay a bill that is not settled yet: { route, inside } (billTerms), else null. */
    async payerOf(id) {
      const bill = await holds().findOne({ _id: id, state: OPEN })
      return bill ? { route: bill.terms.route, inside: bill.terms.inside === true } : null
    },
    /** The plans of a person that wait to be used, with what each holds (waiting-plans.mjs). */
    waitingOf: async (userId) => (await holds().find({ state: 'waiting', 'terms.asker': userId }).toArray())
      .map(({ terms, costMicros, chargeMicros }) => ({ route: terms.route, keys: terms.keys, costMicros, chargeMicros, counted: terms.counted === true, draft: terms.draft === true })),
    /** Whether a bill still waits for its plan to be used. */
    waiting: async (id) => Boolean(await holds().findOne({ _id: id, state: 'waiting', until: { $gt: now() } })),
    /** Marks this server's running requests as running, and tells the ones settled without them to stop. */
    async beat() {
      const ids = [...live.keys()]
      if (!ids.length) return
      const { matchedCount } = await holds().updateMany({ _id: { $in: ids }, state: 'open' }, { $set: { seen: now() } })
      if (matchedCount >= ids.length) return
      const open = new Set((await holds().find({ _id: { $in: ids }, state: 'open' }).toArray()).map((bill) => bill._id))
      for (const id of ids) if (!open.has(id) && live.has(id)) { live.get(id).freed = true; live.delete(id) }
    },
    /** Settles what a stopped server left, and the plans nobody used. → how many */
    async sweep() {
      const quietSince = now() - QUIET_MS
      let n = 0
      for (const bill of await holds().find({ state: { $exists: true }, $or: [{ state: 'waiting', until: { $lt: now() } }, { state: { $ne: 'waiting' }, seen: { $lt: quietSince } }] }).toArray()) {
        try {
          if (bill.state === 'waiting') {
            // shown past the day's free ones, and its server stopped before it was charged
            let there = bill.past === true && bill.shown === true
            for (const landing of bill.landings || []) there ||= await madeCheck(landing)
            await settle(bill._id, Boolean(there), { waitedOut: now() })
          }
          else if (bill.state === 'open') await settle(bill._id, false, { quietSince, swept: true })
          else await apply(bill, true)
          n += 1
        } catch (error) {
          console.error('[meter] a bill could not be settled yet', error.message)
        }
      }
      return n
    },
  }
}
