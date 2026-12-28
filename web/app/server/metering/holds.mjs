// Holds: before an AI request is sent, the most it may spend is set aside, on the person's
// day and month counters and the global month (free route) or on the wallet (balance route),
// each with one conditional update. Requests running at the same time therefore cannot pass a
// cap that each of them checked alone. Spending moves money from the hold to the real
// counters; whatever is left is released when the request ends.
//
// io: { get(store, key) → doc | null, incIf(store, key, inc, guards, now) → boolean,
//       add(store, key, fields, now) }. Stores: 'counters' (MeterTotals, created on first use)
// and 'wallets' (Wallets, never created here).
import { dayKey, monthKey } from './policy.mjs'
import { debit } from './ledger.mjs'
import { releaseAllowance } from './allowance.mjs'
import { releaseAgentAllowance } from './agent-allowance.mjs'

// A guard is { sum: { field: weight }, max } (the weighted sum, missing fields as 0, is at most
// max), { absent: field } or { notTrue: field }.
export function guardsPass(doc = {}, guards = []) {
  return guards.every(guard => {
    if (guard.absent) return doc[guard.absent] === undefined || doc[guard.absent] === null
    if (guard.notTrue) return doc[guard.notTrue] !== true
    return Object.entries(guard.sum).reduce((total, [field, weight]) => total + weight * (doc[field] || 0), 0) <= guard.max
  })
}

// The same guards as a Mongo filter, for updateOne.
export function guardFilter(guards = []) {
  const and = guards.map(guard => {
    if (guard.absent) return { [guard.absent]: null }
    if (guard.notTrue) return { [guard.notTrue]: { $ne: true } }
    const terms = Object.entries(guard.sum).map(([field, weight]) => ({ $multiply: [{ $ifNull: ['$' + field, 0] }, weight] }))
    return { $expr: { $lte: [{ $add: terms }, guard.max] } }
  })
  return and.length ? { $and: and } : {}
}

const refuse = code => ({ ok: false, code })
const negate = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, -v]))

async function applyAll(io, steps, now) {
  const done = []
  for (const [store, key, inc, guards] of steps) {
    if (!await io.incIf(store, key, inc, guards, now)) {
      for (const [s, k, i] of done.reverse()) await io.add(s, k, negate(i), now)
      return false
    }
    done.push([store, key, inc])
  }
  return true
}

/**
 * The free route. Sets aside min(ceiling, what is left today, this month and in the global
 * month up to the AI pause) and, for a draft, one of today's drafts. With `address`
 * ({ id, perDay, code }: the guest route), the draft is also one of the network address's
 * drafts today, so many accounts on one machine share them. With `enforceGlobal: false` (Pro
 * credits: paying people are not paused by the shared budget), the global month neither caps the
 * hold nor counts it in the shared budget: it is set aside as heldProMicros, apart from the
 * heldMicros the budget's cap reads, and spent as proMicros (record.mjs).
 * → { ok: true, route: 'free', holdMicros, leftMicros, draft, keys, pro? } | { ok: false, code }
 */
