// The Meteor side of slate-marks.mjs: this server's one watcher of the slates its open pages follow, and the regular pass
// beside it (regular-pass.mjs), so that a lost notice is caught within half a minute.
import { Meteor } from 'meteor/meteor'
import { Slates } from '../../imports/api/common/models'
import { regularPass } from './regular-pass-meteor'
import { createSlateMarks } from './slate-marks.mjs'

const marks = createSlateMarks({
  collection: Slates.rawCollection(),
  clusterTime: async () => (await Slates.rawDatabase().command?.({ ping: 1 }))?.operationTime ?? null,
  // a database without change streams (one that is no replica set): each page's own observer, as Meteor does it there
  observe: (slateId, fields, onChange) => Slates.find({ _id: slateId }, { fields: Object.fromEntries(fields.map((field) => [field, 1])) })
    .observeChangesAsync({ changed: (id, changed) => onChange({ gone: false, names: changed ? Object.keys(changed) : null }), removed: () => onChange({ gone: true, names: null }) }),
  onError: (error) => console.warn('What open pages follow of their slates is read again:', error?.message ?? error), // eslint-disable-line no-console
})

/**
 * Calls ask when one of these fields of the slate changes or the slate goes, and when the regular pass finds that what this
 * person's access rests on has changed. slate: the record the feed was opened with (its _id and sharingRevision); a change
 * since then asks too. ask throws when it could not read: the next pass asks again. every() → whether every pass asks.
 * pass: false when who asks has an entry of their own in the regular pass (live-recheck.mjs); ask is told what changed then
 * (slate-marks.mjs onChange). → a handle with stop().
 */
export async function followSlate(slate, fields, ask, { userId = null, every = () => false, pass = true } = {}) {
  let due = false
  let open = 0
  const bound = Meteor.bindEnvironment(ask)
  if (!pass) return marks.follow(slate._id, fields, async (said) => bound(said))
  const asking = async () => {
    open += 1
    due = true
    try {
      await bound()
      // one that came back while another is still being read has answered nothing, so it does not clear due
      if (open === 1) due = false
    } finally { open -= 1 }
  }
  const followed = await marks.follow(slate._id, fields, asking)
  // not waited for: its first read comes a moment later, for all the feeds that open together
  const unwatch = regularPass.add({ slate, userId, every: () => due || every() }, asking)
  return { stop() { followed.stop(); unwatch.then((stop) => stop()).catch(() => {}) } }
}
