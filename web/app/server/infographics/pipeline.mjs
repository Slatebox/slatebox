// The infographic agent pipeline (owner AppC, A4 and P2-6). See docs/infographics-contract.md §5.
//
// 1. facts:   brief + sources (URLs through the existing safe reader, pasted text, selected notes, a slate) → fact
//             sheet (surface `infographic`, prompt infographic.facts), checked in code (facts.mjs).
// 2. plan:    fact sheet → content JSON (prompt infographic.plan). Words, fact references and checked vector art (content.mjs).
// 3. compile: compileVariants (AppA) → 3 variants.
// 4. check:   bounding boxes (check.mjs), then one vision critique per variant (surface infographic.critique), at
//             most config.critiqueRounds fix rounds, as Fix lists back into compile.
// 5. land:    the picked variant as agent edits the person keeps or discards (land.mjs, the create action).
// One plan is one metered agent request (deps.metered, meter feature infographic): the fact sheet, the plan, the
// retries and the critiques inside it. A hero picture is another (makeHero, meter feature infographic-hero). Where the
// meter holds money for the run, every call is fitted to what is left of it before it is sent (budget.mjs): context.money.
//
// Pure apart from what deps brings: the tests drive it with injected models (no live provider).
import { CONFIG_DEFAULTS, DATA_KINDS, DEFAULT_FRAME, FRAME_PRESETS } from '../../imports/api/common/infographics/contract.mjs'
import { factMap, recordFromView } from '../../imports/api/common/infographics/model.mjs'
import { promptRef } from '../ai-control/prompts/index.mjs'
import { readOwnFacts } from '../own-facts.mjs'
import { abortOf, cutOff, OVER_BUDGET, toolArgs } from './answer.mjs'
import { BUDGET_WORDS, droppedWords, imageTokensOf, overWords, pngSize, runBudget } from './budget.mjs'
import { checkFacts, factsRequest, FACTS_TOOL, needsApproval } from './facts.mjs'
import { contentFrom, contentProblems, dropUnbackedProductClaims, dropUnsourcedClaims, factsOnPage, headerCells, normalizeContent, PLAN_TOOL, planRequest, retryTurns, tidyComparisons, tidyTimelines, withIcons } from './content.mjs'
import { comparisonAsk, countedLists, listOf, plainAsks, requestedCounts, sectionForCount } from './compare.mjs'
import { atStep } from './steps.mjs'
import { boxCheck, critiqueRequest, mergeFixes, readFixes, CRITIQUE_TOOL } from './check.mjs'
import { applyPatch, editRequest, EDIT_TOOL } from './edit.mjs'
import { gatherSources, sourceList } from './sources.mjs'
import { LEAST_OUTPUT } from './cost.mjs'
import { HERO_WORDS, heroAllowed, heroNotesOn, heroOperations, heroPrompt, heroOver, pageNow, placeForPicture } from './hero.mjs'
import { boxOf } from './hero-place.mjs'
import { fitOperations, leftOutWords, PLAN_OPERATIONS } from './fit.mjs'
import { PLAN_REFUSALS } from './refusals.mjs'
import { amongLooks, asksDrawing, posterLast, withoutPosterWords, withScene } from './first-look.mjs'
import { trueCounts } from './title-count.mjs'
import { langOf } from '../../imports/api/common/design/lang.mjs'
import { mendFacts, mendFoot, mendRefs, mendWords, plainPlan } from './plan-mend.mjs'

/** A refusal the actions turn into an API problem: status, code and a plain sentence. */
export class InfographicError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    if (details !== undefined) this.details = details
  }
}
const fail = (status, code, message, details) => { throw new InfographicError(status, code, message, details) }

export const PLAN_PROMPTS = Object.freeze(['infographic.facts', 'infographic.plan', 'infographic.critique'])

async function ask(deps, principal, request, which) {
  const response = await deps.ask(principal, request, which)
  const stopped = abortOf(response)
  if (stopped) fail(stopped.status, stopped.code, stopped.message)
  return response
}

const overBudget = (budget) => fail(402, OVER_BUDGET, overWords(budget?.short()))

