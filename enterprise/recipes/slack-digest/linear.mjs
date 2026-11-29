// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The weekly digest's Linear section (pure): the picked teams' open projects (ctx.vendor.linear
// projects(): one call per 50, 0 tokens) against how they stood when the week began, as one frame of
// notes, "Linear: ENG, WEB":
//   slipped    a target date later than at the start of the week: "Slipped: Checkout v2, Dec 19 → Dec 28"
//   worse      health that got worse: "Now off track: Ledger v3 (was at risk)"
//   overdue    a target date already past: "Overdue: Fraud rules, due Nov 15"
//   updates    each project update posted in the week: "Update on Checkout v2 (at risk): Payment sheet…"
// The start of the week is the snapshot the digest kept at its last run of the week before (in its
// cursor), so a rerun the same week compares with the same start. The first digest has no start yet:
// it says slips and health changes show from the next one.
import { count, plain, shortDate } from '../_shared/text.mjs'
import { daysBetween, isoDayIn } from '../_slack-ledger/dates.mjs'

export const LINEAR_DIGEST_LIMITS = Object.freeze({ perKind: 6 })
const HEALTH_WORDS = Object.freeze({ onTrack: 'on track', atRisk: 'at risk', offTrack: 'off track' })
const SEVERITY = Object.freeze({ offTrack: 0, atRisk: 1, onTrack: 2 })
const inWeek = (day, start) => Boolean(day) && daysBetween(start, day) >= 0 && daysBetween(start, day) < 7
const day = (iso) => shortDate(iso + 'T00:00:00Z')

/** Where each project stands now, kept for next week's comparison: { target: { id: day|null }, health: { id: health|null } }. */
export function linearSnapshot(projects) {
  return {
    target: Object.fromEntries(projects.map((p) => [p.id, p.targetDate || null])),
    health: Object.fromEntries(projects.map((p) => [p.id, p.health || null])),
  }
}

/**
 * The section's notes. projects: session.projects(teams).projects (open ones); week: its Monday (ISO);
 * today (ISO, the owner's zone); base: the snapshot from the start of the week, or null; teams: the
 * picked team ids; gap: the last digest that read Linear was before last week (so there is no start).
 * → { frame, nodes, totals: { slipped, worse, overdue, updates } }
 */
export function linearSection({ projects, week, today, tz = 'UTC', base = null, gap = false, teams = [] }) {
  const nodes = []
  const members = []
  const note = (key, text, link = null) => {
    nodes.push({ key: `linear/${key}`, text: plain(text, 240), ...(link && { link }) })
    members.push(`linear/${key}`)
  }
  const byName = (a, b) => a.name.localeCompare(b.name)
  const slipped = base ? projects.filter((p) => p.targetDate && base.target?.[p.id] && p.targetDate > base.target[p.id]).sort(byName) : []
  const worse = base ? projects.filter((p) => p.health && base.health?.[p.id] && SEVERITY[p.health] < SEVERITY[base.health[p.id]]).sort(byName) : []
  const overdue = projects.filter((p) => p.targetDate && p.targetDate < today).sort((a, b) => a.targetDate.localeCompare(b.targetDate) || byName(a, b))
  const updates = projects.filter((p) => p.lastUpdate?.at && inWeek(isoDayIn(Date.parse(p.lastUpdate.at), tz), week)).sort((a, b) => String(a.lastUpdate.at).localeCompare(String(b.lastUpdate.at)))

  for (const p of slipped.slice(0, LINEAR_DIGEST_LIMITS.perKind)) note(`slip:${p.id}`, `Slipped: ${p.name}, ${day(base.target[p.id])} → ${day(p.targetDate)}`, p.url)
  for (const p of worse.slice(0, LINEAR_DIGEST_LIMITS.perKind)) note(`health:${p.id}`, `Now ${HEALTH_WORDS[p.health]}: ${p.name} (was ${HEALTH_WORDS[base.health[p.id]]})`, p.url)
  for (const p of overdue.slice(0, LINEAR_DIGEST_LIMITS.perKind)) note(`overdue:${p.id}`, `Overdue: ${p.name}, due ${day(p.targetDate)}`, p.url)
  for (const p of updates.slice(0, LINEAR_DIGEST_LIMITS.perKind)) {
    const health = p.lastUpdate.health && HEALTH_WORDS[p.lastUpdate.health] ? ` (${HEALTH_WORDS[p.lastUpdate.health]})` : ''
    note(`update:${p.id}`, `Update on ${p.name}${health}: ${p.lastUpdate.excerpt || 'no text'}`, p.lastUpdate.url || p.url)
  }
  if (!nodes.length) note('none', 'No Linear project news this week.')
  if (!base && gap) note('first', 'Slips and health changes show from next week\'s digest on (last week had no digest that read Linear).')
  else if (!base) note('first', 'Slips and health changes show from next week\'s digest on (this is the first one that saw these projects).')

  const keys = [...new Set(projects.flatMap((p) => p.teams || []).filter((t) => teams.includes(t.id)).map((t) => t.key))].sort()
  const totals = { slipped: slipped.length, worse: worse.length, overdue: overdue.length, updates: updates.length }
  return { frame: { key: 'frame:linear', text: plain(`Linear: ${keys.join(', ') || count(teams.length, 'team', 'teams')}`, 80), members }, nodes, totals }
}
