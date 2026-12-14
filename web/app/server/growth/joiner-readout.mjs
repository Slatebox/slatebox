// What "Keep what you made here" brings (joiner-keep.mjs: people who took part on someone else's slate), for the growth
// readout (admin.growth `live.joinerKeep`, read by the launch watch beside live.viewerCopy): the funnel's own day counts
// (growthDays rows, probes never in them). The card's steps (growth.mjs JOINER_STEPS) under any source, by moment (edit,
// live; a sign-up after the header's Try free under header); and the shared slate's own ways in (source 'shared-join':
// landing, first visit, first slate, signed up), by where the link was pressed (edit, live, header). Counts only: no account, slate or address. Pure: tested in
// scripts/joiner-keep.test.mjs.
import { JOINER_STEPS, joinerStepKind } from '../../imports/api/common/growth.mjs'
import { JOINER_FROMS, JOINER_REF } from '../../imports/api/common/joiner-keep.mjs'

/** What each moment counts: the card shown, pressed (keep, start), put away, slates kept, sign-ups after. */
export const JOINER_READ_FIELDS = Object.freeze(['shown', 'keepClicked', 'startClicked', 'dismissed', 'kept', 'signups'])
/** The shared-join links' arrivals, as the funnel counts them. */
export const JOINER_ARRIVAL_STEPS = Object.freeze(['landing', 'visit', 'slate', 'signup'])
const DAY = 86_400_000
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
const empty = () => Object.fromEntries(JOINER_READ_FIELDS.map((field) => [field, 0]))
const arrivals = () => Object.fromEntries(JOINER_ARRIVAL_STEPS.map((step) => [step, 0]))

/** A joiner step's row → [field, moment], or null. */
function fieldOf(row) {
  const kind = joinerStepKind(row.step, row.kind)
  if (!kind) return null
  const [moment, offer] = kind.split('-')
  if (row.step === 'joiner-card-shown') return ['shown', moment]
  if (row.step === 'joiner-card-dismissed') return ['dismissed', moment]
  if (row.step === 'joiner-kept') return ['kept', moment]
  if (row.step === 'joiner-signup') return ['signups', moment]
  return [offer === 'keep' ? 'keepClicked' : 'startClicked', moment]
}

/**
 * rows: growthDays rows ({ day, source, campaign, step, kind, n }). → { today, week }, each { ...fields, byMoment: {
 * <moment>: fields } (a moment with nothing counted is left out), arrivals: { landing, visit, slate, signup, byFrom: {
 * <from>: { landing, visit, slate, signup } } } }.
 */
export function joinerReadout(rows = [], { now = Date.now() } = {}) {
  const today = dayOf(now)
  const weekStart = dayOf(Date.parse(`${today}T00:00:00Z`) - 6 * DAY)
  const inWindow = (row, since) => typeof row?.day === 'string' && row.day >= since && row.day <= today && Number(row.n) > 0
  const window = (since) => {
    const out = { ...empty(), byMoment: {}, arrivals: { ...arrivals(), byFrom: {} } }
    for (const row of rows) {
      if (!inWindow(row, since)) continue
      const n = Number(row.n)
      if (row.source === JOINER_REF && JOINER_ARRIVAL_STEPS.includes(row.step)) {
        out.arrivals[row.step] += n
        const from = JOINER_FROMS.includes(row.campaign) ? row.campaign : null
        if (from) {
          out.arrivals.byFrom[from] = out.arrivals.byFrom[from] || arrivals()
          out.arrivals.byFrom[from][row.step] += n
        }
      }
      if (!JOINER_STEPS.includes(row.step)) continue
      const found = fieldOf(row)
      // by moment (edit, live), and header for a sign-up after the header's Try free (joinerStepKind allows it only there)
      if (!found || !JOINER_FROMS.includes(found[1])) continue
      const [field, moment] = found
      out[field] += n
      out.byMoment[moment] = out.byMoment[moment] || empty()
      out.byMoment[moment][field] += n
    }
    return out
  }
  return { today: window(today), week: window(weekStart) }
}
