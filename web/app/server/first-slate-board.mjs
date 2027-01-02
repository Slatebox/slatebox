// The first run's board, built from its plan (imports/api/common/first-slate.mjs) with no agent call:
// a business brief read by the same readers as Ask Slatebox, a library preset or sample with its cards,
// lanes, or typed steps. Nothing on it explains Slatebox (owner, 2026-12-28): the board says its own rules,
// and Ask Slatebox the rest under "What can this do?" (board-says.mjs). Server only: it brings the boards' rules. Pure apart from `today`, which dates a plan from the next Monday.
import { holdsManyBoards } from '../imports/api/common/slate-boards.mjs'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { catalogPreset } from 'slateboxjs/catalog'
import { isoAt, nextMonday, planSamples, presetRules, scheduleLaunch, weekendAt } from 'slateboxjs/workshops/rules'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { businessBoardFromBrief } from '../imports/api/common/business-board-brief.mjs'
import { workshopFromLaneBrief } from '../imports/api/common/native-lane-brief.mjs'
import { nativeFlowchartFromBrief } from '../imports/api/common/native-diagram-brief.mjs'
import { drawPastedMermaid, readPastedMermaid } from '../imports/api/common/brief-slate.mjs'
import { asksAbout, pastedDiagram } from '../imports/api/common/pasted-diagram.mjs'
import { componentSet } from '../imports/api/common/component-add.mjs'
import { workshopOrigin } from '../imports/api/common/workshop-look.mjs'
import { FIRST_SLATE_VERSION } from '../imports/api/common/first-slate.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { ECOSYSTEM_ASKS, ECOSYSTEM_KEY, ECOSYSTEM_TITLE, ECOSYSTEM_VERSION, ecosystemOperations } from '../imports/api/common/welcome-ecosystem.mjs'

// The plan samples take the day they count from; the nested boards are not dated.
const dated = { 'launch-plan': true, 'go-live': true, 'hiring-plan': true }
const sampleOf = (name, today) => dated[name] ? clearOfHolidays(planSamples[name](today)) : catalogSamples[name]()

// A launch day on a weekend or between Dec 24 and Jan 1 is no launch day: it moves to the last workday
// before, while the work still fits by then, else to the first workday after.
const offDay = (origin, day) => { const md = isoAt(origin, day).slice(5); return md >= '12-24' || md <= '01-01' || weekendAt(origin, day) }
export function clearOfHolidays(board) {
  const origin = board?.clock?.origin, day = board?.launch?.day
  if (board?.kind !== 'launch-plan' || !origin || !Number.isFinite(day) || !offDay(origin, day)) return board
  const done = Math.max(0, ...[...scheduleLaunch(board).values()].map(task => task.to))
  const at = day => ({ ...board, launch: { ...board.launch, day } })
  for (let earlier = day - 1; earlier >= done; earlier--) if (!offDay(origin, earlier)) return at(earlier)
  for (let later = day + 1; later <= day + 21; later++) if (!offDay(origin, later)) return at(later)
  return board
}

const slug = (label, used) => {
  const base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'card'
  let id = /^[a-z0-9]/.test(base) ? base : 'c-' + base
  for (let n = 2; used.has(id); n++) id = base + '-' + n
  used.add(id)
  return id
}

/**
 * A library preset with its lanes renamed or dropped, a lane's limit changed, and the plan's cards. A card goes to any column, as in life, unless
 * the plan or their words ask for one column at a time (oneAtATime): that rule is set here, whatever the library's own board has.
 */
