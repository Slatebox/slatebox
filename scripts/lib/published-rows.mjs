// Presentations published by the version this runs in, through its own methods over the stubs' database (meteor-stubs.mjs),
// as { name: { row, slate, seen } }: the row and the slate as stored, and a digest of what a visitor is given. The rows of
// scripts/fixtures/published-rows were made with it in the version each file is called by; to add another version's, run it there:
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs scripts/lib/published-rows.mjs <file.json.gz> [names...]
// (Slatebox planned one again by itself in 2.77.0, which left the deck of its style beside other steps: made here by hand.)
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { meteor } from '../meteor-stubs.mjs'
import { stepKey } from '../../web/app/imports/api/common/speaker-notes.mjs'
import { composeDeck, localDirection } from '../../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { STYLE_IDS } from '../../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { slateLayout } from '../../web/app/server/methods/presentationLayout.mjs'

export const clone = (value) => JSON.parse(JSON.stringify(value))
export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
export const me = { userId: 'own' }
const note = (id, text, x, y, kids = [], more = {}) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80, ...more }, relationships: { associations: kids.map((childId) => ({ childId, id: childId })) } })
const NOTES = () => [
  note('r', 'Open the shop', 600, 0, ['a', 'b', 'c']), note('a', 'Find a room', 0, 300, ['a1', 'a2']), note('b', 'Hire two people', 600, 300, ['b1']), note('c', 'Tell the street', 1200, 300, ['c1']),
  note('a1', 'Near the station', 0, 600), note('a2', '90 dollars a day', 300, 600), note('b1', 'One who bakes', 600, 600), note('c1', 'A sign and a party', 1200, 600),
]
// a design of two pages, with the notes that stand on each
const page = (id, x) => ({ options: { id, text: '', xPos: x, yPos: 0, width: 816, height: 1056, page: { v: 1, unit: 'in', w: 8.5, h: 11 } }, relationships: { associations: [] } })
const PAGES = () => [page('p1', 0), page('p2', 900), ...[['head', 'p1', 40, 'Lost cat'], ['call', 'p1', 40, 'Call 555-0142'], ['way', 'p2', 940, 'The way there']].map(([id, pageId, x, text], k) => note(id, text, x, 200 + 160 * (k % 2), [], { pageId }))]
/** The database with one person, their slate and what they made of it. A design is there where the design studio is on. */
export async function world(slate, row) {
  const { db } = meteor
  process.env.SLATEBOX_DESIGN = slate.nodes.some(({ options }) => options.page) ? '1' : '0'
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne(clone(slate)); await db.slatePresentations.insertOne(clone(row))
  return db
}
export const visitor = async () => clone((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation)
export const opened = async () => clone(await meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } }))
/** Publish as the page does it, with what it has open. */
export async function publish(open) {
  const slate = await meteor.db.slates.findOne({ _id: 'plan' })
  return meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: slateLayout(slate).layout, viewpoints: open.viewpoints, direction: open.direction, style: open.style }))
}
// (which step is which, and who chose what of a scene, is no visitor's to read)
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
const forEyes = (key, value) => (['sid', 'hand', 'publishedAt'].includes(key) ? undefined : key === 'lift' && value ? { ...value, set: undefined, auto: undefined, chosen: undefined } : value)
/** What a visitor is given, as one line to compare. */
export const seenAs = (row) => createHash('sha256').update(JSON.stringify(sorted(JSON.parse(JSON.stringify(row, forEyes))))).digest('hex')