// what only the person knows, and nothing they gave says any of it: asked for, never planned from nothing (own-facts.mjs)
function ownSheet(sheet, args, brief) {
  const { own } = readOwnFacts(args, brief)
  if (own.kind === 'missing' && !sheet.facts.some((fact) => fact.status !== 'unsourced')) fail(422, 'needs_facts', own.say)
  // told with the page: that what is on it is made up, or, where it is drawn from the facts there are, which ones are missing. Only with
  // something the sheet itself lists as not answered: a sentence that asks for what they gave is never passed on
  return own.kind === 'examples' || (own.kind === 'missing' && sheet.gaps.length) ? { ...sheet, ...(own.say && { says: own.say }) } : sheet
}
/** The fact sheet: one request, and one retry when the check dropped facts the agent can fix. */
async function factSheet(deps, principal, { brief, sources, config, budget }) {
  if (budget) return factSheetWithin(budget, deps, principal, { brief, sources, config })
  const request = factsRequest({ brief, sources, maxFacts: config.maxFacts, maxTokens: config.factsMaxTokens })
  const first = await ask(deps, principal, request, 'plan')
  let args = toolArgs(first, 'facts')
  // A fact sheet cut off at its cap has no facts at all (review of fix/infographic-keep: "Slatebox vs Miro" read the
  // compare page, recorded every claim on it with its quote, stopped at 4,000 tokens, and the page was planned from
  // nothing: "With no verified facts provided ..."). It is asked for once more, shorter, in the retry the run is priced for.
  if (!args && cutOff(first, request.maxTokens)) {
    const fewer = Math.min(config.maxFacts, FACTS_AFTER_CUT_OFF)
    const shorter = factsRequest({ brief, sources, maxFacts: fewer, maxTokens: config.factsMaxTokens })
    args = toolArgs(await ask(deps, principal, retryTurns(shorter, {}, [factsCutOff(fewer)], FACTS_TOOL.name), 'plan'), 'facts')
    return ownSheet(checkFacts(args, sources, { maxFacts: fewer, brief }), args, brief)
  }
  let sheet = checkFacts(args, sources, { maxFacts: config.maxFacts, brief })
  if (sheet.dropped.length && args) {
    args = toolArgs(await ask(deps, principal, retryTurns(request, args, sheet.problems, FACTS_TOOL.name), 'plan'), 'facts') || args
    sheet = checkFacts(args, sources, { maxFacts: config.maxFacts, brief })
  }
  return ownSheet(sheet, args, brief)
}

// What stands in for the person's words when they are sent once, as their source (budget.mjs facts: once).
export const WORDS_IN_SOURCE = 'Their words are the source of kind "person" below, in full.'

/**
 * The same inside the run's budget: the request is cut to what is left once the plan's part is kept back, and the retry
 * is asked only when it still fits. A sheet whose answer was cut off and cannot be asked for again has no facts, so the
 * run stops there, before the plan is paid for.
 */
async function factSheetWithin(budget, deps, principal, { brief, sources, config }) {
  const keep = budget.planReserve(smallPlan(planRequest({ brief, facts: [], config })))
  const build = (read, maxFacts, { once = false } = {}) => factsRequest({ brief: once && brief && read[0]?.kind === 'person' ? WORDS_IN_SOURCE : brief, sources: read, maxFacts, maxTokens: config.factsMaxTokens })
  const request = await budget.facts(build, sources, { maxFacts: config.maxFacts, keep }) || overBudget(budget)
  // an answer req.js could not read as JSON (shape) was cut off or broken: it is asked for once more, shorter
  const askFacts = async (asked) => {
    const response = await deps.ask(principal, asked, 'plan')
    if (response?.abort && response.shape === true) return { args: null, cut: true }
    const stopped = abortOf(response)
    if (stopped) fail(stopped.status, stopped.code, stopped.message)
    const args = toolArgs(response, 'facts')
    return { args, cut: !args && cutOff(response, asked.maxTokens) }
  }
  const again = (args, problems) => budget.fit(retryTurns({ ...request, maxTokens: config.factsMaxTokens }, args, problems, FACTS_TOOL.name), 'plan', { least: LEAST_OUTPUT.facts, keep })
  const { args, cut } = await askFacts(request)
  if (cut) {
    const fewer = Math.min(config.maxFacts, FACTS_AFTER_CUT_OFF)
    const shorter = await again({}, [factsCutOff(fewer)]) || overBudget(budget)
    // cut off twice: stopped here, before the plan is paid for, and not the conversation model's to try again (402)
    const fresh = (await askFacts(shorter)).args || fail(402, OVER_BUDGET, BUDGET_WORDS.noFacts)
    return ownSheet(checkFacts(fresh, sources, { maxFacts: fewer, brief }), fresh, brief)
  }
  const sheet = checkFacts(args, sources, { maxFacts: config.maxFacts, brief })
  if (!sheet.dropped.length || !args) return ownSheet(sheet, args, brief)
  const retry = await again(args, sheet.problems)
  if (!retry) {
    budget.say(droppedWords(sheet.dropped.length))
    return ownSheet(sheet, args, brief)
  }
  const second = (await askFacts(retry)).args
  return second ? ownSheet(checkFacts(second, sources, { maxFacts: config.maxFacts, brief }), second, brief) : ownSheet(sheet, args, brief)
}

