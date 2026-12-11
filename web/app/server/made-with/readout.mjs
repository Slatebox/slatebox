// What "Made with Slatebox · Make your own" brings (made-with.mjs), for the growth readout (admin.growth `live.madeWith`, read
// by the launch watch): the funnel's own day counts (growthDays rows, probes never in them) for source 'made-with', by
// the surface it was pressed on (the row's campaign: growth.mjs sourceFromLocation). Counts only: no account, slate or
// address. Pure: tested in scripts/made-with.test.mjs.
import { MADE_WITH_REF, MADE_WITH_SURFACES } from '../../imports/api/common/made-with.mjs'

/** The funnel steps the readout counts, in order: arrived by the link, first visit, first slate, signed up, first share. */
export const MADE_WITH_READ_STEPS = Object.freeze(['landing', 'visit', 'slate', 'signup', 'share'])
const DAY = 86_400_000
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
const empty = () => Object.fromEntries(MADE_WITH_READ_STEPS.map((step) => [step, 0]))

/**
 * rows: growthDays rows ({ day, source, campaign, step, n }). → { today, week } each { ...steps, bySurface: { <surface>:
 * steps } } (a surface with nothing counted is left out; an unknown or missing campaign is 'other').
 */
export function madeWithReadout(rows = [], { now = Date.now() } = {}) {
  const today = dayOf(now)
  const weekStart = dayOf(Date.parse(`${today}T00:00:00Z`) - 6 * DAY)
  const counted = (row, since) => row?.source === MADE_WITH_REF && typeof row.day === 'string' && row.day >= since && row.day <= today
    && MADE_WITH_READ_STEPS.includes(row.step) && Number(row.n) > 0
  const window = (since) => rows.filter((row) => counted(row, since)).reduce((out, row) => {
    const surface = MADE_WITH_SURFACES.includes(row.campaign) ? row.campaign : 'other'
    const bySurface = out.bySurface[surface] || empty()
    return {
      ...out,
      [row.step]: out[row.step] + Number(row.n),
      bySurface: { ...out.bySurface, [surface]: { ...bySurface, [row.step]: bySurface[row.step] + Number(row.n) } },
    }
  }, { ...empty(), bySurface: {} })
  return { today: window(today), week: window(weekStart) }
}
