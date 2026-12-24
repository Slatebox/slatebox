// Read operational enrollment records, once per course and learner, after guest handover.
// Only catalog titles and totals leave this module. No answers, learner IDs or private projects.
import { isStaff } from '../metering/staff.mjs'

const day = 86400000
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone:'America/Chicago', year:'numeric', month:'2-digit', day:'2-digit' })
const dateKey = at => calendar.format(at)
const periods = [1, 7, 30]

export async function courseActivity({ db, now = Date.now(), staffDomains }) {
  const today = dateKey(now)
  const since = days => new Date(Date.parse(today) - (days - 1) * day).toISOString().slice(0,10)
  // Start the indexed read at UTC midnight, then cut at Chicago midnight, including DST changes.
  const dates = { $gte:new Date(since(30)), $lte:new Date(now) }
  const catalog = await db.collection('libraryItems').find({
    kind:'course', status:'published', 'course.visibility':{ $ne:'unlisted' }, publishedVersion:{ $gt:0 },
  }, { projection:{ title:1, slug:1 }, maxTimeMS:4000 }).toArray()
  const ids = catalog.map(item => item._id)
  const [entries, finales] = await Promise.all([
    db.collection('learnEnrollments').find({ itemId:{ $in:ids }, startedAt:dates, via:'app' },
      { projection:{ itemId:1, userId:1, guestId:1, startedAt:1, run:1, full:1, seen:{ $slice:1 } }, maxTimeMS:4000 }).toArray(),
    db.collection('growthEvents').find({ step:'course-quick-finale', kind:{ $in:ids }, at:dates },
      { projection:{ _id:0, at:1, kind:1 }, maxTimeMS:4000 }).toArray(),
  ])
  const windows = periods.map(days => ({
    days, since:since(days), people:new Set(), quickFinales:0,
    rows:new Map(catalog.map(item => [item._id, { title:item.title, slug:item.slug, starts:0, opened:0,
      quick:0, continued:0, completed:0, certificates:0 }])),
  }))
  for (const event of finales) {
    const date = dateKey(event.at)
    for (const w of windows) if (date >= w.since) w.quickFinales++
  }
  // The progress and enrollment stores use the same unique library course + learner key.
  for (let i = 0; i < entries.length; i += 500) {
    const batch = entries.slice(i, i + 500)
    const [users, progress] = await Promise.all([
      db.collection('users').find({ _id:{ $in:batch.map(e => e.userId || e.guestId) } },
        { projection:{ emails:1, isAnonymous:1, isDisabled:1, 'firstTouch.probe':1, 'classroom.student':1 }, maxTimeMS:4000 }).toArray(),
      db.collection('learnProgress').find({ _id:{ $in:batch.map(e => e._id) } },
        { projection:{ completedAt:1, credentialId:1 }, maxTimeMS:4000 }).toArray(),
    ])
    // makeGuest uses an internal .invalid mailbox even for real learners.
    const guestMailbox = (u, e) => u.isAnonymous && e.address === 'guest-' + u._id + '@anonymous.slatebox.invalid'
    const allowed = new Set(users.filter(u => !u.firstTouch?.probe && !u.classroom?.student && !isStaff(u,staffDomains) &&
      !(u.emails || []).some(e => /\.invalid$/i.test(e.address) && !guestMailbox(u,e))).map(u => u._id))
    const outcomes = new Map(progress.map(p => [p._id,p]))
    for (const e of batch) {
      const id = e.userId || e.guestId
      if (!allowed.has(id)) continue
      const p = outcomes.get(e._id)
      const date = dateKey(e.startedAt)
      for (const w of windows) {
        if (date < w.since) continue
        w.people.add(id)
        const r = w.rows.get(e.itemId)
        r.starts++
        if (e.seen?.length) r.opened++
        if (e.run === 'quick') {
          r.quick++
          if (e.full) r.continued++
        }
        if (p?.completedAt) r.completed++
        if (p?.credentialId) r.certificates++
      }
    }
  }
  return windows.map(w => ({ days:w.days, since:w.since, learners:w.people.size, quickFinales:w.quickFinales,
    rows:[...w.rows.values()].map(r => ({ ...r, unopened:r.starts-r.opened })) }))
}