async function rows(only) {
  process.chdir(fileURLToPath(new URL('../../web/app', import.meta.url)))
  await import('../../web/app/server/permissions.js')
  await import('../../web/app/server/methods/presentations.js')
  const { deps } = await import('../../web/app/server/actions/mount.js')
  const { presentationsSetStyle } = await import('../../web/app/server/actions/presentations.mjs')
  const plan = (options = {}, nodes = NOTES()) => ({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true, containerStyle: { backgroundColor: '#ffffff' }, ...options }, nodes })
  /** As Slatebox plans it without the agent; agent: as the agent does, in its own words. */
  const planned = (slate, agent = false) => {
    const { layout } = slateLayout(slate), direction = localDirection(layout, { name: 'Plan' })
    if (agent) { delete direction.local; direction.title = 'A shop by spring'; direction.closing = 'Shall we sign?'; direction.steps.forEach((step, k) => { if (step.layout !== 'focus') step.caption = `What the agent says at ${k}` }) }
    const deck = composeDeck(layout, direction, { style: direction.style })
    return { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'Ana', version: 1, updated: 10, timestamp: 10, name: 'Plan', showNarrative: true, automatic: !agent, presentationData: layout, viewpoints: deck.steps, direction, style: deck.style }
  }
  const update = (change) => meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, ...change }))
  const type = async (k, words) => { const { viewpoints } = await opened(), before = clone(viewpoints[k]); viewpoints[k].narrative = words; await update({ viewpoints, updatedViewpoint: { ...viewpoints[k], at: k }, before }) }
  const wear = async (id) => presentationsSetStyle.handler({ kind: 'user', userId: 'own', isAnonymous: false }, { shareId: 'planShare', style: id }, { deps, now: () => 20, resource: await meteor.db.slates.findOne({ _id: 'plan' }) })
  const raise = async (k) => { const row = await meteor.db.slatePresentations.findOne({ _id: 'p' }), steps = row.deck?.steps ?? row.viewpoints; await update({ scenes: [{ step: k, notes: stepKey(steps[k]), set: { turn: 20 } }] }) }
  const dark = { containerStyle: { backgroundColor: '#101418' } }, out = {}
  const make = async (name, { slate = plan(), agent = false, style = null, then = null, after = null } = {}) => {
    if (only.length && !only.includes(name)) return
    const db = await world(slate, planned(slate, agent))
    if (style) await wear(style)
    await then?.()
    await publish(await opened())
    await after?.(db)
    out[name] = { row: clone(await db.slatePresentations.findOne({ _id: 'p' })), slate: clone(await db.slates.findOne({ _id: 'plan' })), seen: seenAs(await visitor()) }
  }
  await make('planned by itself')
  await make('one line typed', { then: () => type(1, 'We open in May') })
  await make('planned by the agent', { agent: true })
  await make('on a dark slate', { slate: plan(dark) })
  await make('one step in 3D', { then: () => raise(1) })
  await make('a note with a link to another slate', { slate: plan({}, NOTES().map((one) => (one.options.id === 'c' ? { ...one, options: { ...one.options, link: { show: true, type: 'slate', data: 'otherShare' } } } : one))) })
  for (const style of STYLE_IDS) await make(`in ${style}`, { agent: style === 'neon', style })
  await make('in voyage, in 3D', { style: 'voyage', then: () => raise(2) })
  await make('in stage, on a dark slate', { slate: plan(dark), style: 'stage' })
  await make('in stage, a step taken off', { style: 'stage', then: async () => { const { viewpoints } = await opened(), [gone] = viewpoints.splice(2, 1); await update({ viewpoints, deletedViewpoint: { ...gone, at: 2 } }) } })
  const again = (rise) => async (db) => {
    const { viewpoints } = planned(plan())
    await db.slatePresentations.updateOne({ _id: 'p' }, { $set: { automatic: true, viewpoints: clone(viewpoints).map((step, k) => ({ ...step, ...(rise && k === 1 && { lift: {} }) })) } })
  }
  await make('in stage, planned again by itself', { style: 'stage', after: again(false) })
  await make('in voyage, planned again by itself in 3D', { style: 'voyage', after: again(true) })
  await make('a design of two pages', { slate: plan({}, PAGES()) })
  await make('a design, a page in 3D', { slate: plan({}, PAGES()), then: () => raise(1) })
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = fileURLToPath(new URL(process.argv[2], `file://${process.cwd()}/`)), made = await rows(process.argv.slice(3))
  writeFileSync(file, gzipSync(JSON.stringify(made), { level: 9 }))
  console.log(`${Object.keys(made).length} rows, ${JSON.stringify(made).length} letters`)
  process.exit(0)
}