/**
 * What the person asked for that the plan does not do, in words for the one repair call (never a reason to refuse a
 * usable plan): a comparison drawn as anything but a comparison section; a count they asked for ("the 5 stages") that no
 * section holds; a page of one data section when the fact sheet holds enough for more (TEST v2.10.11: pages were one or
 * two sections under the picture). → [advice]
 */
// "Stage 2", "Step 3", "Phase 4": a list item that only numbers itself (review of fix/infographic-keep: "the 6 stages of a
// startup fundraising journey" kept six by printing "Stage 2" to "Stage 5" with nothing under them)
const PLACEHOLDER_LABEL = /^(?:stage|step|phase|milestone|event|item|point|part)\s*#?\d{1,2}[.:]?$/i
export function planAdvice(content, { topic = '', facts = [], small = false } = {}) {
  const advice = []
  const sections = content?.sections || []
  const data = sections.filter((s) => DATA_KINDS.includes(s?.kind))
  if (comparisonAsk(topic) && !sections.some((s) => s?.kind === 'comparison'))
    advice.push('They asked to compare: show it as a comparison section (one column per thing compared, one row per point, every cell citing the fact that says it), not as steps or a list.')
  for (const count of requestedCounts(topic)) {
    const held = sectionForCount(sections, count)
    if (!held || listOf(held).length < count.n) advice.push(`They asked for ${count.n} ${count.noun}: give one ${count.kinds[0]} section exactly ${count.n} of them, one each, each named by what happens in it (never a numbered placeholder), and make room by leaving out something else.`)
  }
  const placeholders = sections.flatMap((s) => (listOf(s) || []).filter((item) => PLACEHOLDER_LABEL.test(String(item?.label ?? '').trim()) && !String(item?.note ?? '').trim()))
  if (placeholders.length) advice.push(`${placeholders.length} ${placeholders.length === 1 ? 'item says' : 'items say'} nothing (${placeholders.slice(0, 3).map((i) => `"${i.label}"`).join(', ')}): name every step, stage or event by what happens in it, from the facts or the person's words; when you cannot, show fewer and say so in the subtitle, never a numbered placeholder.`)
  // a comparison cell that only repeats a header says nothing (edges B26: phase names in every cell on thin input)
  const echoes = headerCells(content)
  if (echoes.length) advice.push(`${echoes.length} comparison ${echoes.length === 1 ? 'cell only repeats' : 'cells only repeat'} a row or column name (${echoes.slice(0, 3).map((c) => `${c.row} / ${c.column}: "${c.text}"`).join(', ')}): put in each cell what its fact says about that column for that row, or leave the row out.`)
  // a plan asked for without a drawing was told so at the start (smallPlan, PAGE_PLAN): nobody waits for a second one
  if (!small && !sections.some(s => s?.data?.pieces) && data.length < 2 && (facts || []).length >= 4)
    advice.push('The page shows one data section. Add another that shows more of the facts, or a complementary chart if they need a scale.')
  return advice
}

/**
 * The agent's plan as content: what code can fix safely fixed first (normalizeContent: ids, the title, one title and
 * hero, the section count), then checked. → { content, problems, fixed, advice }
 */