export async function holdFree(io, { payerId, kind, countsAsDraft, draftsPerDay, draftsCode = 'ai-today', address = null, estimateMicros, ceilingMicros, settings, now, enforceGlobal = true, monthCounter = null, dayMicros = null }) {
  const { free, budget } = settings
  // the person's day: Pro's included day, or the guest route's own (meter-core passes free.guestMicrosPerDay)
  const perDay = dayMicros ?? free.perPersonMicrosPerDay
  // monthCounter: a Business team's month counter (pool.mjs poolMonthKey), drawn on by all its members
  const keys = { day: `user:${payerId}:${dayKey(now)}`, month: monthCounter || `user:${payerId}:${monthKey(now)}`, global: `global:${monthKey(now)}` }
  const draft = kind === 'ai' && countsAsDraft !== false ? 1 : 0
  if (draft && address?.id) keys.address = `address:${address.id}:${dayKey(now)}`
  const globalCap = Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100)
  for (let attempt = 0; attempt < 5; attempt++) {
    const [day, month, global, place] = (await Promise.all([io.get('counters', keys.day), io.get('counters', keys.month), io.get('counters', keys.global),
      keys.address ? io.get('counters', keys.address) : null])).map(d => d || {})
    if (draft && (day.aiActions || 0) >= draftsPerDay) return refuse(draftsCode)
    if (keys.address && (place.aiActions || 0) >= address.perDay) return refuse(draftsCode)
    const dayLeft = perDay - (day.freeMicros || 0) - (day.heldMicros || 0)
    const monthLeft = free.aiMicrosPerMonth - (month.aiMicros || 0) - (month.heldAiMicros || 0)
    const globalLeft = enforceGlobal ? globalCap - (global.freeMicros || 0) - (global.heldMicros || 0) : Infinity
    const need = Math.max(1, estimateMicros)
    if (globalLeft < need) return refuse('ai-paused')
    if (monthLeft < need) return refuse('ai-month')
    if (dayLeft < need) return refuse('ai-today')
    const hold = Math.min(ceilingMicros, dayLeft, monthLeft, globalLeft)
    const ok = await applyAll(io, [
      ['counters', keys.day, { heldMicros: hold, ...(draft && { aiActions: 1 }) }, [
        { sum: { freeMicros: 1, heldMicros: 1 }, max: perDay - hold },
        ...(draft ? [{ sum: { aiActions: 1 }, max: draftsPerDay - 1 }] : []),
      ]],
      ...(keys.address ? [['counters', keys.address, { aiActions: 1 }, [{ sum: { aiActions: 1 }, max: address.perDay - 1 }]]] : []),
      ['counters', keys.month, { heldAiMicros: hold }, [{ sum: { aiMicros: 1, heldAiMicros: 1 }, max: free.aiMicrosPerMonth - hold }]],
      enforceGlobal
        ? ['counters', keys.global, { heldMicros: hold }, [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap - hold }]]
        : ['counters', keys.global, { heldProMicros: hold }, []],
    ], now)
    if (ok) {
      const rows = [
        { key: keys.day, fields: ['heldMicros'], caps: [{ sum: { freeMicros: 1, heldMicros: 1 }, max: perDay, held: 'heldMicros' }] },
        { key: keys.month, fields: ['heldAiMicros'], caps: [{ sum: { aiMicros: 1, heldAiMicros: 1 }, max: free.aiMicrosPerMonth, held: 'heldAiMicros', shared: Boolean(monthCounter) }] },
        enforceGlobal
          ? { key: keys.global, fields: ['heldMicros'], caps: [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap, held: 'heldMicros', shared: true }] }
          : { key: keys.global, fields: ['heldProMicros'], caps: [] },
      ]
      return { ok: true, route: 'free', holdMicros: hold, leftMicros: hold, draft, keys, rows, ...(!enforceGlobal && { pro: true }) }
    }
  }
  return refuse('ai-today')
}

/**
 * The plan route (policy.mjs PLAN_PAID_FEATURES): Slatebox pays, so only the shared budget's month is
 * held, up to the AI pause, as the allowance's hold is; nothing is set on the person's own counters.
 * → { ok: true, route: 'plan', holdMicros, leftMicros, keys } | { ok: false, code: 'ai-paused' }
 */
export async function holdPlan(io, { keys, ceilingMicros, estimateMicros, globalCap, now }) {
  const need = Math.max(1, estimateMicros)
  for (let attempt = 0; attempt < 5; attempt++) {
    const global = (await io.get('counters', keys.global)) || {}
    const left = globalCap - (global.freeMicros || 0) - (global.heldMicros || 0)
    if (left < need) return refuse('ai-paused')
    const hold = Math.max(1, Math.min(ceilingMicros, left))
    if (await io.incIf('counters', keys.global, { heldMicros: hold }, [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap - hold }], now)) {
      return { ok: true, route: 'plan', holdMicros: hold, leftMicros: hold, keys, rows: [{ key: keys.global, fields: ['heldMicros'], caps: [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap, held: 'heldMicros', shared: true }] }] }
    }
  }
  return refuse('ai-paused')
}

