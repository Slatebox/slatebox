// A published presentation is a row of its own: it stays when its slate is closed after a report, removed, or deleted for
// good. Whoever looks one up by the slate's address alone asks here first (docs/slate-reports.md lists them). Apart from
// meteor.js, which itself reads presentations.
import { Slates } from '../../imports/api/common/models'
import { slateReportsHere } from '../../imports/api/common/slate-reports/offer.mjs'

/** Whether slates were ever reported here: reporting is on, or what was reported before is still kept. */
const reportsKeptHere = async () => slateReportsHere() || Boolean(await Slates.rawDatabase().collection('slateReportCases').findOne({}, { projection: { _id: 1 } }))

/**
 * No slate has this share id now, on a server where slates are reported: nothing of it is shown, not its presentation's
 * name or picture either. A server that never had reporting on answers false, and everything is as it was.
 */
export async function slateIsGone(shareId) {
  if (typeof shareId !== 'string' || !shareId || await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })) return false
  return reportsKeptHere()
}