export function settlePlan(args, facts, { topic, checkContent, maxSections, small = false }) {
  if (!args) return { content: contentFrom(null, facts), problems: ['The agent did not plan the infographic.'], fixed: [], advice: [] }
  const { content: named, fixed } = normalizeContent(args, { topic, maxSections })
  // an id that is not on the fact sheet costs its own cell at most, never the plan (plan-mend.mjs)
  const { raw, read, out: unknown } = mendRefs(named, facts)
  if (read.length || unknown.length) fixed.push(`read ${read.length} fact ids with words after them, left out ${unknown.length} that name no fact`)
  // a verdict about a product that no fact backs is never printed (content.mjs dropUnsourcedClaims)
  const { content: claimed, dropped } = dropUnsourcedClaims(contentFrom(raw, facts))
  // nor a sentence about a product that no fact backs (content.mjs dropUnbackedProductClaims)
  const { content: said, dropped: unsaid } = dropUnbackedProductClaims(claimed, facts)
  // a timeline's pills never repeat its labels (content.mjs tidyTimelines)
  const { content: timed, fixed: renumbered } = tidyTimelines(said)
  // a comparison cell never only repeats its row's or a column's name (content.mjs tidyComparisons)
  const { content: dated, fixed: echoed } = tidyComparisons(timed)
  // every icon word names an icon the page draws (content.mjs withIcons)
  const { content: drawn } = withIcons(dated)
  // nor the word an agent wrote where words were to come (plan-mend.mjs mendWords)
  const worded = mendWords(drawn, topic)
  // a fact that says two things at once is mended, never the plan refused for it (plan-mend.mjs)
  const mended = withScene(withoutPosterWords(mendFoot(mendFacts(worded), topic), topic), topic)
  // (the page's language is what its marks are said in; a title alone may be a name: "Los Angeles traffic", "Le café en chiffres",
  // and its sources may be in another one, so the words beside its numbers tell, never the fact sheet)
  const lang = mended.lang ?? langOf([String(topic ?? '').slice(0, 400), mended.title, mended.subtitle, mended.keyMessage, ...mended.sections.map(({ heading }) => heading), ...mended.sections.flatMap((section) => (listOf(section) ?? []).flatMap((item) => [item?.label, item?.note]))].filter(Boolean).join(' '))
  const content = { ...mended, ...(lang && { lang }) }
  if (dropped.length) fixed.push(`left out ${dropped.length} comparison ${dropped.length === 1 ? 'claim' : 'claims'} no source backs (${dropped.slice(0, 4).join('; ')})`)
  if (unsaid.length) fixed.push(`left out ${unsaid.length} ${unsaid.length === 1 ? 'sentence' : 'sentences'} about a product no source backs (${unsaid.slice(0, 4).join('; ')})`)
  if (echoed) fixed.push(`printed ${echoed} comparison ${echoed === 1 ? 'cell' : 'cells'} that only repeated a row or column name as a dash`)
  if (renumbered) fixed.push(`numbered ${renumbered} timeline ${renumbered === 1 ? 'event' : 'events'} whose date only repeated its label`)
  const problems = contentProblems(content, { checkContent, maxSections })
  // what code fixes is the frame (a title, a hero, ids): a plan that draws nothing from the fact sheet (G1's looping
  // plan was all title and hero sections) is the agent's to redo, never passed as a page of a headline and a picture
  if (!content.sections.some((s) => DATA_KINDS.includes(s?.kind))) problems.unshift(`The plan has no section that shows the facts: add at least one of ${DATA_KINDS.join(', ')}.`)
  // advice reads the plan as the agent sent it: what code left out (an unsourced claim) is not asked for again
  const advice = planAdvice(raw, { topic, facts, small })
  // the page of sections is what a person sees first, the agent's own poster one more look (first-look.mjs)
  return { content: problems.length ? content : posterLast(content), problems, fixed, advice, unknown }
}

// A fact sheet cut off at its cap is asked for again with at most this many facts, and told why.
export const FACTS_AFTER_CUT_OFF = 15
export const factsCutOff = (n) => `Your answer was cut off before the JSON closed: it was too long. Send the fact sheet again with at most ${n} facts, the ones that matter most to what the person asked for, each quote only the few words that say it.`

// What the repair call is told when the plan was cut off before its JSON closed (the problems list, for retryTurns).
export const CUT_OFF_PROBLEM = 'Your answer was cut off before the JSON closed: it was too long. Omit SVG on this retry. Send the whole plan again, shorter: at most 6 sections, short notes, no repeated sections.'
export const INCOMPLETE_MESSAGE = PLAN_REFUSALS.plan_incomplete

// What a plan with little room for its answer is told (budget.mjs plan: small), after the facts.
export const SMALL_PLAN = 'Keep this plan short: at most 5 sections, short notes, and no artwork (leave out pieces and labels).'
/** The plan's request, asked for short. */
export const smallPlan = (request) => withWords(request, SMALL_PLAN)

// A drawing is most of a plan's length, and it is not what a person sees first (first-look.mjs): it is asked for where somebody
// asks for one in words.
export const PAGE_PLAN = 'Make this a page of sections and no poster: leave pieces, labels, paper and svg out of every section. Show the facts in two to four sections of different kinds, each number once, with a chart where numbers compare. Never mention a poster or a drawing.'
const withWords = (request, text) => ({ ...request, prompts: request.prompts.map((turn, i) => (i ? turn : { ...turn, content: [...turn.content, { type: 'text', text }] })) })
/** The plan's request without a drawing. */
export const pagePlan = (request) => withWords(request, PAGE_PLAN)

// The repair of a plan whose own answer does not fit beside it: the answer goes back without its drawing.
const hasDrawing = (args) => (args?.sections || []).some((s) => s?.data?.pieces)
const withoutDrawing = (args) => ({ ...args, sections: (args?.sections || []).map((s) => (s?.data?.pieces ? { ...s, data: { ...s.data, pieces: undefined, labels: undefined } } : s)) })
const DRAWING_LEFT_OUT = 'Your drawing is left out here to save room: send the plan without artwork.'