function presetBoard({ preset, lanes, capacity = {}, cards = [], oneAtATime = false }) {
  const board = catalogPreset(preset)
  if (lanes) board.lanes = lanes.map(([id, label]) => ({ id, label }))
  const kept = new Set(board.lanes.map(lane => lane.id)), set = board.behaviour.rules[0]?.set
  board.behaviour.rules = board.behaviour.rules
    .filter(rule => rule.kind !== 'path' || rule.from !== 'any')
    .filter(rule => (rule.where === undefined || kept.has(rule.where)) && (rule.lane === undefined || kept.has(rule.lane)))
    .map(rule => rule.kind === 'capacity' && capacity[rule.where] ? { ...rule, max: capacity[rule.where] } : rule)
  if (oneAtATime) board.behaviour.rules.unshift({ id: 'one-at-a-time', on: true, severity: 'refuse', set, kind: 'path', from: 'any', noSkip: true })
  const used = new Set(board.lanes.map(lane => lane.id))
  board.cards = cards.map(({ lane, label }) => {
    if (!kept.has(lane)) throw new Error('No lane ' + lane + ' on ' + preset)
    return { id: slug(label, used), label, laneId: lane }
  })
  return board
}

/** A library sample with cards renamed, moved under another card, or taken away (with what sits under them), and its quotes' customers renamed. */
function sampleBoard({ sample, relabel = {}, reparent = {}, remove = [], sources = {} }, today) {
  const board = sampleOf(sample, today)
  const gone = new Set(remove)
  for (let grew = true; grew;) {
    grew = false
    for (const card of board.cards) if (card.parentId && gone.has(card.parentId) && !gone.has(card.id) && !reparent[card.id]) { gone.add(card.id); grew = true }
  }
  board.cards = board.cards.filter(card => !gone.has(card.id)).map(card => ({
    ...card, ...(relabel[card.id] && { label: relabel[card.id] }), ...(reparent[card.id] && { parentId: reparent[card.id] }),
    ...(card.source && sources[card.source] && { source: sources[card.source] }),
  }))
  return board
}

/** A launch plan read from a brief, dated from the next Monday and given the library plan's rules. */
function datedPlan(board, today) {
  if (board.kind !== 'launch-plan') return board
  return clearOfHolidays({ ...board, clock: { origin: nextMonday(today) },
    behaviour: presetRules([{ kind: 'workdays' }, { kind: 'deadline', at: 'launch' }, { kind: 'cascade', onConflict: 'push' }]) })
}

/** The plan's board as a workshop (validated), or null for typed steps (a drawing, no board). Throws when it can't be built. */
export function firstWorkshop(plan, { today } = {}) {
  const spec = plan.board
  let board
  if (spec.kind === 'brief') {
    board = businessBoardFromBrief(spec.brief)
    if (!board) throw new Error('That brief opens no board.')
    if (spec.dated) board = datedPlan(board, today)
  } else if (spec.kind === 'preset') board = presetBoard(spec)
  else if (spec.kind === 'sample') board = sampleBoard(spec, today)
  else if (spec.kind === 'lanes') board = workshopFromLaneBrief(spec.brief)
  else if (spec.kind === 'steps') return null
  else if (spec.kind === 'ready') board = spec.workshop
  else throw new Error('Unknown board kind ' + spec.kind)
  return validateWorkshop(plan.title ? { ...board, title: plan.title } : board)
}

/** The sentence that says where the importer stopped in a Mermaid diagram among these words, or ''. */
export function whereStopped(text) {
  const found = pastedDiagram(text)
  if (found?.kind !== 'mermaid' || asksAbout(found.words)) return ''
  try { readPastedMermaid(found); return '' } catch (error) { return error.message }
}

/** The slate a plan makes (firstSlateContent), a diagram they pasted drawn first: layOut is pasted-layout.mjs's. */
export async function firstSlateDrawn(plan, { today, layOut } = {}) {
  return firstSlateContent(plan, { today, pasted: plan.board?.kind === 'diagram' ? await drawPastedMermaid(plan.board.pasted, { layOut }) : null })
}

/**
 * The slate a first-run plan makes: its name, the board or the typed steps, near the corner of the slate,
 * and options.firstRun (the job, the starters Ask Slatebox opens with, who Share invites). pasted: a diagram's, as it was drawn.
 */