/**
 * The staff route (staff.mjs): Slatebox pays, so only the staff month counter is held, up to the staff
 * monthly safety cap; nothing is set on the person's own counters or the shared free budget.
 * → { ok: true, route: 'staff', holdMicros, leftMicros, keys } | { ok: false, code: 'staff-cap' }
 */
export async function holdStaff(io, { keys, ceilingMicros, estimateMicros, capMicros, now }) {
  const need = Math.max(1, estimateMicros)
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = (await io.get('counters', keys.staff)) || {}
    const left = capMicros - (row.staffMicros || 0) - (row.heldStaffMicros || 0)
    if (left < need) return refuse('staff-cap')
    const hold = Math.max(1, Math.min(ceilingMicros, left))
    if (await io.incIf('counters', keys.staff, { heldStaffMicros: hold }, [{ sum: { staffMicros: 1, heldStaffMicros: 1 }, max: capMicros - hold }], now)) {
      return { ok: true, route: 'staff', holdMicros: hold, leftMicros: hold, keys, rows: [{ key: keys.staff, fields: ['heldStaffMicros'], caps: [{ sum: { staffMicros: 1, heldStaffMicros: 1 }, max: capMicros, held: 'heldStaffMicros', shared: true }] }] }
    }
  }
  return refuse('staff-cap')
}

export const withMargin = (micros, marginPercent) => Math.ceil(micros * (100 + marginPercent) / 100)

/**
 * The balance route: sets aside min(ceiling + margin, what the wallet has free). A frozen
 * wallet or one being refunded holds nothing.
 * → { ok: true, route: 'balance', walletId, holdChargeMicros, leftChargeMicros, ceilingMicros } | { ok: false, code }
 */
export async function holdWallet(io, { walletId, estimateMicros, ceilingMicros, marginPercent, now }) {
  const need = withMargin(Math.max(1, estimateMicros), marginPercent)
  for (let attempt = 0; attempt < 5; attempt++) {
    const wallet = await io.get('wallets', walletId)
    if (!wallet) return refuse('balance')
    if (wallet.frozen) return refuse('frozen')
    if (wallet.refunding) return refuse('balance')
    const available = (wallet.balanceMicros || 0) - (wallet.heldMicros || 0)
    if (available < need) return refuse('balance')
    const hold = Math.min(withMargin(ceilingMicros, marginPercent), available)
    const ok = await io.incIf('wallets', walletId, { heldMicros: hold }, [
      { absent: 'refunding' }, { notTrue: 'frozen' }, { sum: { heldMicros: 1, balanceMicros: -1 }, max: -hold },
    ], now)
    if (ok) {
      const rows = [{ store: 'wallets', key: walletId, fields: ['heldMicros'], guards: [{ absent: 'refunding' }, { notTrue: 'frozen' }], caps: [{ sum: { heldMicros: 1, balanceMicros: -1 }, max: 0, held: 'heldMicros' }] }]
      return { ok: true, route: 'balance', walletId, marginPercent, holdChargeMicros: hold, leftChargeMicros: hold, ceilingMicros: Math.floor(hold * 100 / (100 + marginPercent)), rows }
    }
  }
  return refuse('balance')
}

// How much of a spend comes out of the hold. Mutates the hold's remaining amount.
export function takeFromHold(hold, { costMicros, chargeMicros }) {
  if (!hold) return 0
  if (hold.route === 'free' || hold.route === 'allowance' || hold.route === 'plan' || hold.route === 'staff') {
    const take = Math.min(costMicros, hold.leftMicros)
    hold.leftMicros -= take
    return take
  }
  const take = Math.min(chargeMicros, hold.leftChargeMicros)
  hold.leftChargeMicros -= take
  return take
}