/**
 * What the page does not do that was asked for, in words for the person: only what a repair left out would have fixed, and
 * only what they plainly asked for (compare.mjs plainAsks). What the agent is only hinted at (planAdvice) is never told to
 * the person as something they said.
 */
function shortOf(content, topic) {
  const said = []
  const sections = content?.sections || []
  const asks = plainAsks(topic)
  if (asks.comparison && !sections.some((s) => s?.kind === 'comparison')) said.push('You asked for a comparison, and this page does not show one as a table.')
  for (const count of asks.counts) {
    // split over several lists, nobody can say how many of them it shows
    const lists = countedLists(sections, count)
    const shown = lists[0]?.length || 0
    if (lists.length < 2 && shown < count.n) said.push(shown ? `You asked for ${count.n} ${count.noun}, and this page shows ${shown}.` : `You asked for ${count.n} ${count.noun}, and this page does not list them.`)
  }
  return said
}

// One plan call: the plan's arguments, and whether the answer was cut off. A cut-off answer is never a refusal or a
// price: it goes back for the repair (G1 run 2: three cut-off plans ended in a cost and top-up message).
async function askPlan(deps, principal, request) {
  const response = await deps.ask(principal, request, 'plan')
  if (cutOff(response, request.maxTokens) && !toolArgs(response, 'sections')) return { args: null, cut: true }
  const stopped = abortOf(response)
  if (stopped) fail(stopped.status, stopped.code, stopped.message)
  return { args: toolArgs(response, 'sections'), cut: false }
}

/**
 * The content: one request, fixed where code can, and at most one repair call with what the checks still found (or,
 * for a plan cut off before its JSON closed, that it was too long). A plan still cut off after the repair says so:
 * plan_incomplete, "The plan came back incomplete", never a price.
 */
async function planContent(deps, principal, { brief, facts: sheet, config, budget }) {
  // inside a budget, the plan reads as many of the facts, in order, as what is left covers (budget.mjs plan)
  const drawing = asksDrawing(brief)
  const build = (some, { small = false } = {}) => (small ? smallPlan : drawing ? (r) => r : pagePlan)(planRequest({ brief, facts: some, config }))
  const planned = budget ? await budget.plan(build, sheet) || overBudget(budget) : { request: build(sheet), facts: sheet }
  const { request, facts, small = false } = planned
  const options = { topic: brief, checkContent: deps.checkContent, maxSections: config.maxSections, small: small || !drawing }
  let { args, cut } = await askPlan(deps, principal, request)
  let settled = settlePlan(args, facts, options)
  const problems = cut ? [CUT_OFF_PROBLEM] : [...settled.problems, ...settled.advice]
  const turns = (answer, wrong) => retryTurns({ ...request, maxTokens: config.planMaxTokens }, answer, wrong, PLAN_TOOL.name)
  const wanted = problems.length ? turns(args, problems) : null
  let repairing = wanted
  let undrawn = false
  if (wanted && budget) {
    const least = { least: budget.planTokens }
    repairing = await budget.fit(wanted, 'plan', least)
    // a drawing is most of a plan's length: without it the repair of a plan that cannot be used may still fit
    if (!repairing && settled.problems.length && hasDrawing(args)) {
      repairing = await budget.fit(turns(withoutDrawing(args), [DRAWING_LEFT_OUT, ...problems]), 'plan', least)
      undrawn = Boolean(repairing)
    }
    // a repair that no longer fits is not asked for: a usable plan stands as it is, and the person is told what it lacks;
    // any other ends the run
    if (!repairing) {
      if (cut || settled.problems.length) overBudget(budget)
      for (const words of shortOf(settled.content, brief)) budget.say(words)
      budget.say(BUDGET_WORDS.repair)
    }
  }
  if (repairing) {
    const first = settled
    const repair = await askPlan(deps, principal, repairing)
    const again = settlePlan(repair.args || args, facts, options)
    // advice is asked for once and never costs a usable plan: a repair that came back cut off or unusable keeps the first
    if (!cut && !first.problems.length && (repair.cut || again.problems.length)) settled = first
    else {
      cut = repair.cut
      args = repair.args || args
      settled = again
    }
  }
  // what the checks found quotes names the agent wrote, and so do the ids with no fact: for the log, never for the person
  const why = ({ problems, unknown = [] }) => [...problems.slice(0, 12), ...(unknown.length ? [`No such fact: ${unknown.slice(0, 12).join(', ')}.`] : [])].join(' ').slice(0, 1200)
  // nothing it planned can be drawn: the numbers are there all the same, and a page of them is better than none
  if (settled.problems.length) {
    // (an agent that gave no plan at all may have had its reasons: then there is no page, as before)
    const plain = args && plainPlan(args, facts), stands = plain && settlePlan(plain, facts, options)
    if (stands && !stands.problems.length) {
      console.warn('[infographics] plan drawn from its facts alone:', why(settled))
      settled = stands
    }
  }
  // (the person reads none of it, and their request goes back)
  if (settled.problems.length) console.warn('[infographics] plan refused:', why(settled))
  if (settled.problems.length && cut) fail(422, 'plan_incomplete', INCOMPLETE_MESSAGE)
  if (settled.problems.length) fail(422, 'plan_unusable', PLAN_REFUSALS.plan_unusable)
  if (!hasDrawing(settled.content)) {
    if (small) budget.say(BUDGET_WORDS.small)
    else if (undrawn) budget.say(BUDGET_WORDS.drawing)
  }
  return settled.content
}

