// slate-created-001: every slate's creation time (`created`) as a number of milliseconds, so
// slates.list can sort the newest slate first (sort "created", the Zapier New Slate trigger). Slates
// keep `created` from the moment they are made (private-slate-document.mjs, the save core); older
// slates may hold it as a Date, or not at all.
//   a Date        becomes its milliseconds
//   missing       the time of the slate's first saved revision in the event log (`<slateId>:1`), when
//                 there is one; otherwise it stays missing, and the slate lists last for "created"
//                 (asked again at the next boot)
// Nothing else on a slate changes, and its revision does not move (this is not an edit). Idempotent,
// at every boot: only slates still holding a Date or no `created` are looked at. Pure apart from the
// injected collections and log.
export const SLATE_CREATED_001 = 'migration:slate-created-001'

/**
 * deps: slates and events (raw collections: find().toArray(), updateOne, findOne), log.
 * → { converted, backfilled, unknown } (counts)
 */
export async function normalizeSlateCreated({ slates, events, log = console }) {
  const report = { converted: 0, backfilled: 0, unknown: 0 }
  const dated = await slates.find({ created: { $type: 'date' } }, { projection: { _id: 1, created: 1 } }).toArray()
  for (const row of dated) {
    const at = row.created instanceof Date ? row.created.getTime() : Number.NaN
    if (!Number.isFinite(at)) continue
    await slates.updateOne({ _id: row._id, created: row.created }, { $set: { created: at } })
    report.converted += 1
  }
  const missing = await slates.find({ created: { $exists: false } }, { projection: { _id: 1 } }).toArray()
  for (const row of missing) {
    const first = await events.findOne({ _id: `${row._id}:1` }, { projection: { at: 1 } })
    const at = typeof first?.at === 'number' ? first.at : first?.at instanceof Date ? first.at.getTime() : null
    if (at === null) {
      report.unknown += 1
      continue
    }
    await slates.updateOne({ _id: row._id, created: { $exists: false } }, { $set: { created: at } })
    report.backfilled += 1
  }
  if (report.converted || report.backfilled) log.info?.(`slate-created-001: ${report.converted} creation times made numbers, ${report.backfilled} taken from the event log`)
  return report
}
