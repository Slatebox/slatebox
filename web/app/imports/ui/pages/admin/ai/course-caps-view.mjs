// Admin → AI control → Course builder (CourseBuilderCaps.jsx): the table of caps by tier, the form's text from the
// caps in force, and the action's input from the form (only what changed). Plain data, tested in
// scripts/learn-public-caps.test.mjs. Amounts are micro-dollars on the server and dollars here.
import { DEFAULT_PUBLIC_COURSE_CAPS, PUBLIC_COURSE_TIERS, TIER_PARTS, isCostCap } from '../../../../api/common/learn/public-course-caps.mjs'

export const COURSE_CAP_TIER_LABELS = Object.freeze({
  guest: 'Guest', unconfirmed: 'Saved, email not confirmed', member: 'Confirmed member', pro: 'Pro or Business', ownKey: 'Own key',
})

export const COURSE_CAP_PARTS = Object.freeze([
  { part: 'BuildsPerDay', label: 'Builds started a day' },
  { part: 'PublishesPerDay', label: 'Published a day' },
  { part: 'BuildMicros', label: 'Spending limit a build ($)', dollars: true },
  { part: 'MaxMinutes', label: 'Longest course (minutes)' },
  { part: 'Revisions', label: 'Revisions a build' },
])

export const COURSE_CAP_GLOBALS = Object.freeze([
  { key: 'guestBuildsPerAddressPerDay', label: 'Guest builds a day, per network address', help: 'On Cloud, guests get none when no address is known; without a meter they are counted per person only then.' },
  { key: 'buildsPerAddressPerDay', label: 'Saved accounts\' builds a day, per network address', help: 'On Cloud only, when the address is known. Own keys are not counted. Past it: try tomorrow, or add your own key.' },
  { key: 'cloudMicrosPerDay', label: 'Most all builds may cost a day, all of Cloud ($)', help: "Past it: 'Course building is busy today, try tomorrow.' Reading courses goes on.", dollars: true },
  { key: 'guestCloudMicrosPerDay', label: "Most guests' builds may cost a day, all of Cloud ($)", help: 'Inside the Cloud cap, so members always keep the rest.', dollars: true },
  { key: 'reportsPerDay', label: 'Reports a day, per account and per network address', help: 'Stays on without a meter.' },
  // courses from the person's own resources (owner 2026-12-05): 1 turns it on for a tier, 0 off
  { key: 'proResourceCourses', label: 'Courses from your own posts: Pro or Business (1 on, 0 off)', help: 'On Cloud this is part of Pro. Without a meter every signed-in person has it whatever is set here.' },
  { key: 'memberResourceCourses', label: 'Courses from your own posts: confirmed members (1 on, 0 off)', help: 'Off on Cloud: members get the free tries below instead.' },
  { key: 'unconfirmedResourceCourses', label: 'Courses from your own posts: saved, email not confirmed (1 on, 0 off)' },
  { key: 'ownKeyResourceCourses', label: 'Courses from your own posts: own key (1 on, 0 off)', help: 'Off on Cloud: an own key is not a way round Pro.' },
  { key: 'guestResourceCourses', label: 'Courses from your own posts: guests (1 on, 0 off)', help: 'Guests save their account first. Without a meter this is the only switch that opens it to guests.' },
  { key: 'resourceFreeTries', label: 'Free tries of courses from your own posts, ever, per saved account', help: 'For a tier that does not have it. Given back when a build fails before anything is drafted.' },
  { key: 'resourcesPerBuild', label: 'Resources one course build reads' },
  { key: 'resourceReadsPerDay', label: 'Pages read for resources a day, per person' },
  { key: 'resourceReadsPerAddressPerDay', label: 'Pages read for resources a day, per network address', help: 'Not counted without a meter.' },
])

/** Every field: { key, label, dollars, cost (off without a meter) }, the tier table's cells then the global ones. */
export const COURSE_CAP_FIELDS = Object.freeze([
  ...PUBLIC_COURSE_TIERS.flatMap((tier) => COURSE_CAP_PARTS
    .map(({ part, label, dollars }) => ({ key: `${tier}${part}`, tier, part, label: `${COURSE_CAP_TIER_LABELS[tier]}: ${label.toLowerCase()}`, dollars: Boolean(dollars) }))
    .filter((f) => Object.hasOwn(DEFAULT_PUBLIC_COURSE_CAPS, f.key))),
  ...COURSE_CAP_GLOBALS.map((g) => ({ ...g, dollars: Boolean(g.dollars) })),
].map((f) => ({ ...f, cost: isCostCap(f.key) })))

if (COURSE_CAP_FIELDS.length !== Object.keys(DEFAULT_PUBLIC_COURSE_CAPS).length || TIER_PARTS.length !== COURSE_CAP_PARTS.length) {
  throw new Error('course-caps-view: every cap needs a field')
}

const dollarsText = (micros) => String(Math.round(micros / 10_000) / 100)

/** The form's text from the caps in force. */
export function courseCapsForm(caps = {}) {
  return Object.fromEntries(COURSE_CAP_FIELDS.map((f) => [f.key, caps[f.key] === undefined ? '' : f.dollars ? dollarsText(caps[f.key]) : String(caps[f.key])]))
}

/**
 * The action's input (learn.publicCourses.caps.set caps): the fields that changed, as whole numbers (dollars to
 * micro-dollars). Throws an Error with words for a field that is not a number.
 */
export function courseCapsInput(form = {}, current = {}) {
  const out = {}
  for (const f of COURSE_CAP_FIELDS) {
    const text = String(form[f.key] ?? '').trim()
    if (text === '') continue
    const n = Number(text)
    if (!Number.isFinite(n) || n < 0) throw new Error(`${f.label}: enter a number, 0 or more.`)
    if (!f.dollars && !Number.isInteger(n)) throw new Error(`${f.label}: enter a whole number.`)
    const value = f.dollars ? Math.round(n * 1_000_000) : n
    if (value !== current[f.key]) out[f.key] = value
  }
  return out
}

/** The table's cell for a tier and a part: its field, or null (an own key has no spending limit). */
export const courseCapCell = (tier, part) => COURSE_CAP_FIELDS.find((f) => f.tier === tier && f.part === part) || null