/**
 * More for a request that is running and keeps every call inside its hold (call-budget.mjs): a run starts on its usual
 * cost, and before it stops for want of money it takes what is really left, under every cap its hold was taken under
 * (hold.rows, each one conditional update, all or none).
 * Adds wantMicros, or as much as there is while spareMicros stays free, or leastMicros when only that fits; nothing when
 * even that does not.
 * → { micros } added (0: none), and then short: 'left' (it is spent), 'busy' (another request of theirs holds it) or
 *   'crowded' (other people's running requests hold it). onShort(micros) is told how much was missing on the tightest row
 */
export async function raiseHold(io, hold, { wantMicros, leastMicros, spareMicros = 0, now, onShort }) {
  if (!hold?.rows || hold.released || hold.freed) return { micros: 0, short: 'left' }
  const inRow = (micros) => (hold.route === 'balance' ? withMargin(micros, hold.marginPercent) : micros)
  const need = inRow(Math.max(1, Math.ceil(leastMicros)))
  // whole: the rows go on holding what it spent too, until it is known whether something was made (when-made.mjs)
  const own = hold.route === 'balance' ? (hold.whole ? hold.holdChargeMicros : hold.leftChargeMicros) : hold.whole ? hold.holdMicros : hold.leftMicros
  for (let attempt = 0; attempt < 5; attempt++) {
    const docs = await Promise.all(hold.rows.map(row => io.get(row.store || 'counters', row.key)))
    let room = Infinity
    let short = null
    hold.rows.forEach((row, i) => {
      for (const { sum, max, held, shared } of row.caps) {
        const left = max - Object.entries(sum).reduce((n, [field, weight]) => n + weight * (docs[i]?.[field] || 0), 0)
        room = Math.min(room, left)
        // spent for good on any one of them: waiting changes nothing, so that is what is said
        if (left < need && short !== 'left') short = left + Math.max(0, (docs[i]?.[held] || 0) - own) < need ? 'left' : shared ? 'crowded' : 'busy'
      }
    })
    if (room < need) { onShort?.(need - room); return { micros: 0, short } }
    const add = Math.max(need, Math.min(inRow(Math.ceil(wantMicros)), room - spareMicros))
    const ok = await applyAll(io, hold.rows.map(row => [row.store || 'counters', row.key, Object.fromEntries(row.fields.map(field => [field, add])), [
      ...(row.guards || []), ...row.caps.map(({ sum, max }) => ({ sum, max: max - add })),
    ]]), now)
    if (!ok) continue
    // written down after the rows are held; a lease that is gone means the whole hold was given back (hold-leases.mjs)
    // (an error: nobody knows whether it was written, so the rows stay held and the request does not count on it)
    // (nor does a request that ended while this was being asked: its hold was given back without these)
    const kept = hold.released ? false : hold.leaseId ? await io.leases.take(hold, -add).catch(error => { console.error('[meter] a hold could not be updated', error.message); return null }) : true
    if (!kept) {
      if (kept === false) for (const row of hold.rows) await io.add(row.store || 'counters', row.key, Object.fromEntries(row.fields.map(field => [field, -add])), now)
      return { micros: 0, short: 'left' }
    }
    if (hold.route === 'balance') {
      hold.holdChargeMicros += add
      hold.leftChargeMicros += add
      const ceiling = Math.floor(hold.holdChargeMicros * 100 / (100 + hold.marginPercent))
      const micros = ceiling - hold.ceilingMicros
      hold.ceilingMicros = ceiling
      return { micros }
    }
    hold.holdMicros += add
    hold.leftMicros += add
    return { micros: add }
  }
  return { micros: 0, short: 'crowded' }
}

