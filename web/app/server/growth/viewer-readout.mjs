// What the viewer card on someone else's slate brings (viewer-copy.mjs "Make this slate your own"), for the growth readout
// (admin.growth `live.viewerCopy`, read by the launch watch beside live.madeWith): the funnel's own day counts (growthDays
// rows, probes never in them). The card's steps (growth.mjs VIEWER_STEPS) under any source, by surface (share, public,
// embed); and the Start link's own arrivals (source 'viewer-copy': landing, first visit, first slate, signed up). Counts
// only: no account, slate or address. Pure: tested in scripts/viewer-copy.test.mjs.
import { VIEWER_STEPS, viewerStepKind } from '../../imports/api/common/growth.mjs'
import { VIEWER_COPY_REF, VIEWER_SURFACES } from '../../imports/api/common/viewer-copy.mjs'

/** What each surface counts: the card shown, pressed (copy, start), put away, copies made, sign-ups after. */
export const VIEWER_READ_FIELDS = Object.freeze(['shown', 'copyClicked', 'startClicked', 'dismissed', 'copies', 'signups'])
/** The Start link's arrivals (source viewer-copy), as the funnel counts them. */
export const VIEWER_START_STEPS = Object.freeze(['landing', 'visit', 'slate', 'signup'])
const DAY = 86_400_000
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
const empty = () => Object.fromEntries(VIEWER_READ_FIELDS.map((field) => [field, 0]))

/** A viewer step's row → [field, surface], or null. */
function fieldOf(row) {
  const kind = viewerStepKind(row.step, row.kind)
  if (!kind) return null
  const [surface, offer] = kind.split('-')
  if (row.step === 'viewer-card-shown') return ['shown', surface]
  if (row.step === 'viewer-card-dismissed') return ['dismissed', surface]
  if (row.step === 'viewer-copy-made') return ['copies', surface]
  if (row.step === 'viewer-signup') return ['signups', surface]
  return [offer === 'copy' ? 'copyClicked' : 'startClicked', surface]
}

/**
 * rows: growthDays rows ({ day, source, campaign, step, kind, n }). → { today, week }, each { ...fields, bySurface: {
 * <surface>: fields } (a surface with nothing counted is left out), start: { landing, visit, slate, signup } }.
 */
export function viewerCopyReadout(rows = [], { now = Date.now() } = {}) {
  const today = dayOf(now)
  const weekStart = dayOf(Date.parse(`${today}T00:00:00Z`) - 6 * DAY)
  const inWindow = (row, since) => typeof row?.day === 'string' && row.day >= since && row.day <= today && Number(row.n) > 0
  const window = (since) => {
    const out = { ...empty(), bySurface: {}, start: Object.fromEntries(VIEWER_START_STEPS.map((step) => [step, 0])) }
    for (const row of rows) {
      if (!inWindow(row, since)) continue
      const n = Number(row.n)
      if (row.source === VIEWER_COPY_REF && VIEWER_START_STEPS.includes(row.step)) out.start[row.step] += n
      if (!VIEWER_STEPS.includes(row.step)) continue
      const found = fieldOf(row)
      if (!found || !VIEWER_SURFACES.includes(found[1])) continue
      const [field, surface] = found
      out[field] += n
      out.bySurface[surface] = out.bySurface[surface] || empty()
      out.bySurface[surface][field] += n
    }
    return out
  }
  return { today: window(today), week: window(weekStart) }
}