// a look that is the agent's own drawing: the words of its hero stand on it
const isPoster = (content, compiled) => {
  const hero = content.sections.find((s) => s.kind === 'hero' && s.data?.pieces)
  return Boolean(hero) && (compiled?.operations || []).some((op) => op.style?.part?.slot === 'key' && op.style.part.section === hero.id)
}

/**
 * The check loop for one compiled variant: the bounding boxes, then one look at the rendered page (when the server
 * can render and the vision surface is on), at most config.critiqueRounds rounds of fixes compiled again.
 * → { compiled, fixes, problems }
 */
export async function checkVariant(deps, principal, content, compiled, options, config, budget = null) {
  let fixes = []
  let current = compiled
  let looked = false
  const sectionIds = content.sections.map((s) => s.id)
  for (let round = 0; round < config.critiqueRounds; round += 1) {
    const boxes = boxCheck(current, { sections: content.sections, minTextSize: config.minTextSize })
    let more = boxes.fixes
    // (none of the fixes a look can ask for changes a poster, so nobody waits for one)
    if (!more.length && !looked && deps.render && !isPoster(content, current)) {
      looked = true
      const png = await deps.render(current.operations, current.record).catch(() => null)
      const look = png && critiqueRequest({ png, sectionIds, maxTokens: config.critiqueMaxTokens })
      const request = look && budget ? await budget.fit(look, 'critique', { least: LEAST_OUTPUT.critique, imageTokens: imageTokensOf(pngSize(png)) }) : look
      if (look && !request) budget.say(BUDGET_WORDS.look)
      if (request) {
        try {
          more = readFixes(toolArgs(await ask(deps, principal, request, 'critique'), 'fixes'), sectionIds)
        } catch (error) {
          // the look is a help, never a gate: a refusal or a broken answer keeps the page as the box check left it
          if (!(error instanceof InfographicError)) throw error
          more = []
        }
      }
    }
    const merged = mergeFixes(fixes, more)
    if (!more.length || merged.length === fixes.length && more.every((f) => fixes.some((o) => o.sectionId === f.sectionId && o.action === f.action && o.amount === f.amount))) break
    fixes = merged
    current = deps.compile(content, { ...options, fixes })
  }
  const left = boxCheck(current, { sections: content.sections, minTextSize: config.minTextSize })
  return { compiled: current, fixes, problems: left.problems }
}

const frameOf = (id) => FRAME_PRESETS[id] ? id : DEFAULT_FRAME

/**
 * Plans an infographic. context: { principal, deps, config, money? (budget.mjs moneyOf) }. input: { brief?, text?, urls?, notes?, slate?, frame?,
 * origin?, content? (skip facts and plan: lay out this content) }.
 * → { planId, factSheet: { facts, checks, dropped, gaps, sources }, content, unsourced, variants: [{ variantId,
 *     styleId, layout, why?, previewOps, fixes, problems }], warnings, prompts }
 */
// The lists that hold a count the person asked for ("the 5 stages"): fit trims them last. → Map(sectionId → n)
function keptCounts(content, brief) {
  const keep = new Map()
  for (const count of requestedCounts(brief)) {
    const section = sectionForCount(content?.sections, count)
    if (section) keep.set(section.id, Math.max(keep.get(section.id) || 0, count.n))
  }
  return keep
}