/**
 * Gives back everything a running request still holds and did not spend, for the request that runs inside it
 * (meter-core.mjs lend); its uses and drafts stay taken. Its lease shrinks before the rows do (hold-leases.mjs).
 * owed: what its calls so far cost, each in micro-dollars, where they are charged only when it ends (context.mjs
 * allOrNothing). That stays held for it: given back, the inner request could spend it a second time.
 * → how much less it may spend, in micro-dollars of cost (0: nothing was given back, and it holds what it held)
 */
export async function lowerHold(io, hold, now, owed = []) {
  if (!hold?.rows || hold.released || hold.freed) return 0
  const balance = hold.route === 'balance'
  const left = (balance ? hold.leftChargeMicros : hold.leftMicros) - owed.reduce((sum, micros) => sum + (balance ? withMargin(micros, hold.marginPercent) : micros), 0)
  if (!(left > 0)) return 0
  // taken out first, so nothing that runs meanwhile counts on it
  hold[balance ? 'leftChargeMicros' : 'leftMicros'] -= left
  if (hold.leaseId) {
    const kept = await io.leases.take(hold, left).catch(error => { console.error('[meter] a hold could not be updated', error.message); return null })
    if (kept === false) return 0
    // nobody knows whether it was written: the rows were not touched, so it holds what it held
    if (!kept) { hold.leftMicros += left; return 0 }
  }
  for (const row of hold.rows) {
    // one that cannot be given back stays held, never too little
    await io.add(row.store || 'counters', row.key, Object.fromEntries(row.fields.map(field => [field, -left])), now)
      .catch(error => console.error('[meter] a hold could not be given back', error.message))
  }
  if (balance) {
    hold.holdChargeMicros -= left
    const ceiling = Math.floor(hold.holdChargeMicros * 100 / (100 + hold.marginPercent))
    const micros = hold.ceilingMicros - ceiling
    hold.ceilingMicros = ceiling
    return micros
  }
  hold.holdMicros -= left
  return left
}

// Gives back what a finished request did not spend, and its draft when it failed.
export async function releaseHold(io, hold, { ok }, now) {
  if (!hold || hold.released) return
  hold.released = true
  if (hold.route === 'allowance') return hold.agent ? releaseAgentAllowance(io, hold, { ok }, now) : releaseAllowance(io, hold, { ok }, now)
  if (hold.route === 'plan') {
    const left = hold.leftMicros
    hold.leftMicros = 0
    if (left) await io.add('counters', hold.keys.global, { heldMicros: -left }, now)
    return
  }
  if (hold.route === 'staff') {
    const left = hold.leftMicros
    hold.leftMicros = 0
    if (left) await io.add('counters', hold.keys.staff, { heldStaffMicros: -left }, now)
    return
  }
  if (hold.route === 'free') {
    const left = hold.leftMicros
    hold.leftMicros = 0
    const dayFields = { ...(left && { heldMicros: -left }), ...(!ok && hold.draft && { aiActions: -1 }) }
    if (Object.keys(dayFields).length) await io.add('counters', hold.keys.day, dayFields, now)
    if (!ok && hold.draft && hold.keys.address) await io.add('counters', hold.keys.address, { aiActions: -1 }, now)
    if (left) {
      await io.add('counters', hold.keys.month, { heldAiMicros: -left }, now)
      await io.add('counters', hold.keys.global, { [hold.pro ? 'heldProMicros' : 'heldMicros']: -left }, now)
    }
    return
  }
  const left = hold.leftChargeMicros
  hold.leftChargeMicros = 0
  if (left) await io.add('wallets', hold.walletId, { heldMicros: -left }, now)
}

// A wallet debit that also releases part of a hold. Never below zero.
export function debitWithRelease(wallet, chargeMicros, releaseMicros = 0) {
  const out = debit(wallet, chargeMicros)
  return { ...out, wallet: { ...out.wallet, heldMicros: Math.max(0, (wallet.heldMicros || 0) - releaseMicros) } }
}