export function firstSlateContent(plan, { today, pasted = null } = {}) {
  const firstRun = { key: plan.key, job: plan.job ?? null, with: plan.with ?? null, starters: plan.starters, share: plan.share ?? null, v: FIRST_SLATE_VERSION }
  const brief = plan.creationBrief ? { creationBrief: plan.creationBrief } : {}
  // No board (their words, read as nothing structured): an empty slate named after them. The words are said in Ask Slatebox
  // (options.creationBrief), never drawn on the slate (owner, 2026-12-26).
  if (!plan.board) return { options: { name: plan.title || 'Untitled slate', ...brief, firstRun }, nodes: [], nativeCanvasDrawing: true }
  // Mermaid they pasted: as its importer draws it, and what it could not keep is said beside it
  if (pasted?.warnings.length) brief.creationBrief += `\n${pasted.warnings.join(' ')}`
  if (pasted?.slate) return { options: { ...pasted.slate.options, ...brief, firstRun }, nodes: pasted.slate.nodes }
  const workshop = pasted ? validateWorkshop(pasted.workshop) : firstWorkshop(plan, { today })
  if (!workshop) {
    // Typed steps: the drawing as they wrote it, a note per step.
    const drawing = nativeFlowchartFromBrief(plan.board.brief)
    return { options: { ...drawing.options, ...brief, name: plan.title || drawing.options.name, firstRun }, nodes: drawing.nodes }
  }
  const set = componentSet(workshop, workshopOrigin(null, []))
  return {
    options: { name: workshop.title, ...brief, firstRun, workshopOrigin: set['options.workshopOrigin'] },
    nodes: [], nativeCanvasDrawing: true, creative: set.creative,
  }
}

/**
 * "Make it yours": a board brief sent on a first-run slate whose only board is still as it was made
 * (revision 0) rebuilds that board in place, when it is the same kind, keeping its title, and a launch
 * plan its dates and rules. The board to store, or null (anything else is added beside, as before).
 */
export function firstRunReplace(slate, workshop) {
  const current = slate?.creative?.model?.kind === 'workshop' ? slate.creative.model.workshop : null
  if (!slate?.options?.firstRun || !current || slate.creative.revision !== 0 || !workshop?.kind || current.kind !== workshop.kind) return null
  if (holdsManyBoards(slate)) return null
  // (the look the board was made in stays its own: Workshop.look)
  const { look: _look, ...words } = workshop, look = current.look && { look: current.look }
  const kept = clearOfHolidays({ ...words, ...look, title: current.title,
    ...(workshop.kind === 'launch-plan' && current.clock && { clock: current.clock, ...(current.behaviour && { behaviour: current.behaviour }) }) })
  try { return validateWorkshop(kept) } catch { try { return validateWorkshop({ ...words, ...look, title: current.title }) } catch { return null } }
}

/**
 * Not made for new slates any more (methods/first-slate.js); slates that were made with it keep it.
 * The launch-day welcome's slate (Show HN, Product Hunt): "Where Slatebox fits", every note drawn by the engine's own
 * applier from welcome-ecosystem.mjs (no agent call, nothing metered), with options.firstRun: the welcome it greets,
 * and the page's three asks as Ask Slatebox's starters. origin: the app's own address, for the chips' links.
 */
export function welcomeSlateContent({ welcome = null, origin = 'https://app.slatebox.com' } = {}) {
  let host = 'https://app.slatebox.com'
  try { host = new URL(origin).origin } catch { /* the default */ }
  const { operations } = ecosystemOperations({ origin: host })
  let slate = { options: { name: ECOSYSTEM_TITLE, description: '' }, nodes: [] }
  for (let i = 0; i < operations.length; i += 50) {
    slate = applyPlanToJSON(slate, { message: 'Slatebox draws the welcome page', operations: operations.slice(i, i + 50) }, { userMessage: 'Slatebox draws the welcome page on its background', requireMatches: true }).slate
  }
  const firstRun = { key: ECOSYSTEM_KEY, job: null, with: null, starters: ECOSYSTEM_ASKS.map(text => ({ text })), share: null, page: ECOSYSTEM_VERSION, v: FIRST_SLATE_VERSION, ...(welcome && { welcome }) }
  return { options: { ...slate.options, name: ECOSYSTEM_TITLE, firstRun }, nodes: slate.nodes, nativeCanvasDrawing: true }
}