export async function planInfographic(context, input) {
  const { principal, deps } = context
  const config = context.config || CONFIG_DEFAULTS
  const budget = runBudget(context.money)
  const frame = frameOf(input.frame)
  let sources = []
  let warnings = []
  let sheet = { facts: [], checks: {}, dropped: [], gaps: [] }
  let content = input.content
  if (!content) {
    atStep('read')
    ;({ sources, warnings } = await gatherSources(input, deps))
    if (!sources.length) fail(400, 'nothing_to_read', 'Say what the infographic is about, or give a page, a document or notes to make it from.')
    atStep('facts')
    sheet = await factSheet(deps, principal, { brief: input.brief, sources, config, budget })
    if (sheet.says) warnings = [...warnings, sheet.says]
    atStep('plan')
    content = trueCounts(await planContent(deps, principal, { brief: input.brief, facts: sheet.facts, config, budget }))
  } else {
    const problems = contentProblems(content, { checkContent: deps.checkContent, maxSections: config.maxSections })
    if (problems.length) fail(422, 'invalid_content', 'That content cannot be laid out.', { problems: problems.slice(0, 12) })
    sheet = { ...sheet, facts: content.facts }
  }
  atStep('draw')
  const seed = Number.isInteger(input.seed) ? input.seed : 1
  const base = { frame, origin: input.origin || { x: 0, y: 0 }, seed, ...(input.existingIds && { existingIds: input.existingIds }) }
  // every look must land as one engine plan (at most 50 operations): what is too big loses its least important parts
  // here, never refused after the run was paid for (fit.mjs; G1 run 3's remote-work page compiled to 88)
  let compiled = deps.compileVariants(content, base)
  // what fit left out is never silent: the plan carries it in plain words ("Left out: ... Ask for a second page ...")
  // for the picker and the conversation's reply
  let leftOut = ''
  if (compiled.some((v) => (v.operations || []).length > PLAN_OPERATIONS)) {
    const fitted = fitOperations(content, deps.compileVariants, base, { checkContent: deps.checkContent, maxSections: config.maxSections, keep: keptCounts(content, input.brief) })
    // (a number that went with a section left out is not on the page: nobody is told of it, or asked about it)
    content = { ...fitted.content, facts: factsOnPage(fitted.content, fitted.content.facts) }
    if (!input.content) content = trueCounts(content)
    compiled = deps.compileVariants(content, base)
    if (isPoster(content, compiled[0]) && fitted.leftOut.length) {
      leftOut = `The other layouts have less room for ${fitted.leftOut.join(', ')}. Check the illustrated version for details.`
      warnings = [...warnings, leftOut]
    } else {
      leftOut = leftOutWords(fitted.leftOut)
      if (fitted.fixed.length) warnings = [...warnings, ...fitted.fixed]
    }
  }
  const variants = []
  for (const [i, v] of compiled.entries()) {
    const options = { ...base, styleId: v.styleId, layout: v.layout }
    const checked = await checkVariant(deps, principal, content, v, options, config, budget)
    variants.push({
      variantId: v.variantId || `v${i + 1}`, styleId: v.styleId, layout: v.layout,
      ...(content.variants?.[i]?.why && { why: content.variants[i].why }),
      previewOps: checked.compiled.operations, fixes: checked.fixes, problems: checked.problems.map((p) => p.message),
    })
  }
  // what little money left out is said where fit's own cuts are, so the person hears it in the reply
  // somebody who asked for a drawing and sees a page first is told where it is
  const drawing = !input.content && asksDrawing(input.brief) && !isPoster(content, compiled[0]) && compiled.some((one) => isPoster(content, one))
  leftOut = [leftOut, ...(budget ? budget.notes() : []), ...(drawing ? [amongLooks(content.lang)] : [])].filter(Boolean).join(' ')
  const prompts = (input.content ? [] : PLAN_PROMPTS).map((id) => promptRef(id))
  const plan = {
    content, frame, seed, brief: String(input.brief || '').slice(0, 4000),
    factSheet: { facts: sheet.facts, checks: sheet.checks, dropped: sheet.dropped, gaps: sheet.gaps, sources: sourceList(sources) },
    variants: variants.map(({ variantId, styleId, layout, fixes }) => ({ variantId, styleId, layout, fixes })),
    prompts,
    ...(leftOut && { leftOut }), ...(sheet.says && { says: sheet.says }),
    ...(input.ofClassSlate && { ofClassSlate: input.ofClassSlate }),
  }
  const planId = deps.plans ? await deps.plans.put(principal.userId, plan, input.planKey || null) : null
  return { planId, factSheet: plan.factSheet, content, unsourced: needsApproval(content.facts), variants, warnings, prompts, ...(leftOut && { leftOut }), ...(sheet.says && { says: sheet.says }) }
}

/**
 * A change to an infographic in the person's words: the agent answers with a patch (edit_infographic), applied to
 * the content as data. check(patch) → [problem]: what stops the page being laid out with it; it goes back for one
 * repair, as a plan does, and a change still wrong after that is refused (edit_unfit). → { patch, summary }
 */
