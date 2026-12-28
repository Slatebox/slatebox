// What links anyone can open, and files made of slates, bring (growth.mjs LINK_STEPS; server/shared-links/counting.mjs),
// for the growth readout (admin.growth live.sharedLinks): the funnel's own day counts (growthDays rows, probes never in
// them), apart for what an agent made and what a person did. After the open: their own copy and a sign-up after it (the
// viewer steps, surfaces link and agentlink), and what became of the people the button brought (source viewer-copy, that
// campaign): first slate, signed up, changed a slate by hand. Counts only. Pure: scripts/shared-links-counting.test.mjs.
import { LINK_MAKERS, LINK_STEPS, VIEWER_STEPS, linkStepKind, viewerStepKind } from '../../imports/api/common/growth.mjs'
import { VIEWER_COPY_REF } from '../../imports/api/common/viewer-copy.mjs'

const DAY = 86_400_000
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
const SURFACE = { agentlink: 'agent', link: 'person' }
/** The people the page's button brought, as the funnel counts them. */
const CAME = { visit: 'visits', slate: 'slates', signup: 'signups', activated: 'activated' }
const side = () => ({ exports: 0, made: 0, off: 0, opens: 0, played: 0, copies: 0, copySignups: 0, visits: 0, slates: 0, signups: 0, activated: 0 })

/** rows: growthDays rows ({ day, source, campaign, step, kind, n }) → { today, week }, each { agent, person, files, shown, exports }: files saved from links, and shown elsewhere. */
export function linkReadout(rows = [], { now = Date.now() } = {}) {
  const today = dayOf(now)
  const window = (since) => {
    const out = { ...Object.fromEntries(LINK_MAKERS.map((maker) => [maker, side()])), files: {}, shown: {}, exports: {} }
    const add = (bag, key, n) => { bag[key] = (bag[key] || 0) + n }
    for (const row of rows) {
      const n = Number(row?.n)
      if (typeof row?.day !== 'string' || row.day < since || row.day > today || !(n > 0)) continue
      if (row.source === VIEWER_COPY_REF && SURFACE[row.campaign] && CAME[row.step]) out[SURFACE[row.campaign]][CAME[row.step]] += n
      if (VIEWER_STEPS.includes(row.step)) {
        const [surface, offer] = (viewerStepKind(row.step, row.kind) || '').split('-')
        if (!SURFACE[surface]) continue
        if (row.step === 'viewer-copy-made') out[SURFACE[surface]].copies += n
        else if (row.step === 'viewer-signup' && offer) out[SURFACE[surface]].copySignups += n
      }
      const kind = LINK_STEPS.includes(row.step) ? linkStepKind(row.step, row.kind) : null
      if (!kind) continue
      const [what, maker] = kind.split('-')
      if (row.step === 'link-file') add(maker === 'shown' ? out.shown : out.files, what, n)
      else if (row.step === 'link-made') out[what].made += n
      else if (row.step === 'link-off') out[what].off += n
      else if (row.step === 'link-open') out[maker][what === 'present' ? 'played' : 'opens'] += n
      else {
        out[maker].exports += n
        add(out.exports, what, n)
      }
    }
    return out
  }
  return { today: window(today), week: window(dayOf(Date.parse(`${today}T00:00:00Z`) - 6 * DAY)) }
}
