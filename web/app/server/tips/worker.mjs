import { randomBytes, randomInt } from 'node:crypto'
import { CARDS, OUTCOMES, DAY, HOUR, LIMIT, RUN, WINDOW, destination, pick, report } from './series.mjs'
import { visualFamily } from './visuals.mjs'
import { mixFor, reviewTrials, combinations } from './mix.mjs'
import { reminderDetails, resumePath } from './course-reminder.mjs'
import { renderReminder, renderTip } from './mail.mjs'
import { createUnsubscribeCodes } from './unsubscribe-code.mjs'

const token = () => randomBytes(24).toString('hex')
const valid = s => typeof s === 'string' && /^[a-f0-9]{48}$/.test(s)
const active = { stopped: { $exists: false } }
// Default preferences are not evidence of permission to send marketing via Mailgun.
const permitted = { ...active, regionPending:{ $ne:true }, basis:'explicit', consent:'personalized-tips-v1', consentAt:{ $type:'number' } }

// One bounded document per enrollment. The same atomic claim protects every replica and the
// control arm. Never retry an ambiguous send (worker lost after SMTP accepted the message).
export function makeTips({ rows, unfinished = async () => null, firstTipAfter = async () => 0, account, state, owned, send, address, live, collect = live, refresh = async () => {}, available = () => true, clock = Date.now, policy = () => ({}), draw = () => randomInt(10000)/10000, review, arm = () => randomInt(5) ? 'mail' : 'control', codes = createUnsubscribeCodes() }) {
  const stopping = reason => ({ $set: { stopped: clock(), reason }, $unset: { due: '', identity: '' } })
  async function stop(filter, reason) {
    await rows.updateOne({ ...filter, ...active }, stopping(reason))
  }

  // An unsubscribe link: its own enrollment ends, and every one that sends to the same address now, whichever account
  // it belongs to. It only ever ends what there is: a yes given later counts. → false for a code that is not ours.
  async function unsubscribe(code) {
    const link = codes.read(code)
    if (!link) return false
    await stop({ remove: link.token }, 'unsubscribe')
    if (link.address) await rows.updateMany({ identity: link.address, ...active }, stopping('unsubscribe'))
    return true
  }

  async function preference(id, value, source = 'profile', defaultIdentity = null) {
    if (!id) return null
    if (value === false) await stop({ _id: id }, 'unsubscribe')
    const old = await rows.findOne({ _id: id })
    if (old?.stopped || (old && (clock() >= old.start + RUN || old.history.length >= LIMIT))) return 'finished'
    if (old && old.basis !== 'default') return 'joined'
    if (old && value === undefined) return 'held'
    if (!collect() || value === false) return null
    const user = await account(id, { request: source === 'signup' })
    if (!user || (defaultIdentity && user.identity !== defaultIdentity)) return null
    if (value !== true) return 'available'
    const start = clock()
    const choice = defaultIdentity ? { basis:'default', policy:'us-signup-v1', noticeAt:start } :
      { basis:'explicit', consent:'personalized-tips-v1', consentAt:start }
    const enrollment = { ...choice, start, ...(defaultIdentity ? {} : {due:start+HOUR}), expires:new Date(start+90*DAY), identity:user.identity }
    if (old) {
      const saved = await rows.updateOne({ _id:id, basis:'default', ...active, start:old.start },
        { $set:{ ...enrollment, source:defaultIdentity ? old.source : source }, $unset:{ regionPending:'' } })
      return saved.modifiedCount ? 'joined' : preference(id)
    }
    try {
      await rows.insertOne({ _id: id, ...enrollment, source, arm: arm(), remove: token(), history: [] })
    } catch (e) {
      if (e.code !== 11000) throw e
      return preference(id)
    }
    return 'joined'
  }

  async function dispatch(row) {
    const now = clock()
    if (row.regionPending || row.basis !== 'explicit' || row.consent !== permitted.consent ||
        !Number.isFinite(row.consentAt) || row.consentAt > now) return
    const enrollment = { _id: row._id, ...permitted, identity: row.identity, consentAt: row.consentAt }
    const filter = { ...enrollment, due: row.due }
    if (now >= row.start + RUN) return rows.updateOne(filter, { $unset: { due: '' } })
    const user = await account(row._id, { request: row.source === 'signup' || row.basis === 'default' })
    if (!user || user.identity !== row.identity) return stop(filter, 'ineligible')
    // Hold unverified opt-ins without creating an exposure, a message or a control observation.
    if (user.unverified) return rows.updateOne(filter, { $set: { due: now + HOUR } })
    if (!row.history.length) {
      const after = await firstTipAfter(row._id)
      if (after > now) return rows.updateOne(filter, { $set: { due: after } })
    }
    if (row.history.length >= LIMIT || now - row.start < HOUR ||
        (row.history.length && now - row.history.at(-1).at < 2 * DAY)) return
    const candidate = !row.history.some(h => h.key === 'resumeCourse') && available('resumeCourse')
      ? await unfinished(row._id, now) : null
    // Keep a last slot for a course that is still active, within the same window
    // and message cap. A later visit, completion or opt-out changes the next pick.
    if (row.history.length === LIMIT - 1 && candidate?.waitUntil > now && candidate.waitUntil < row.start + RUN)
      return rows.updateOne(filter, { $set: { due: candidate.waitUntil } })
    const itemId = candidate?.itemId
    const course = reminderDetails(itemId)
    const signals = course ? null : await state(row._id)
    let mix
    const rules = policy()
    const next = course ? { key:'resumeCourse', itemId } : pick(row, signals, now, rules.weights, item => {
      if (!available(item.key)) return false
      mix = mixFor(item.key, signals, row.history, rules, draw(), draw(), draw())
      return mix && mix.ids.every(available)
    })
    if (!next) return rows.updateOne(filter, { $set: { due: now + 3 * HOUR } })
    const slot = row.history.length
    const control = row.arm === 'control'
    const h = { ...next, ...(mix && { mix }), at: now, status: control ? 'withheld' : 'pending', ...(!control && { link: token(), metric: token(), mailId: randomBytes(16).toString('hex') }) }
    const schedule = slot + 1 >= LIMIT ? { $unset: { due: '' } } : { $set: { due: now + 2 * DAY } }
    const claim = await rows.updateOne(course ? { ...filter, 'history.key':{ $ne:'resumeCourse' } } : filter, { ...schedule, $push: { history: h } })
    if (!claim.modifiedCount || control) return
    // Only this exact claim can be finalized or released, even if the same
    // account is removed and re-enrolled while a worker is waiting for a read.
    const field = 'history.' + slot
    const claimId = { _id: row._id, [field + '.link']: h.link }
    const pending = { ...claimId, [field + '.status']: 'pending' }
    const ready = { ...enrollment, ...pending, ...(course && { [field + '.goalAt']: { $exists: false } }) }
    const finish = status => rows.updateOne(pending, {
      $set: { [field + '.status']: status },
      ...(course && status !== 'accepted' && { $unset: { [field + '.goalAt']: '' } }),
    })
    // A pause or a failed lookup before sending must not cost someone their
    // reminder. Only release the last slot, and never once send() was called.
    const defer = async () => {
      const released = await rows.updateOne({ ...ready, [`history.${slot + 1}`]: { $exists: false } },
        { $pop: { history: 1 }, $set: { due: clock() + HOUR } })
      if (!released.modifiedCount) await finish('cancelled')
    }
    let current, latest
    try {
      await refresh()
      if (!live()) return defer()
      const targetMissing = h.slate && !await owned(row._id, h.slate)
      current = await account(row._id)
      if (mix && !mix.ids.every(available)) return defer()
      if (targetMissing || !current || current.unverified || current.identity !== row.identity) {
        await finish('cancelled')
        return stop(claimId, 'ineligible')
      }
      if (course) {
        // A return to the player or a switch to another course cancels this reminder.
        // The final row check also catches a finish recorded during this lookup.
        if (!available(h.key)) return finish('cancelled')
        latest = await unfinished(row._id, clock())
        if (latest?.itemId !== itemId) return finish('cancelled')
      }
      if (!await rows.findOne(ready, { projection: { _id: 1 } }) || clock() >= row.start + RUN)
        return finish('cancelled')
      if (!live() || (mix && !mix.ids.every(available))) return defer()
    } catch (error) {
      await defer()
      throw error
    }
    let status = 'accepted'
    try {
      const info = { link: h.link, metric: h.metric, remove: codes.make(row.remove, row.identity), address: typeof address === 'function' ? address() : address }
      const mail = course ? renderReminder({ ...info, course, done:latest.done }) : renderTip({ ...info, key:h.key, ids:mix.ids, ownedSlate:!!h.slate })
      await send(current.to, { messageId: '<' + h.mailId + '@slatebox.com>', ...mail })
    } catch {
      status = 'failed'
    }
    await finish(status)
    if (status === 'failed') await stop(claimId, 'failure')
  }

  async function tick() {
    await refresh()
    if (!live()) return
    if (review) await review(async revision => reviewTrials(await records(13), clock(), revision)).catch(() => console.warn('Email trial review unavailable'))
    const due = rows.find({ due: { $lte: clock() }, ...permitted }).sort({ due: 1 }).limit(50)
    for await (const row of due) {
      if (!live()) break
      try { await dispatch(row) } catch { console.warn('Slatebox tips could not process an enrollment') }
    }
  }

  async function follow(id, link, record = true) {
    if (!id || !valid(link)) return null
    const row = await rows.findOne({ _id: id, 'history.link': link })
    const h = row?.history.find(item => item.link === link)
    if (!h || !available(h.key) || h.status !== 'accepted' || clock() - h.at >= 30 * DAY) return null
    const shareId = h.slate ? await owned(id, h.slate) : null
    if (h.slate && !shareId) return null
    const path = h.key === 'resumeCourse' ? resumePath(h.itemId) : destination(h.key, shareId)
    if (path && record && !row.stopped && !h.returnAt) {
      await rows.updateOne({ _id: id, ...active, history: { $elemMatch: { link, returnAt: { $exists: false } } } },
        { $set: { 'history.$.returnAt': clock() } })
    }
    return path
  }

  // Compare both groups from first eligibility, independent of opening mail. For per-card
  // attribution only the most recent eligible message can earn an action.
  async function action(id, goal, slate) {
    if (!id || !live()) return
    const now = clock()
    const row = await rows.findOne({ _id: id, 'history.0.at': { $exists: true }, start: { $gt: now - RUN - WINDOW } })
    if (!row || row.stopped) return
    const h = row.history.at(-1)
    if (goal === 'Finish that course') {
      // Completion is emitted once and can beat the mail provider's response.
      // Only accepted sends or withheld controls enter the seven-day report.
      const statuses = row.arm === 'control' ? ['withheld'] : ['pending', 'accepted']
      const slot = row.history.findIndex(item => item.key === 'resumeCourse' && item.itemId === slate &&
        !item.goalAt && statuses.includes(item.status) && now >= item.at && now < item.at + WINDOW)
      if (slot >= 0) {
        const field = 'history.' + slot
        const item = row.history[slot]
        await rows.updateOne({
          _id: id, ...active, [field + '.key']: item.key, [field + '.itemId']: slate,
          [field + '.at']: item.at, [field + '.status']: { $in: statuses },
          ...(item.link && { [field + '.link']: item.link }),
        }, { $min: { [field + '.goalAt']: now } })
      }
      return
    }
    const field = OUTCOMES[goal]
    if (!field) return
    const set = {}
    if (!row[field] && now >= row.history[0].at && now < row.history[0].at + WINDOW) set[field] = now
    const family = goal === '3D' ? 'depth' : goal === 'Design' ? 'studio' : null
    if (family) {
      const slot = row.history.findIndex(item => item.mix?.ids?.some(k => visualFamily(k) === family))
      const exposure = row.history[slot]
      if (exposure && !exposure[field] && now >= exposure.at && now < exposure.at + WINDOW)
        set[`history.${slot}.${field}`] = now
    }
    const reached = item => CARDS[item.key]?.goal === goal && now >= item.at && now < item.at + WINDOW &&
      (!['Deck','Edit','3D'].includes(goal) || !item.slate || slate === item.slate)
    if (!row.firstGoalAt && reached(row.history[0])) set.firstGoalAt = now
    if (!h.goalAt && reached(h)) set[`history.${row.history.length - 1}.goalAt`] = now
    if (Object.keys(set).length) await rows.updateOne({ _id: id, ...active, start:row.start,
      [`history.${row.history.length - 1}.at`]:h.at }, { $min: set })
  }

  async function records(weeks) {
    const now = clock()
    return rows.find({ start: { $gte: now - Math.min(weeks * 7, 90) * DAY } },
        { projection: { _id: 0, arm: 1, source: 1, basis: 1, regionPending: 1, start:1, reason: 1, stopped: 1, firstGoalAt: 1, deckAt: 1, editAt: 1, shareAt: 1, courseAt: 1, graphicAt: 1,
          'history.firstClick':1, 'history.spatialAt':1, 'history.designAt':1, 'history.mix': 1, 'history.key': 1, 'history.status': 1, 'history.at': 1, 'history.openAt': 1, 'history.clickAt': 1, 'history.returnAt': 1, 'history.goalAt': 1 } }).toArray()
  }

  return {
    preference, tick, follow, action, unsubscribe,
    forget: id => rows.deleteOne({ _id: id }),
    async summary(weeks) {
      const now = clock()
      const entries = await records(weeks)
      const rules = policy()
      return { ...report(entries, now, live()), mixes: combinations(entries, now), reviewedAt: rules.reviewedAt,
        decisions: rules.decisions || [], revision: rules.revision || 0 }
    },
  }
}