export async function patchFromWords(context, { content, instructions, check = () => [] }) {
  const { principal, deps } = context
  const read = (args) => { const { summary, ...patch } = args; return { patch, summary: String(summary || '').slice(0, 200) } }
  const request = editRequest({ content, instructions })
  const args = toolArgs(await ask(deps, principal, request, 'plan'), 'summary')
  if (!args) fail(422, 'edit_unusable', PLAN_REFUSALS.edit_unusable)
  const first = read(args)
  let problems = check(first.patch)
  if (!problems.length) return first
  const repaired = toolArgs(await ask(deps, principal, retryTurns(request, args, problems, EDIT_TOOL.name), 'plan'), 'summary')
  if (repaired) {
    const again = read(repaired)
    problems = check(again.patch)
    if (!problems.length) return again
  }
  // as for a plan: what the checks found is for the log
  console.warn('[infographics] change refused:', problems.slice(0, 12).join(' ').slice(0, 1200))
  return fail(422, 'edit_unfit', PLAN_REFUSALS.edit_unfit)
}

export { applyPatch }

/**
 * The optional image hero (P2-6) for an infographic on a slate. context: { principal, deps, config, now }.
 * input: { slate, record, credit?, seen? (the content as readers of the slate have it: what the picture is asked for with) }. → { operations, record (with hero) } or a refusal { refused: 'cap' | 'off' |
 * 'allowance', message, status }.
 */
/** The server-side hero count's key: the slate and its infographic's frame note. */
export const heroUseKey = (slate, record) => `${slate?.shareId || slate?._id || 'slate'}:${record?.frame?.noteId || 'page'}`

export async function makeHero(context, input) {
  const { principal, deps } = context
  const config = context.config || CONFIG_DEFAULTS
  const { slate, record } = input
  if (!record) return { refused: 'none', status: 404, message: 'This slate has no infographic to add a picture to.' }
  const allowed = heroAllowed(record, config)
  if (allowed.refused) return { ...allowed, status: allowed.refused === 'cap' ? 409 : 403 }
  // where it goes comes first: a page with no room for it has none made, and nothing is counted or charged
  const place = placeForPicture(slate, record)
  if (!place) return { refused: 'full', status: 409, message: HERO_WORDS.full }
  const { box } = place
  // The count lives on the server (deps.heroUses), taken before the picture is made: the record's own count is
  // only what a person sees, and two calls at once never both pass the cap.
  let regenerations = allowed.regenerations
  const useKey = deps.heroUses ? heroUseKey(slate, record) : null
  if (useKey) {
    const used = await deps.heroUses.take(useKey, config.heroRegenerations + 1)
    if (used === null) return { refused: 'cap', status: 409, message: HERO_WORDS.cap(config.heroRegenerations) }
    regenerations = used - 1
  }
  const giveBack = async () => {
    if (useKey) await deps.heroUses.give(useKey).catch(() => {})
  }
  const theme = deps.themeById?.(record.styleId) || null
  let made
  try {
    made = await deps.makePicture(principal, { prompt: heroPrompt(input.seen ?? record.content, theme, box), width: Math.round(box.w), height: Math.round(box.h), shareId: slate?.shareId })
  } catch (error) {
    await giveBack()
    throw error
  }
  if (made?.refused) {
    await giveBack()
    return { refused: made.refused, status: made.status || (made.refused === 'allowance' ? 402 : 403), message: made.message, ...(made.details && { details: made.details }) }
  }
  const now = context.now ? context.now() : Date.now()
  const ids = { image: deps.newId(), label: deps.newId(), credit: deps.newId() }
  const old = heroNotesOn(place.slate, place.record), over = heroOver(place.slate, place.record, box, old)
  const standing = place.slate.nodes.map((node) => node?.options).filter((o) => over.includes(o?.id)).map(boxOf)
  const { operations, hero } = heroOperations({ record: place.record, photo: made, model: made.model, now, ids, old, credit: input.credit !== false, theme, box, over, standing })
  // (where the page is now, the picture's place with it: it may have been moved since the record was written)
  const page = box.page || pageNow(place.slate, place.record)
  const next = { ...place.record, hero: { ...hero, regenerations }, ...(page && { frame: { ...place.record.frame, box: { x: page.x, y: page.y, w: page.w, h: page.h } } }) }
  // stored as v2 provenance (recordFromView): inert, nothing draws from it
  return { operations: [...place.first, ...operations, { kind: 'update_slate', changes: { infographic: recordFromView(next) } }], record: next, stored: made.key || null, bill: made.bill ?? null, ...(made.cost && { cost: made.cost }), giveBack }
}

export { CRITIQUE_TOOL, EDIT_TOOL, PLAN_TOOL, FACTS_TOOL }
