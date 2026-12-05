/* eslint-disable no-underscore-dangle */
// Building a public course by talking with the agent (public courses u05, slatebox.com/courses). Anyone, a guest too,
// asks for a course on a topic; the agent asks at most three skippable questions, researches the topic on the web,
// keeps only the sources it could confirm, drafts a course script from those alone, and offers it section by section.
// The author keeps, discards or revises each section. Nothing here publishes (courses.publish, u06, reads finalScript).
//
// A course IS a slate (course-slate design): the script the agent drafts is only ever played as compileCourse()
// slates, the same one compiler every library course goes through, under the CourseBar in the presenter's learn mode.
// Every poll, confidence check, prediction, check, reflection and section check becomes a native smart component board
// on the slate (course-compile.mjs STATION_KINDS); there is no other renderer and no component step of its own.
// preview() hands the browser (and any MCP, API or CLI caller) the compiled slates and tour, never the keys;
// finalScript() hands publish the whole compiled course, keys included, for the key store.
//
// The pipeline, one draft in courseDrafts per build:
//   1. intake     course-policy.mjs first (no cost), then one cheap 'learn.public.scope' call: off-task and blocked
//                 topics get one plain sentence back; sensitive ones (medical, legal, financial) are marked, and their
//                 course opens with the disclaimer chapter (put in by code, never left to the model)
//   2. interview  at most 3 chips, all skippable ("Just build it"): audience (new / some background / deep), length
//                 (the lengths the build's tier allows: guests 10 or 15) and an optional angle, policy-checked too
//   3. research   one web-search call ('learn.public.research': Anthropic web_search_20250305 or OpenAI Responses
//                 web_search, through agent-reach/plain-chat.mjs; max_uses 6, 8 or 10 by length) answering candidate
//                 sources, each checked by source-verify.mjs verifySources; anything not confirmed is dropped. A
//                 provider with no web search still tries (the model may cite real sources it knows, and the checker
//                 drops the rest); when too few are confirmed it says plainly that this server's agent can't search the
//                 web (no_web_search, BUILD_WORDS.noWebSearch) instead of blaming the topic (few_sources)
//   4. draft      one forced tool call, draft_course_script, that names sources only by the ids of confirmed ones;
//                 code builds the course-script v1 from them (eras with ERA_PALETTES or a generated palette that
//                 passes contrast, exhibits, artifact and video steps, polls, predictions, checks, an eraCheck per
//                 section, a finale, cites), then cleanScript and splitScript, then compileCourse() into slates
//                 Or, with draftMode 'sections', planned then drafted section by section: one outline_course call
//                 (each section's ideas with their facts and sources, its interactions, what its check tests, inside the
//                 length's counts), every section at once in its own draft_course_section call with the full pages of
//                 its sources, a check of each section (sectionLint, one check_course_section call) and one rewrite of
//                 each section marked down, assembled into the same draft; the self-review then rewrites only the
//                 sections the review names
//   5. sections   each section is a suggestion: keep, discard, or revise it in the author's words (one
//                 'learn.public.revise' call each). Nothing is ever lost: a discarded revision goes back to the
//                 version before it, a discarded section comes back when kept, so every choice can be undone
//   6. rubric     one 'learn.public.review' call scores the draft (course-quality.mjs RUBRIC_KEYS); its findings
//                 are shown on their sections as things to revise
//
// Every agent call is charged to the build's own spending limit (publicCourseCaps.runCall, ledger
// 'course-public-build', never the free agent allowance). When it runs out, generating stops, but keep, discard,
// status and publish still work. Policy runs on intake, on every revise message, on all text the agent writes, and on
// the learner-visible text at publish (finalScript). Text a person typed reaches a model only as data
// (the prompts' wrapped variables). Models come from AI control's binding for the learn surface, never from here.
//
// No Meteor: the stores and services are injected (server/learn/public-builder-meteor.js; the tests use stand-ins).
//   drafts       the courseDrafts collection (MongoDB driver shape)
//   caller(p)    → { userId, guest }
//   caps         publicCourseCaps: startBuild({ userId, buildId, address }), runCall({ userId, build }, opts, fn),
//                takeRevision({ userId, build }), buildStatus({ build })
//   request(options, principal)     one forced tool call on the learn surface's model (req)
//   search({ system, user, maxUses }, principal) → { text, webSearch }   one call with the provider's web search;
//                webSearch false: the model answered without one (searchPlanOf)
//   verifier     { verifySources(candidates) } (source-verify.mjs)
//   readSource   (url, principal) → { ok, text, address }   a page the author named, read as outside data (optional)
//   slatePreview { publish, removeSlates } (course-publish.mjs): the preview made into private slates (optional, u11)
//   appOrigin    () → the app's address, for the preview's links (optional, u11)
//   grade        { read, quiz }: the engine's readPlacements and gradeQuiz, for tryAnswer (the preview's answers, u07)
import { problem } from '../actions/errors.mjs'
import { promptText, codePromptText } from '../ai-control/prompts/index.mjs'
import { readToolInput } from './builder.mjs'
import {
  ANGLE_MAX_CHARS, BADGE_NAME_MAX, DECLINE_COPY, DISCLAIMER_TEXT, SENSITIVE_KINDS, TOPIC_MAX_CHARS, checkBadge, checkText, claimedAuthority,
  classifyTopic, normalizeText,
} from '../../imports/api/common/learn/course-policy.mjs'
import {
  ARTIFACT_TYPES, ERA_PALETTES, QUESTION_TYPES, SCRIPT_LIMITS, SCRIPT_VERSION, BODY_CONTRAST, DISPLAY_CONTRAST,
  artifactUrls, cleanScript, contrastRatio, holdsTruth, splitScript, urlKey, validateScript, wordCount,
} from '../../imports/api/common/learn/course-script.mjs'
import { ENGAGEMENT_KINDS, FIT, QUALITY_LIMITS, RUBRIC_KEYS, RUN_MAX, STEP_SECONDS, TEACHES, courseQuality, courseText, estimateMinutes, fitPromptText, interactionKindOf, lengthBudget, questionKindOf } from '../../imports/api/common/learn/course-quality.mjs'
import { compileCourse, forClient } from '../../imports/api/common/learn/course-compile.mjs'
import { JOURNEY_LIMITS, JOURNEY_PRESETS, journeyPromptText } from '../../imports/api/common/learn/course-journey.mjs'
import { SCENES } from '../../imports/api/common/infographics/kit/scenes.mjs'
import { componentsOf, gradeComponent, readComponentAnswer, releaseFor } from './component-answers.mjs'

export const PUBLIC_FEATURE = 'course-public-build'
export const AUDIENCES = Object.freeze(['new', 'some', 'deep'])
export const AUDIENCE_WORDS = Object.freeze({ new: 'New to it', some: 'Some background', deep: 'Deep dive' })
export const SEARCH_USES = Object.freeze({ 10: 6, 15: 8, 30: 10 })
/**
 * The research answer's token budget: a 30-candidate list with quotes runs past 6000 tokens on a talkative model, and a
 * reasoning model's thinking counts too. With the four-organization, fact-stating research prompt (2026-12-04) Muse
 * Ember at its default effort thought 9,400 to 9,900 tokens and stopped at 12,000 with the list half written (TEST,
 * v2.10.6: every build failed few_sources); at medium effort it answers in about 7,000. 24,000 leaves room at any
 * effort; at Ember's price the extra room is about a cent and a half, and only when it is used.
 */
export const RESEARCH_MAX_TOKENS = 24000
/**
 * The draft's token budget (the draft and the self-review's rewrite): a reasoning model (Muse Ember) thinks through a
 * whole course before it writes it: at its default effort one draft spent 18,000 to over 32,000 tokens (cut off, no
 * course), past the 16,000 every other builder call keeps. At reasoning effort medium (AI control's binding for the
 * learn surface) a draft takes about 6,000 to 9,000. Meta's Model API takes 48,000; at Ember's price that is at most
 * about seven cents a draft, inside the build's spending limit.
 */
export const DRAFT_MAX_TOKENS = 48000
/** The cap of one outline or one section call (section-parallel drafting): a part of the course, thought through. */
export const SECTION_MAX_TOKENS = 24000

/**
 * How the research call searches, from agent-reach/sov-core.mjs searchModeOf: 'openai-responses', 'meta-responses',
 * 'anthropic-tool' and 'openrouter-online' are plainChat search modes; 'native' (Perplexity) searches on every answer, so plainChat sends
 * none; null is a provider with no web search. → { search, webSearch }
 */
export function searchPlanOf(mode) {
  return { search: mode && mode !== 'native' ? mode : null, webSearch: Boolean(mode) }
}

/**
 * The research call's usage as the meter reads it (metering/prices.mjs aiCostMicros): its tokens (Anthropic's and
 * OpenAI's usage, either spelling) and the web searches it ran (plainChat's searches), each priced per search, so a
 * build's ledger counts them. A reply that searched but gave no token counts is still charged for its searches.
 * → { inputTokens, outputTokens, totalTokens, webSearches? } or null
 */
export function researchUsageOf(answer) {
  const usage = answer?.usage
  const inputTokens = usage?.input_tokens ?? usage?.prompt_tokens ?? 0
  const outputTokens = usage?.output_tokens ?? usage?.completion_tokens ?? 0
  const tokens = inputTokens || outputTokens ? { inputTokens, outputTokens, totalTokens: usage.total_tokens ?? inputTokens + outputTokens } : null
  const webSearches = Number.isInteger(answer?.searches) && answer.searches > 0 ? answer.searches : 0
  if (!webSearches) return tokens
  return { ...(tokens || { inputTokens: 0, outputTokens: 0, totalTokens: 0 }), webSearches }
}
export const PUBLIC_BUILD_LIMITS = Object.freeze({
  draftDays: 30, workingMinutes: 10, revise: 600, sections: [2, 4], minArtifacts: 3, candidates: 30, eraQuestions: [3, 6], history: 10, versions: 12,
  // courses.build.slates: preview slate sets one draft may make (each one writes real slates, then removes the last)
  previews: 30,
  // the self-review: at most this many rewrites of the whole draft after the quality review, each one draft and one
  // review call, and only while the build keeps improveReserve of its spending limit for the author (and at least
  // improveMinMicros), so the author can still revise
  improveRounds: 2, improveReserve: 0.3, improveMinMicros: 150_000,
  // what the draft, a revision and the review read of each source's page (excerpt), all sources together and one each
  pageChars: 36_000, pageCharsEach: 3_600,
  // section-parallel drafting: what one section's call reads of the pages of its own sources, and the most an exhibit's
  // two texts hold before code calls it two ideas (sectionLint)
  sectionPageChars: 8_000, exhibitChars: 700,
})
export const SCENE_IDS = Object.freeze(Object.keys(SCENES))
export const PALETTE_NAMES = Object.freeze(['deep', 'transformer', 'agents'])
/**
 * Round 2's interactions the draft writes (course-script.mjs ROUND2_KINDS): a timeline, an estimate, a spectrum, a
 * ranking, a tree and a pipeline, each a native smart component; code makes every id, and a section check may hold
 * their graded questions (GROUP_QUESTION_TYPES). With all of them the quality gate's interaction items are errors.
 */
export const ROUND2_DRAFTED = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
const STEP_KINDS_DRAFTED = Object.freeze(['chapter', 'exhibit', 'artifact', 'video', 'poll', 'confidence', 'predict', 'check', 'reflect', ...ROUND2_DRAFTED])
/** A section check's graded round 2 questions, by type (course-script.mjs GROUP_TYPES): place is a timeline, slot a pipeline. */
export const GROUP_QUESTION_TYPES = Object.freeze({ place: 'timeline', estimate: 'estimate', rank: 'rank', tree: 'tree', slot: 'pipeline' })
const SECTION_QUESTION_TYPES = Object.freeze([...QUESTION_TYPES, ...Object.keys(GROUP_QUESTION_TYPES)])
/** The concept each round 2 kind teaches when the agent names none (course-quality.mjs FIT). */
const FIT_KINDS = Object.freeze(Object.fromEntries(Object.entries(FIT).map(([concept, fit]) => [concept, fit.kinds])))
const KIND_TEACHES = Object.freeze({ timeline: 'when', estimate: 'how-much', spectrum: 'stance', rank: 'priority', tree: 'is-a', pipeline: 'flow' })
/**
 * The native smart components an author (or their agent) can add, swap or remove in a section (u11), by the script kind
 * the course compiler draws as a board: poll → quick poll, confidence → confidence scale, predict → prediction,
 * check → quiz, reflect → reflection. The finale's rating board and a section's closing check are the compiler's own.
 */
export const COMPONENT_KINDS = Object.freeze(['poll', 'confidence', 'predict', 'check', 'reflect'])
/**
 * The interaction kinds this builder's draft can make (course-quality.mjs names): its answer steps' and its section
 * checks' question types. The quality gate's interaction items stay warnings until these hold round 2's wave A kinds
 * (interactionSeverity), so they turn into errors on their own the day the draft tool learns them.
 */
export const BUILDER_KINDS = Object.freeze([...new Set([...STEP_KINDS_DRAFTED.map((kind) => interactionKindOf({ kind })), ...SECTION_QUESTION_TYPES.map(questionKindOf)].filter(Boolean))])
export const COMPONENT_ACTIONS = Object.freeze(['add', 'swap', 'remove'])
/** The concept an author's component teaches when they name none (course-quality.mjs FIT: each kind's own). */
const COMPONENT_TEACHES = Object.freeze({ poll: 'stance', confidence: 'stance', predict: 'decide', check: 'recall', reflect: 'reflect' })
/** Where a build is while the agent works (courses.build.status progress), in plain words. */
export const PROGRESS_WORDS = Object.freeze({
  scope: 'Checking the topic',
  research: 'Researching the topic and confirming each source',
  draft: 'Writing the course from the confirmed sources',
  review: 'Reviewing the draft for quality',
  improve: 'Improving the draft where the review found it weak',
})
const STAGES = Object.freeze(['interview', 'working', 'ready', 'declined', 'failed'])
const DAY = 24 * 60 * 60 * 1000
const ID = /^[A-Za-z0-9_-]{1,64}$/
const HEX = /^#[0-9a-fA-F]{6}$/
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const words = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : '').slice(0, max)
/**
 * Teaching text cut to its field's limit at the last sentence it finishes (a learner never reads a sentence that stops
 * mid-word, "University of California, Davis g"); a text with no sentence end inside the limit is cut at a word. Pure.
 */
export function sentences(value, max) {
  const all = words(value, Number.MAX_SAFE_INTEGER)
  if (all.length <= max) return all
  const head = all.slice(0, max)
  const ends = [...head.matchAll(/[.!?](?=\s|$)/g)]
  const last = ends.length ? ends[ends.length - 1].index + 1 : -1
  if (last >= max * 0.4) return head.slice(0, last)
  return head.replace(/\s+\S*$/, '')
}
const list = (value) => (Array.isArray(value) ? value : [])

export const BUILD_WORDS = Object.freeze({
  notFound: 'That course build is not here any more. Start a new one.',
  busy: 'The agent is already working on this course. Wait a moment, then look again.',
  fewSources: 'I could not confirm enough sources for this topic. Try another angle, or a broader topic.',
  noWebSearch: 'This server\'s agent can\'t search the web, so it can\'t research a course; an admin can connect a model with web search in AI control.',
  noDraft: 'The agent could not draft this course just now. Try again.',
  needsAnswer: 'This build is not waiting for answers.',
  notReady: 'This course is not drafted yet.',
  noSection: 'That section is not in this course.',
  revise: 'Say how the section should change.',
  stopped: 'The agent stopped part way. Your answers are kept: try again.',
  unchecked: 'The agent could not check this topic just now. Try again in a moment.',
  uncheckedAngle: 'The agent could not check that angle just now. Try again, or leave the angle out.',
  authority: 'A public course is made by its author, so its title can\'t say official, accredited, certified by or Slatebox.',
})

// ---- the tools the agent answers with ------------------------------------------------------------------------------

const questionSchema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: [...QUESTION_TYPES] },
    prompt: { type: 'string' },
    choices: { type: 'array', items: { type: 'string' }, description: 'single or multi: 2 to 4 choices, each 60 characters or fewer.' },
    answer: { description: 'single: the right choice; multi: the right choices; truefalse: true or false.' },
    explain: { type: 'string' },
    citeIds: { type: 'array', items: { type: 'string' }, description: 'The ids of the sources (a1, a2...) the question rests on.' },
    teaches: { type: 'string', enum: [...TEACHES], description: 'The concept the question teaches (the fit table in your instructions).' },
  },
  required: ['type', 'prompt', 'answer'],
}
// round 2's fields, the same on a step and on a section question (code makes every id)
const round2Fields = {
  unit: { type: 'string', enum: ['year', 'number', 'percent'], description: 'timeline or place: year. estimate: number or percent.' },
  range: { type: 'array', items: { type: 'number' }, description: 'timeline, place or estimate: [low, high]; the true values sit inside, an estimate\'s answer never at an end.' },
  chips: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, at: { type: 'integer' } }, required: ['label', 'at'] }, description: 'timeline or place: 2 to 8 moments, each a short label and the year a source gives it; at least two different years.' },
  scale: { type: 'string', enum: ['linear', 'log'], description: 'estimate: log when the range spans several powers of ten.' },
  items: { type: 'array', items: { type: 'string' }, description: 'rank: 3 to 8 short items.' },
  root: { type: 'string', description: 'tree: the whole the parents are kinds of.' },
  parents: { type: 'array', items: { type: 'string' }, description: 'tree: 2 to 5 kinds, each a short label.' },
  cards: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, under: { type: 'string' } }, required: ['label', 'under'] }, description: 'tree: 3 to 8 examples, each under the parent label it is a kind of.' },
  flow: { type: 'array', items: { type: 'string' }, description: 'pipeline or slot: 3 or 4 stages in order (the board draws no more), first to last, each a short label.' },
  decoys: { type: 'array', items: { type: 'string' }, description: 'pipeline or slot: 0 to 2 pieces that fit no stage.' },
}
const sectionQuestionSchema = {
  type: 'object',
  properties: {
    ...questionSchema.properties,
    type: { type: 'string', enum: [...SECTION_QUESTION_TYPES], description: 'single, multi or truefalse: one answer in a column. place: put moments on a timeline (chips, range). estimate: a number (range, answer, unit). rank: put items in their true order (items, answer: every item first to last). tree: sort examples under kinds (root, parents, cards). slot: assemble a process (flow, decoys).' },
    answer: { description: 'single: the right choice; multi: the right choices; truefalse: true or false; estimate: the true number; rank: every item, first to last.' },
    ...round2Fields,
  },
  required: ['type', 'prompt'],
}
const stepSchema = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: [...STEP_KINDS_DRAFTED] },
    title: { type: 'string' },
    kicker: { type: 'string', description: 'chapter: a short label above the headline.' },
    headline: { type: 'string', description: 'chapter: its headline.' },
    body: { type: 'string', description: 'chapter: a few sentences.' },
    scene: { type: 'string', enum: [...SCENE_IDS], description: 'chapter or exhibit: the picture behind it.' },
    alt: { type: 'string', description: 'The picture described in a few words.' },
    when: { type: 'string', description: 'exhibit: its date, in digits: a year, a year and month, or a full date (1969, 1969-07 or 1969-07-20).' },
    artifactIds: { type: 'array', items: { type: 'string' }, description: 'exhibit: the ids of the confirmed sources it shows (1 to 3).' },
    quoteId: { type: 'string', description: 'exhibit: the id of a confirmed quote (q1...) from one of its sources.' },
    whatChanged: { type: 'string' },
    whyItMattered: { type: 'string' },
    before: { type: 'string' },
    after: { type: 'string' },
    artifactId: { type: 'string', description: 'artifact: the id of the confirmed source a learner reads.' },
    summary: { type: 'string' },
    videoId: { type: 'string', description: 'video: the id of a confirmed video (v1...).' },
    caption: { type: 'string' },
    prompt: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, description: 'poll: 2 to 6 options.' },
    labels: { type: 'array', items: { type: 'string' }, description: 'confidence or spectrum: its two ends.' },
    choices: { type: 'array', items: { type: 'string' }, description: 'predict: 2 to 4 choices, each 60 characters or fewer.' },
    answer: { description: 'predict: the choice that happened. estimate: the true number. rank: every item first to last, when a source gives the order (leave it out for an opinion ranking).' },
    reveal: { type: 'string', description: 'predict or estimate: what is true, said after the guess.' },
    ...round2Fields,
    question: questionSchema,
    citeIds: { type: 'array', items: { type: 'string' }, description: 'predict, check, timeline, estimate, tree, pipeline or a graded rank: the ids of the sources it rests on.' },
    teaches: { type: 'string', enum: [...TEACHES], description: 'any interactive step: the concept it teaches, picked first; its kind comes from the fit table in your instructions.' },
    journey: {
      type: 'object', description: 'Optional camera moves around this step (camera journeys in your instructions); leave it out and the defaults use the canvas.',
      properties: {
        before: { type: 'array', maxItems: JOURNEY_LIMITS.before, items: { type: 'string', enum: Object.keys(JOURNEY_PRESETS).filter((name) => name !== 'reveal-in-context') } },
        after: { type: 'array', maxItems: JOURNEY_LIMITS.after, items: { type: 'string', enum: Object.keys(JOURNEY_PRESETS) } },
      },
    },
    buildsOn: { type: 'array', maxItems: 3, items: { type: 'string' }, description: 'exhibit: the titles of earlier exhibits this moment builds on, drawn as threads between them.' },
  },
  required: ['kind'],
}
const paletteSchema = {
  type: 'object',
  description: 'Optional colors of its own (#rrggbb each); used only when they pass contrast, else the named palette.',
  properties: Object.fromEntries(['bg', 'bg2', 'ink', 'accent', 'accent2', 'muted'].map((key) => [key, { type: 'string' }])),
}
const sectionSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    span: { type: 'string', description: 'The years or the stage it covers, in a few words.' },
    palette: { type: 'string', enum: [...PALETTE_NAMES] },
    colors: paletteSchema,
    steps: { type: 'array', items: stepSchema },
    check: { type: 'object', properties: { questions: { type: 'array', items: sectionQuestionSchema } }, required: ['questions'], description: 'The knowledge check that ends the section: mix question types.' },
  },
  required: ['title', 'steps', 'check'],
}

export const DRAFT_TOOL = Object.freeze({
  name: 'draft_course_script',
  description: codePromptText('tool.draft_course_script'),
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      badgeName: { type: 'string' },
      overview: { type: 'object', properties: { steps: { type: 'array', items: stepSchema } }, required: ['steps'] },
      sections: { type: 'array', minItems: PUBLIC_BUILD_LIMITS.sections[0], maxItems: PUBLIC_BUILD_LIMITS.sections[1], items: sectionSchema },
      finale: { type: 'object', properties: { headline: { type: 'string' }, body: { type: 'string' } }, required: ['headline'] },
    },
    required: ['title', 'overview', 'sections', 'finale'],
  },
})
export const REVISE_TOOL = Object.freeze({
  name: 'revise_course_section',
  description: codePromptText('tool.revise_course_section'),
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      steps: { type: 'array', items: stepSchema },
      check: { type: 'object', properties: { questions: { type: 'array', items: sectionQuestionSchema } } },
      headline: { type: 'string', description: 'The finale only.' },
      body: { type: 'string', description: 'The finale only.' },
    },
  },
})
// Section-parallel drafting (draftMode 'sections'): the plan (outline_course), each section from it (draft_course_section,
// the draft's own section shape) and each section's check before the review (check_course_section)
const outlineSectionSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    span: { type: 'string', description: 'The years or the stage it covers, in a few words.' },
    palette: { type: 'string', enum: [...PALETTE_NAMES] },
    ideas: {
      type: 'array', description: 'One per exhibit the length gives this section, each one idea only.',
      items: { type: 'object', properties: { idea: { type: 'string' }, facts: { type: 'string', description: 'The concrete facts that teach it, as the pages state them.' }, sourceIds: { type: 'array', items: { type: 'string' } } }, required: ['idea', 'sourceIds'] },
    },
    asks: {
      type: 'array', description: 'One per interaction the length gives this section.',
      items: { type: 'object', properties: { teaches: { type: 'string', enum: [...TEACHES] }, kind: { type: 'string' }, uses: { type: 'string', description: 'The taught fact it uses.' } }, required: ['teaches', 'kind'] },
    },
    checkFacts: { type: 'array', items: { type: 'string' }, description: 'The different taught facts the closing check tests.' },
  },
  required: ['title', 'ideas'],
}
export const PLAN_TOOL = Object.freeze({
  name: 'outline_course',
  description: codePromptText('tool.outline_course'),
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      badgeName: { type: 'string' },
      overview: { type: 'object', properties: { steps: { type: 'array', items: stepSchema } }, required: ['steps'] },
      sections: { type: 'array', minItems: PUBLIC_BUILD_LIMITS.sections[0], maxItems: PUBLIC_BUILD_LIMITS.sections[1], items: outlineSectionSchema },
      finale: { type: 'object', properties: { headline: { type: 'string' }, body: { type: 'string' } }, required: ['headline'] },
    },
    required: ['title', 'overview', 'sections', 'finale'],
  },
})
export const SECTION_TOOL = Object.freeze({
  name: 'draft_course_section',
  description: codePromptText('tool.draft_course_section'),
  parameters: sectionSchema,
})
export const SECTION_CHECK_TOOL = Object.freeze({
  name: 'check_course_section',
  description: codePromptText('tool.check_course_section'),
  parameters: {
    type: 'object',
    properties: {
      scores: { type: 'object', properties: Object.fromEntries(RUBRIC_KEYS.map((key) => [key, { type: 'integer', minimum: 1, maximum: 5 }])), required: [...RUBRIC_KEYS] },
      findings: { type: 'array', maxItems: 6, items: { type: 'string' } },
    },
    required: ['scores'],
  },
})
export const SCOPE_TOOL = Object.freeze({
  name: 'classify_course_topic',
  description: codePromptText('tool.classify_course_topic'),
  parameters: {
    type: 'object',
    properties: {
      verdict: { type: 'string', enum: ['ok', 'off_task', 'blocked'] },
      category: { type: 'string' },
      sensitive: { type: 'array', items: { type: 'string', enum: [...SENSITIVE_KINDS] } },
    },
    required: ['verdict'],
  },
})
export const REVIEW_TOOL = Object.freeze({
  name: 'review_course',
  description: codePromptText('tool.review_course'),
  parameters: {
    type: 'object',
    properties: {
      scores: { type: 'object', properties: Object.fromEntries(RUBRIC_KEYS.map((key) => [key, { type: 'integer', minimum: 1, maximum: 5 }])), required: [...RUBRIC_KEYS] },
      findings: { type: 'array', maxItems: 12, items: { type: 'object', properties: { sectionId: { type: 'string' }, text: { type: 'string' } }, required: ['text'] } },
    },
    required: ['scores'],
  },
})
const withText = (tool) => ({ ...tool, description: promptText(`tool.${tool.name}`) })

// ---- the requests (pure) -------------------------------------------------------------------------------------------

const userText = (id, values) => [{ role: 'user', content: [{ type: 'text', text: promptText(id, values) }] }]

export function scopeRequest({ topic, angle = '' }) {
  return { system: promptText('learn.public.scope.system'), prompts: userText('learn.public.scope.user', { topic, angle }), functions: [withText(SCOPE_TOOL)], function_call: { name: SCOPE_TOOL.name } }
}

/** The simpler research ask's web searches (researchRequest retry). */
export const RESEARCH_RETRY_USES = 4

/**
 * The research request. retry: the second, simpler ask after an answer with no candidate in it (cut off while the
 * model was still thinking, or no list at all): the same rules, fewer items and searches, and the list first
 * (learn.public.research.retry). → { system, user, maxUses }
 */
export function researchRequest({ topic, audience, minutes, angle = '', source = null, sensitive = [], retry = false }) {
  const count = retry ? PUBLIC_BUILD_LIMITS.minArtifacts * 2 : Math.max(PUBLIC_BUILD_LIMITS.minArtifacts * 2, Math.round(minutes / 2) + 4)
  const user = [
    promptText('learn.public.research.user', { minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, sensitive: sensitive.length ? sensitive.join(', ') : 'none', topic, angle }),
    ...(source?.text ? [promptText('learn.public.research.source', { address: source.address || 'none', source: source.text })] : []),
  ].join('\n\n')
  const system = promptText('learn.public.research.system', { count, quoteWords: SCRIPT_LIMITS.quoteWords })
  const uses = SEARCH_USES[minutes] || SEARCH_USES[15]
  if (!retry) return { system, user, maxUses: uses }
  return { system: `${system}\n\n${promptText('learn.public.research.retry')}`, user, maxUses: Math.min(uses, RESEARCH_RETRY_USES) }
}

/**
 * The confirmed sources as the draft sees them: ids, what each was confirmed to say (says, the check phrase) and the
 * confirmed page's own words around it (page, its excerpt), shared out so all of them fit the prompt; never anything
 * unchecked. Page words came from the web: they reach the model only inside the wrapped sources (data).
 */
export function sourceCatalog(sources) {
  const artifacts = list(sources?.artifacts)
  const each = Math.min(PUBLIC_BUILD_LIMITS.pageCharsEach, Math.floor(PUBLIC_BUILD_LIMITS.pageChars / Math.max(1, artifacts.length)))
  const pageOf = (a) => (typeof a.excerpt === 'string' && a.excerpt ? { page: a.excerpt.length > each ? `${a.excerpt.slice(0, each).replace(/\s+\S*$/, '')}...` : a.excerpt } : {})
  return {
    artifacts: artifacts.map((a) => ({ id: a.id, type: a.type, title: a.title, by: a.authors || a.org || '', date: a.date, says: a.check, ...pageOf(a) })),
    quotes: list(sources?.quotes).map((q) => ({ id: q.id, text: q.text, by: q.by, from: q.artifactId })),
    videos: list(sources?.videos).map((v) => ({ id: v.id, title: v.title, publisher: v.publisher })),
  }
}

/**
 * The length the draft must fit, in the words the draft reads: the least and most minutes the time check allows, what
 * each kind of step costs a learner (course-quality.mjs STEP_SECONDS, the same table the check uses), what the length
 * needs at least, and one plan that fits. Pure. → string ('' for a length the gate does not know)
 */
// what one interaction between the exhibits costs in a plan: the mix of round 2 kinds and predictions averages this
const ASK_SECONDS = 50
/** The plan nearest the length asked for (lengthPlan's): { sections, exhibits, asks, reflects, mins } or null. Pure. */
export function lengthPlanOf(minutes) {
  const budget = lengthBudget(minutes)
  if (!budget) return null
  const q = budget.eraCheckQuestions
  const sec = STEP_SECONDS
  const fixed = sec.chapter + sec.poll + sec.finale
  let best = null
  for (let sections = budget.sections; sections <= Math.min(PUBLIC_BUILD_LIMITS.sections[1], budget.sections + 1); sections += 1) {
    for (let exhibits = Math.max(budget.exhibits, sections); exhibits <= sections * 3; exhibits += 1) {
      for (let asks = sections; asks <= sections * 3; asks += 1) {
        for (let reflects = 0; reflects <= 1; reflects += 1) {
          const seconds = fixed + sections * (sec.chapter + q * 30) + exhibits * sec.exhibit + asks * ASK_SECONDS + reflects * sec.reflect
          const steps = 3 + sections * 2 + exhibits + asks + reflects
          const mins = seconds / 60
          if (steps < budget.steps || mins < budget.least || mins > budget.most - 0.5) continue
          const score = Math.abs(mins - minutes) - exhibits * 0.01
          if (!best || score < best.score) best = { sections, exhibits, asks, reflects, mins, score }
        }
      }
    }
  }
  return best && { sections: best.sections, exhibits: best.exhibits, asks: best.asks, reflects: best.reflects, mins: best.mins, questions: q }
}

/**
 * Each section's share of the plan (section-parallel drafting): its exhibits and interactions, spread as evenly as they
 * go (the earlier sections take what does not divide), and the reflection in the last section. Pure.
 * → [{ exhibits, asks, reflect, questions }] ([] for a length the gate does not know)
 */
export function sectionAllotments(minutes) {
  const plan = lengthPlanOf(minutes)
  if (!plan) return []
  const share = (total, i) => Math.floor(total / plan.sections) + (i < total % plan.sections ? 1 : 0)
  return Array.from({ length: plan.sections }, (_, i) => ({ exhibits: share(plan.exhibits, i), asks: share(plan.asks, i), reflect: Boolean(plan.reflects) && i === plan.sections - 1, questions: plan.questions }))
}
const allotmentText = (a) => `a chapter, ${a.exhibits} ${a.exhibits === 1 ? 'exhibit' : 'exhibits'}, ${a.asks} ${a.asks === 1 ? 'interaction' : 'interactions'} between them,${a.reflect ? ' one reflection,' : ''} and a check of ${a.questions} questions`

/** The length as the outline reads it: the overview, each section's share, the finale, and why the counts hold. Pure. */
export function outlinePlan(minutes) {
  const plan = lengthPlanOf(minutes)
  if (!plan) return 'none'
  const shares = sectionAllotments(minutes).map((a, i) => `section ${i + 1}: ${allotmentText(a)}`).join('; ')
  return `The course must play in about ${minutes} minutes and is timed step by step, so keep these counts exactly. The overview: a chapter and a poll or a spectrum. ${plan.sections} sections (${shares}). Then the finale. That plays in about ${Math.round(plan.mins)} minutes. Depth goes into the words of each step and into the reveals and explanations, never into more steps.`
}

/** The confirmed sources for one section: the pages of the sources its plan names in full, the rest by what they say. Pure. */
export function sectionCatalog(sources, ids = []) {
  const mine = new Set(list(ids).map(String))
  const catalog = sourceCatalog(sources)
  const full = new Map(list(sources?.artifacts).map((a) => [a.id, a]))
  return {
    ...catalog,
    artifacts: catalog.artifacts.map((a) => {
      if (!mine.has(a.id)) return { ...a, page: undefined }
      const excerpt = full.get(a.id)?.excerpt
      return typeof excerpt === 'string' && excerpt ? { ...a, page: excerpt.slice(0, PUBLIC_BUILD_LIMITS.sectionPageChars) } : a
    }).map((a) => JSON.parse(JSON.stringify(a))),
  }
}

/** The ids of the sources one outline section names (its ideas' sourceIds). Pure. */
export function outlineSourceIds(section) {
  return [...new Set(list(section?.ideas).flatMap((idea) => list(idea?.sourceIds)).map(String))]
}

export function outlineRequest({ topic, audience, minutes, angle = '', sources, sensitive = [] }) {
  return {
    system: promptText('learn.public.outline.system', { palettes: PALETTE_NAMES.join(', '), fit: fitPromptText() }),
    prompts: userText('learn.public.outline.user', {
      minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, topic, angle,
      sensitive: sensitive.length ? sensitive.join(', ') : 'none',
      sources: JSON.stringify(sourceCatalog(sources)), plan: outlinePlan(minutes),
    }),
    functions: [withText(PLAN_TOOL)],
    function_call: { name: PLAN_TOOL.name },
    maxTokens: SECTION_MAX_TOKENS,
  }
}

/**
 * One section of the plan, written on its own (index from 0): the whole plan for context, this section's share of the
 * length, and the full pages of the sources its ideas name. fix: { section (the section as the agent wrote it), findings }
 * to write it again with a review's findings in hand.
 */
export function sectionRequest({ topic, audience, minutes, sources, sensitive = [], outline, index, fix = null }) {
  const allotment = sectionAllotments(minutes)[index] || { exhibits: 1, asks: 1, reflect: false, questions: PUBLIC_BUILD_LIMITS.eraQuestions[0] }
  const section = list(outline?.sections)[index]
  return {
    system: promptText('learn.public.section.system', { minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0], scenes: SCENE_IDS.join(', '), fit: fitPromptText() }),
    prompts: [
      ...userText('learn.public.section.user', {
        minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, topic,
        sensitive: sensitive.length ? sensitive.join(', ') : 'none',
        outline: JSON.stringify(outline), which: index + 1, plan: allotmentText(allotment),
        sources: JSON.stringify(sectionCatalog(sources, outlineSourceIds(section))),
      }),
      ...(fix ? userText('learn.public.section.fix', { section: JSON.stringify(fix.section), findings: JSON.stringify(fix.findings) }) : []),
    ],
    functions: [withText(SECTION_TOOL)],
    function_call: { name: SECTION_TOOL.name },
    maxTokens: SECTION_MAX_TOKENS,
  }
}

/** One section's check before the review (rubric-aware, cheap): the section as the learner meets it. */
export function sectionCheckRequest({ steps, outline, sources, minutes, audience }) {
  return {
    system: promptText('learn.public.section-check.system', { keys: RUBRIC_KEYS.join(', ') }),
    prompts: userText('learn.public.section-check.user', { minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, outline: JSON.stringify(outline), section: JSON.stringify(steps), sources: JSON.stringify(sourceCatalog(sources)) }),
    functions: [withText(SECTION_CHECK_TOOL)],
    function_call: { name: SECTION_CHECK_TOOL.name },
  }
}

/**
 * What code sees wrong with one drafted section before any review (section-parallel drafting), as findings the writer
 * can act on: an exhibit that packs several ideas (more than three sentences or exhibitChars in its two texts), and a
 * check question that uses the same moments, items or stages as an interaction before it (half or more of its
 * labels). raw: the section as the agent wrote it; before: the raw steps of the course before it. Pure. → [string]
 */
export function sectionLint(raw, before = []) {
  const findings = []
  const sentenceCount = (text) => String(text || '').split(/(?<=[.!?])\s+/).filter((s) => s.trim()).length
  for (const step of list(raw?.steps)) {
    if (!plain(step) || step.kind !== 'exhibit') continue
    const text = `${step.whatChanged || ''} ${step.whyItMattered || ''}`
    if (sentenceCount(step.whatChanged) > 3 || text.length > PUBLIC_BUILD_LIMITS.exhibitChars) {
      findings.push(`The exhibit "${words(step.title, 60)}" holds more than one idea: keep its main idea and move the second into a prediction's or an estimate's reveal or a check question's explain.`)
    }
  }
  const labelsOf = (item) => {
    if (!plain(item)) return []
    const out = [
      ...list(item.chips).map((c) => c?.label), ...list(item.items), ...list(item.flow), ...list(item.cards).map((c) => c?.label),
      ...(item.question ? labelsOf(item.question) : []),
    ]
    return out.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().toLowerCase())
  }
  const earlier = [...list(before), ...list(raw?.steps)].filter(plain).map((step) => ({ step, labels: new Set(labelsOf(step)) })).filter((e) => e.labels.size >= 2)
  for (const question of list(raw?.check?.questions)) {
    const mine = labelsOf(question)
    if (mine.length < 2) continue
    const hit = earlier.find((e) => mine.filter((label) => e.labels.has(label)).length / mine.length >= 0.5)
    if (hit) findings.push(`The check question "${words(question.prompt, 80)}" uses the same items as the earlier ${hit.step.kind || 'check question'} "${words(hit.step.prompt || hit.step.title, 60)}": test a different taught fact.`)
  }
  return findings
}

/**
 * One drafted section held to its share of the length (section-parallel drafting: the course is timed, and a section
 * that wrote more than its plan runs the whole course past the time check): its first chapter, its first exhibits up
 * to its share, its interactions up to its share (the extra ones go, polls, confidence checks and single checks first,
 * then the latest), a reflection only when the plan gives it one, no extra artifact or video step, and its check's
 * questions down to the plan's count (the extra single, multi or truefalse questions first, then the latest). The
 * order of what stays is the order the agent wrote. raw: the section as the agent wrote it. Pure. → the section
 */
export function fitSection(raw, allotment) {
  if (!plain(raw) || !plain(allotment)) return raw
  const steps = list(raw.steps).filter(plain)
  const keep = new Set()
  const firstChapter = steps.find((step) => step.kind === 'chapter')
  if (firstChapter) keep.add(firstChapter)
  steps.filter((step) => step.kind === 'exhibit').slice(0, allotment.exhibits).forEach((step) => keep.add(step))
  if (allotment.reflect) { const reflect = steps.find((step) => step.kind === 'reflect'); if (reflect) keep.add(reflect) }
  const asks = steps.filter((step) => !['chapter', 'exhibit', 'artifact', 'video', 'reflect'].includes(step.kind))
  const DROP_FIRST = ['poll', 'confidence', 'check']
  const ranked = [...asks].map((step, i) => ({ step, i })).sort((a, b) => (DROP_FIRST.includes(a.step.kind) - DROP_FIRST.includes(b.step.kind)) || a.i - b.i)
  ranked.slice(0, allotment.asks).forEach(({ step }) => keep.add(step))
  const COLUMN_QUESTIONS = ['single', 'multi', 'truefalse']
  const questions = list(raw.check?.questions).filter(plain)
  const keptQuestions = new Set([...questions].map((q, i) => ({ q, i })).sort((a, b) => (COLUMN_QUESTIONS.includes(a.q.type) - COLUMN_QUESTIONS.includes(b.q.type)) || a.i - b.i).slice(0, Math.max(allotment.questions, PUBLIC_BUILD_LIMITS.eraQuestions[0])).map(({ q }) => q))
  return {
    ...raw,
    steps: steps.filter((step) => keep.has(step)),
    ...(plain(raw.check) && { check: { ...raw.check, questions: questions.filter((q) => keptQuestions.has(q)) } }),
  }
}

export function lengthPlan(minutes) {
  const budget = lengthBudget(minutes)
  if (!budget) return ''
  const q = budget.eraCheckQuestions
  const sec = STEP_SECONDS
  // sections, exhibits, answer steps (predictions and checks) and reflections: the plan nearest the length asked for
  const best = lengthPlanOf(minutes)
  const table = `chapter ${sec.chapter} s, exhibit ${sec.exhibit} s (15 s more for each extra source), artifact ${sec.artifact} s, video its length, poll ${sec.poll} s, confidence ${sec.confidence} s, predict ${sec.predict} s, check ${sec.check} s, reflect ${sec.reflect} s, timeline ${sec.timeline} s, estimate ${sec.estimate} s, spectrum ${sec.spectrum} s, rank ${sec.rank} s, tree ${sec.tree} s, pipeline ${sec.pipeline} s, each section-check question 30 s whatever its type, finale ${sec.finale} s`
  const needs = `at least ${budget.steps} steps, ${budget.exhibits} exhibits, ${budget.sections} sections with an exhibit each, ${budget.engagement} polls, confidence checks or predictions, and a check of ${q} questions closing every section`
  const plan = best
    ? ` A plan that fits: the overview's chapter and a poll; ${best.sections} sections, each a chapter, its exhibits (${best.exhibits} in all, spread over the sections), interactions between them (${best.asks} in all: timelines, estimates, rankings, pipelines, trees, spectrums or predictions, each picked for what it teaches) and its ${q}-question check;${best.reflects ? ' one reflection;' : ''} the finale. That plays in about ${Math.round(best.mins)} minutes. Put depth into the words of each step, not into more steps.`
    : ''
  return `The course must play in ${budget.least} to ${budget.most} minutes; aim for ${minutes}. What each step costs a learner: ${table}. It needs ${needs}.${plan}`
}

export function draftRequest({ topic, audience, minutes, angle = '', sources, sensitive = [], improve = null }) {
  const catalog = sourceCatalog(sources)
  return {
    system: promptText('learn.public.draft.system', {
      minSections: PUBLIC_BUILD_LIMITS.sections[0], maxSections: PUBLIC_BUILD_LIMITS.sections[1], minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0],
      scenes: SCENE_IDS.join(', '), palettes: PALETTE_NAMES.join(', '), fit: fitPromptText(), journey: journeyPromptText(),
    }),
    prompts: [
      ...userText('learn.public.draft.user', {
        minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, topic, angle,
        sensitive: sensitive.length ? sensitive.join(', ') : 'none',
        sources: JSON.stringify(catalog), plan: lengthPlan(minutes) || 'none',
      }),
      // the self-review (improving): the agent's own last draft and the quality review of it, to write the course again
      ...(improve ? userText('learn.public.improve.user', { draft: JSON.stringify(improve.draft), review: JSON.stringify(improve.review), floor: QUALITY_LIMITS.rubricMin, mean: QUALITY_LIMITS.rubricMean }) : []),
    ],
    functions: [withText(DRAFT_TOOL)],
    function_call: { name: DRAFT_TOOL.name },
    maxTokens: DRAFT_MAX_TOKENS,
  }
}

export function reviseRequest({ section, message, sources }) {
  return {
    system: promptText('learn.public.revise.system', { minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0], scenes: SCENE_IDS.join(', '), fit: fitPromptText(), journey: journeyPromptText() }),
    prompts: userText('learn.public.revise.user', { section: JSON.stringify(section), sources: JSON.stringify(sourceCatalog(sources)), message }),
    functions: [withText(REVISE_TOOL)],
    function_call: { name: REVISE_TOOL.name },
  }
}

/**
 * The course as the quality review reads it: every step a learner meets, each section's check with its questions, and
 * the answers and reveals the learner gets after answering (so accuracy covers them too), sources named by the ids
 * the review's source list uses, and nothing a learner never sees (check phrases, stamps, addresses). Pure.
 */
export function reviewScript(script, sources) {
  const idOf = new Map(list(sources?.artifacts).map((a) => [urlKey(a.url), a.id]))
  const ids = (urls) => [...new Set(list(urls).map((url) => idOf.get(urlKey(url))).filter(Boolean))]
  const keep = ['kicker', 'headline', 'body', 'when', 'whatChanged', 'whyItMattered', 'summary', 'caption', 'prompt', 'options', 'labels', 'choices', 'answer', 'reveal', 'teaches', 'unit', 'range', 'chips', 'scale', 'items', 'root', 'parents', 'cards', 'slots', 'pieces']
  const steps = list(script?.steps).map((step) => {
    const out = { id: step.id, section: step.era, kind: step.kind, title: step.title }
    for (const key of keep) if (step[key] !== undefined) out[key] = structuredClone(step[key])
    if (step.kind === 'exhibit') out.sourceIds = ids(list(step.artifacts).map((a) => a.url))
    if (step.kind === 'artifact') out.sourceIds = ids([step.artifact?.url])
    if (step.kind === 'video') out.video = { title: step.media?.title || '', publisher: step.media?.publisher || '' }
    if (step.quote) out.quote = { text: step.quote.text, by: step.quote.by }
    if (step.beforeAfter) out.beforeAfter = structuredClone(step.beforeAfter)
    if (step.question) out.question = structuredClone(step.question)
    if (step.cites) out.citeIds = ids(step.cites)
    if (step.kind === 'eraCheck') out.questions = list(step.questions).map(({ cites, ...q }) => ({ ...structuredClone(q), citeIds: ids(cites) }))
    return out
  })
  return { eras: list(script?.eras).map((e) => ({ id: e.id, title: e.title, span: e.span || '' })), steps }
}

export function reviewRequest({ script, sources, minutes, audience }) {
  return {
    system: promptText('learn.public.review.system', { keys: RUBRIC_KEYS.join(', ') }),
    prompts: userText('learn.public.review.user', { minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, script: JSON.stringify(script), sources: JSON.stringify(sourceCatalog(sources)) }),
    functions: [withText(REVIEW_TOOL)],
    function_call: { name: REVIEW_TOOL.name },
  }
}

// ---- research: candidates and confirmed sources (pure) -------------------------------------------------------------

/**
 * The JSON at the start of a reply that was cut off (the model ran out of tokens part way): the value up to the last
 * list item that closed, with the lists and objects still open closed after it. Only whole items of the shallowest
 * list are kept, never half an item. text starts at its '{' or '['. → value | null
 */
export function salvageJson(text) {
  const raw = String(text ?? '')
  const stack = []
  let inString = false
  let escaped = false
  let best = null // { at, depth, closers }
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{' || c === '[') stack.push(c)
    else if (c === '}' || c === ']') {
      if (stack.pop() !== (c === '}' ? '{' : '[')) return null
      if (!stack.length) { try { return JSON.parse(raw.slice(0, i + 1)) } catch { return null } } // nothing was cut off
      // a whole item of a list: a place the reply can be cut and closed again
      if (stack[stack.length - 1] === '[' && (!best || stack.length <= best.depth)) {
        best = { at: i + 1, depth: stack.length, closers: stack.slice().reverse().map((o) => (o === '{' ? '}' : ']')).join('') }
      }
    }
  }
  if (!best) return null
  try { return JSON.parse(raw.slice(0, best.at) + best.closers) } catch { return null }
}

const candidateItems = (value) => (Array.isArray(value) ? value : list(value?.candidates))

/**
 * Each candidate read on its own, for an answer whose list does not parse as a whole: one item with a brace too few
 * (Muse Ember now and then leaves an artifact unclosed: {"kind": ..., "artifact": {... "check": "..."}, {"kind": ...)
 * or a list cut off part way. Every '{"kind":' starts an item; it runs to its own closing brace, or, when the next item
 * starts first, it is closed where that one starts. Items that still do not parse are left out. → [item]
 */
export function itemsByKind(text) {
  const raw = String(text ?? '')
  const starts = []
  const at = /\{\s*"kind"\s*:/g
  for (let m = at.exec(raw); m; m = at.exec(raw)) starts.push(m.index)
  const items = []
  for (let n = 0; n < starts.length; n += 1) {
    const from = starts[n]
    const limit = n + 1 < starts.length ? starts[n + 1] : raw.length
    const stack = []
    let inString = false
    let escaped = false
    let end = -1
    let broken = false
    for (let i = from; i < limit; i += 1) {
      const c = raw[i]
      if (inString) {
        if (escaped) escaped = false
        else if (c === '\\') escaped = true
        else if (c === '"') inString = false
      } else if (c === '"') inString = true
      else if (c === '{' || c === '[') stack.push(c)
      else if (c === '}' || c === ']') {
        if (stack.pop() !== (c === '}' ? '{' : '[')) { broken = true; break }
        if (!stack.length) { end = i + 1; break }
      }
    }
    let piece = null
    if (end > 0) piece = raw.slice(from, end)
    else if (!broken && !inString && n + 1 < starts.length) {
      // the next item began before this one closed: close it where it stopped
      piece = raw.slice(from, limit).replace(/[\s,]+$/, '') + stack.slice().reverse().map((o) => (o === '{' ? '}' : ']')).join('')
    }
    if (piece) {
      try {
        const value = JSON.parse(piece)
        if (plain(value)) items.push(value)
      } catch { /* left out */ }
    }
  }
  return items
}

/**
 * The candidate sources from the research answer's text (a JSON object or list somewhere in it). A reply cut off part
 * way keeps the candidates it finished (salvageJson); a list that does not parse as a whole keeps every item that does
 * (itemsByKind). → [candidate]
 */
export function parseCandidates(text) {
  const raw = String(text ?? '')
  let value = null
  for (const [open, close] of [['{', '}'], ['[', ']']]) {
    const start = raw.indexOf(open)
    const end = raw.lastIndexOf(close)
    if (start < 0 || end <= start) continue
    try { value = JSON.parse(raw.slice(start, end + 1)); break } catch { value = null }
  }
  let items = candidateItems(value)
  if (!items.length) {
    for (const open of ['{', '[']) {
      const start = raw.indexOf(open)
      const salvaged = start < 0 ? [] : candidateItems(salvageJson(raw.slice(start)))
      if (salvaged.length > items.length) items = salvaged
    }
    const byKind = itemsByKind(raw)
    if (byKind.length > items.length) items = byKind
  }
  const out = []
  for (const item of items.slice(0, PUBLIC_BUILD_LIMITS.candidates)) {
    if (!plain(item)) continue
    if (item.kind === 'video' && plain(item.media)) {
      out.push({ kind: 'video', media: { url: words(item.media.url, 500), title: words(item.media.title, SCRIPT_LIMITS.title), publisher: words(item.media.publisher, 120) } })
    } else if (item.kind === 'artifact' && plain(item.artifact)) {
      const a = item.artifact
      const artifact = {
        type: ARTIFACT_TYPES.includes(a.type) ? a.type : 'page', title: words(a.title, SCRIPT_LIMITS.title),
        ...(words(a.authors, 200) && { authors: words(a.authors, 200) }), ...(words(a.org, 120) && { org: words(a.org, 120) }),
        date: words(a.date, 10), url: words(a.url, 500), check: words(a.check, 300),
      }
      const quote = plain(item.quote) && words(item.quote.text, 400) ? { text: words(item.quote.text, 400).replace(/^["“'‘]+|["”'’]+$/g, ''), by: words(item.quote.by, 120) || artifact.authors || artifact.org || '' } : null
      out.push({ kind: 'artifact', artifact, ...(quote && { quote }) })
    }
  }
  return out
}

/**
 * What verifySources confirmed, given ids, in the shape a script holds: artifacts that also have a title, a date and an
 * author or org (else they could never pass the course format), quotes of 25 words or fewer with who said them, and
 * videos with their publisher as credit.
 */
/** A research candidate's address (urlKey: the same page however it was written), for telling new ones from checked ones. */
export function candidateUrl(candidate) {
  const url = candidate?.kind === 'video' ? candidate.media?.url : candidate?.artifact?.url
  return url ? urlKey(url) || url : ''
}

export function confirmedSources(verified) {
  const artifacts = []
  const byUrl = new Map()
  for (const a of list(verified?.artifacts)) {
    if (!a?.url || !a.title || !DATE.test(String(a.date || '')) || !(a.authors || a.org)) continue
    const key = urlKey(a.url)
    if (!key || byUrl.has(key)) continue
    const artifact = {
      id: `a${artifacts.length + 1}`, type: ARTIFACT_TYPES.includes(a.type) ? a.type : 'page', title: a.title,
      ...(a.authors && { authors: a.authors }), ...(a.org && { org: a.org }), date: a.date, url: a.url, check: a.check, verifiedAt: a.verifiedAt,
      // the page's words around the check phrase (source-verify.mjs excerptAround): drafted from, never shown
      ...(typeof a.excerpt === 'string' && a.excerpt && { excerpt: words(a.excerpt, PUBLIC_BUILD_LIMITS.pageCharsEach * 2) }),
    }
    artifacts.push(artifact)
    byUrl.set(key, artifact)
  }
  const quotes = []
  for (const q of list(verified?.quotes)) {
    const from = byUrl.get(urlKey(q.artifactUrl || q.source))
    if (!from || !q.text || !q.by || wordCount(q.text) > SCRIPT_LIMITS.quoteWords) continue
    quotes.push({ id: `q${quotes.length + 1}`, text: q.text, by: q.by, source: q.source, check: q.check || q.text, verifiedAt: q.verifiedAt, artifactId: from.id })
  }
  const videos = list(verified?.videos).filter((v) => v?.url && v.title && v.publisher)
    .map((v, i) => ({ id: `v${i + 1}`, url: v.url, title: v.title, publisher: v.publisher, credit: v.publisher, verifiedAt: v.verifiedAt }))
  return { artifacts, quotes, videos }
}

// ---- the script from the agent's draft (pure) ----------------------------------------------------------------------

/** A palette of the agent's own when it passes contrast, else the named one. */
export function sectionPalette(name, colors, index = 0) {
  const keys = ['bg', 'bg2', 'ink', 'accent', 'accent2', 'muted']
  if (plain(colors) && keys.every((key) => HEX.test(String(colors[key] || '')))) {
    const p = Object.fromEntries(keys.map((key) => [key, colors[key].toLowerCase()]))
    const pairs = [['ink', 'bg', BODY_CONTRAST], ['ink', 'bg2', BODY_CONTRAST], ['muted', 'bg', BODY_CONTRAST], ['muted', 'bg2', BODY_CONTRAST], ['accent', 'bg', DISPLAY_CONTRAST], ['accent2', 'bg', DISPLAY_CONTRAST]]
    if (pairs.every(([fg, bg, min]) => contrastRatio(p[fg], p[bg]) >= min)) return p
  }
  return { ...ERA_PALETTES[PALETTE_NAMES.includes(name) ? name : PALETTE_NAMES[index % PALETTE_NAMES.length]] }
}

const sceneOf = (value) => (SCENE_IDS.includes(value) ? value : 'road-ahead')
const choiceList = (value, max) => list(value).map((item) => words(String(item ?? ''), SCRIPT_LIMITS.option)).filter(Boolean).slice(0, max)

// at most 8 cards to place (the engine's quiz holds a question to 8 answer chips: a tree's cards, a flow's pieces)
const R2 = Object.freeze({ label: 80, rowLabel: 40, chips: [2, 8], rank: [3, 8], parents: [2, 5], cards: [3, 8], flow: [3, 6], decoys: 2, pieces: 8 })
const finite = (value) => (typeof value === 'number' ? value : Number(value))
const shortLabels = (value, max, size = R2.label) => {
  const seen = new Set()
  return list(value).map((item) => words(String(item ?? ''), size)).filter((label) => label && !seen.has(label.toLowerCase()) && seen.add(label.toLowerCase())).slice(0, max)
}

/**
 * A round 2 interaction's own fields (course-script.mjs shapes) from what the agent wrote, every id made here, or null
 * when it cannot be one. graded: it will be marked (a section question), so it holds its truth (a ranking its order).
 *   timeline  { unit year, range [first, last], chips [{ label, at }] }: two or more moments, two or more years
 *   estimate  { unit number|percent, scale, range [low, high], answer inside it, reveal? }
 *   spectrum  { labels [left, right] }
 *   rank      { items, answer? (every item, first to last) }
 *   tree      { root, parents [label], cards [{ label, under: a parent's label }] }: two levels, given parents
 *   pipeline  { flow [stage, first to last], decoys? }
 */
export function round2Of(kind, raw, { graded = false } = {}) {
  if (!plain(raw)) return null
  switch (kind) {
    case 'timeline': {
      const seen = new Set()
      const chips = list(raw.chips).filter(plain).map((c) => ({ label: words(c.label, R2.label), at: Math.round(finite(c.at)) }))
        .filter((c) => c.label && Number.isFinite(c.at) && c.at >= 0 && c.at <= 3000 && !seen.has(c.label.toLowerCase()) && seen.add(c.label.toLowerCase())).slice(0, R2.chips[1])
      if (chips.length < R2.chips[0] || new Set(chips.map((c) => c.at)).size < 2) return null
      const years = chips.map((c) => c.at)
      let [start, end] = list(raw.range).map((v) => Math.round(finite(v)))
      // the true years sit inside the line, with room at both ends
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= Math.min(...years) || end <= Math.max(...years)) {
        const pad = Math.max(1, Math.round((Math.max(...years) - Math.min(...years)) * 0.15))
        start = Math.min(...years) - pad
        end = Math.max(...years) + pad
      }
      return { unit: 'year', range: [start, end], chips: chips.map((c, i) => ({ id: `c${i + 1}`, label: c.label, at: c.at })), ...(graded ? { tolerance: { full: 0, half: 1 } } : { graded: false }) }
    }
    case 'estimate': {
      const answer = finite(raw.answer)
      const [low, high] = list(raw.range).map(finite)
      if (!Number.isFinite(answer) || !Number.isFinite(low) || !Number.isFinite(high) || !(low < answer && answer < high)) return null
      const unit = raw.unit === 'percent' ? 'percent' : 'number'
      const scale = raw.scale === 'log' && low > 0 && high / low >= 100 ? 'log' : 'linear'
      const reveal = sentences(raw.reveal, SCRIPT_LIMITS.text)
      return { scale, range: [low, high], unit, ...(unit === 'percent' && { format: 'percent' }), mode: 'point', answer, tolerance: scale === 'log' ? { kind: 'ratio', full: 0.25, half: 1 } : { kind: 'abs', full: (high - low) * 0.05, half: (high - low) * 0.15 }, ...(reveal && { reveal }) }
    }
    case 'spectrum': {
      const labels = shortLabels(raw.labels, 2, R2.rowLabel)
      return labels.length === 2 ? { labels } : null
    }
    case 'rank': {
      const items = shortLabels(raw.items, R2.rank[1])
      if (items.length < R2.rank[0]) return null
      const order = list(raw.answer).map((a) => items.find((item) => item.toLowerCase() === words(String(a ?? ''), R2.label).toLowerCase())).filter(Boolean)
      const ordered = order.length === items.length && new Set(order).size === items.length
      if (graded && !ordered) return null
      return { items, ...(ordered && { answer: order }) }
    }
    case 'tree': {
      const root = words(raw.root, R2.label)
      const parents = shortLabels(raw.parents, R2.parents[1]).filter((label) => label.toLowerCase() !== root.toLowerCase())
      if (!root || parents.length < R2.parents[0]) return null
      const taken = new Set([root, ...parents].map((n) => n.toLowerCase()))
      const cards = []
      for (const c of list(raw.cards).filter(plain)) {
        const label = words(c.label, R2.label)
        const at = parents.findIndex((p) => p.toLowerCase() === words(String(c.under ?? ''), R2.label).toLowerCase())
        if (!label || at < 0 || taken.has(label.toLowerCase()) || cards.length >= R2.cards[1]) continue
        taken.add(label.toLowerCase())
        cards.push({ id: `k${cards.length + 1}`, label, under: `p${at + 1}` })
      }
      if (cards.length < R2.cards[0] || new Set(cards.map((c) => c.under)).size < 2) return null
      return { root, parents: parents.map((label, i) => ({ id: `p${i + 1}`, label })), cards }
    }
    case 'pipeline': {
      const flow = shortLabels(raw.flow, R2.flow[1])
      if (flow.length < R2.flow[0]) return null
      const decoys = shortLabels(raw.decoys, R2.decoys).filter((d) => !flow.some((f) => f.toLowerCase() === d.toLowerCase()))
      return {
        slots: flow.map((_, i) => ({ id: `s${i + 1}`, label: `Step ${i + 1}` })),
        pieces: [...flow.map((label, i) => ({ id: `pc${i + 1}`, label, slot: `s${i + 1}` })), ...decoys.map((label, i) => ({ id: `d${i + 1}`, label, slot: null }))],
      }
    }
    default:
      return null
  }
}

/**
 * The parts with as few interactions taken out as it takes for the course to compile: interactions (interactive steps,
 * section questions) go one at a time in course order until compileDraft accepts it (at most 12), then each one the
 * course still compiles with comes back. Teaching steps never go; a check with no question left goes. Pure but for
 * compiling.
 * → { parts, removed: [{ sectionId, stepId, question? }] }
 */
export function repairToCompile(parts, { sources, sensitive = [] } = {}) {
  const original = list(parts).map((p) => ({ ...p, steps: structuredClone(list(p.steps)) }))
  const problemOf = (candidate) => {
    const made = scriptFrom(candidate, { sources, sensitive })
    const out = compileDraft(made.script, made.path)
    return out.ok ? null : String(out.problems?.[0]?.message || 'compile')
  }
  if (!problemOf(original)) return { parts: original, removed: [] }
  // every interaction that may go: interactive steps, and section questions (a check keeps one)
  const targets = []
  original.forEach((part, pi) => part.steps.forEach((step, si) => {
    if (step.kind === 'eraCheck') list(step.questions).forEach((_, qi) => targets.push({ pi, si, qi, key: `${step.id}#${qi}` }))
    else if (step.interactionId) targets.push({ pi, si, key: step.id })
  }))
  const without = (gone) => original.map((part, pi) => ({
    ...part,
    steps: part.steps.flatMap((step, si) => {
      if (gone.some((t) => t.pi === pi && t.si === si && t.qi === undefined)) return []
      if (step.kind !== 'eraCheck') return [step]
      const questions = list(step.questions).filter((_, qi) => !gone.some((t) => t.pi === pi && t.si === si && t.qi === qi))
      return questions.length ? [{ ...step, questions }] : []
    }),
  }))
  // take interactions out one at a time, in course order, until it compiles (at most 12), then put back each one the
  // course still compiles with: what is left out is what the compiler could not draw
  let gone = []
  for (const t of targets) {
    if (gone.length >= 12) break
    gone = [...gone, t]
    if (!problemOf(without(gone))) break
  }
  if (problemOf(without(gone))) return { parts: original, removed: [] }
  for (const t of [...gone]) {
    const back = gone.filter((g) => g !== t)
    if (!problemOf(without(back))) gone = back
  }
  const removed = gone.map((t) => ({ sectionId: original[t.pi].sectionId, stepId: original[t.pi].steps[t.si].id, ...(t.qi !== undefined && { question: t.qi }) }))
  return { parts: without(gone), removed }
}

/**
 * JSON text with an object closed too early, the way Muse Ember now and then writes a question
 * ({"answer": [...]}, "chips": [...]}): where the parser met a key while an array wanted its next item, the brace just
 * before that point is taken out, at most `fixes` times; any other fault gives up. Only braces go, never words; what
 * it reads is still checked like any draft. → value | undefined
 */
export function parseClosedEarly(text, { fixes = 8 } = {}) {
  let current = String(text ?? '')
  for (let i = 0; i <= fixes; i += 1) {
    try {
      return JSON.parse(current)
    } catch (error) {
      // only the sign of an object closed early: the parser met a key where an array wanted its next item
      const said = String(error?.message)
      if (!/after array element/.test(said)) return undefined
      const at = Number(/position (\d+)/.exec(said)?.[1])
      if (!Number.isInteger(at)) return undefined
      const brace = current.lastIndexOf('}', at)
      if (brace < 0) return undefined
      current = current.slice(0, brace) + current.slice(brace + 1)
    }
  }
  return undefined
}

/** A tool call's fields some models send as JSON text ("sections": "[...]"), read as the values they spell. */
export function toolFields(input, keys) {
  if (!plain(input)) return {}
  const out = { ...input }
  for (const key of keys) {
    if (typeof out[key] !== 'string') continue
    const text = out[key]
    try {
      out[key] = JSON.parse(text)
    } catch {
      // Muse Ember now and then spells the rest of the call inside one field's text ("sections": "[...], \"finale\":
      // {...}"), and now and then closes an object too early in it: read as the object it spells, that field and the
      // named fields after it the call did not send itself; the text may carry the call's own closing brace too
      const rest = parseClosedEarly(`{${JSON.stringify(key)}:${text}}`) ?? (/\}\s*$/.test(text) ? parseClosedEarly(`{${JSON.stringify(key)}:${text}`) : undefined)
      if (plain(rest) && key in rest) {
        out[key] = rest[key]
        for (const more of keys) if (more !== key && more in rest && !(more in input)) out[more] = rest[more]
      }
    }
  }
  return out
}

/** A round 2 step or question back in the shape the agent writes (ids gone), for a revision to start from. */
export function round2Draft(kind, step) {
  switch (kind) {
    case 'timeline': return { unit: 'year', range: step.range, chips: list(step.chips).map((c) => ({ label: c.label, at: c.at })) }
    case 'estimate': return { unit: step.unit, scale: step.scale, range: step.range, answer: step.answer, ...(step.reveal && { reveal: step.reveal }) }
    case 'spectrum': return { labels: step.labels }
    case 'rank': return { items: step.items, ...(step.answer && { answer: step.answer }) }
    case 'tree': return { root: step.root, parents: list(step.parents).map((p) => p.label), cards: list(step.cards).map((c) => ({ label: c.label, under: list(step.parents).find((p) => p.id === c.under)?.label })) }
    case 'pipeline': return { flow: list(step.slots).map((sl) => list(step.pieces).find((pc) => pc.slot === sl.id)?.label).filter(Boolean), decoys: list(step.pieces).filter((pc) => pc.slot === null).map((pc) => pc.label) }
    default: return {}
  }
}

function questionOf(raw, cite, { group = false } = {}) {
  if (!plain(raw)) return null
  const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
  if (!prompt) return null
  // a section check's round 2 question: graded, so it holds its truth and names its sources
  if (group && GROUP_QUESTION_TYPES[raw.type]) {
    const kind = GROUP_QUESTION_TYPES[raw.type]
    const fields = round2Of(kind, raw, { graded: true })
    if (!fields) return null
    const { graded: _g, ...kept } = fields
    const q = { type: raw.type, prompt, ...kept, teaches: FIT_KINDS[raw.teaches]?.includes(kind) ? raw.teaches : KIND_TEACHES[kind] }
    if (words(raw.explain, SCRIPT_LIMITS.prompt)) q.explain = words(raw.explain, SCRIPT_LIMITS.prompt)
    return { question: q, cites: cite(raw.citeIds) }
  }
  if (!QUESTION_TYPES.includes(raw.type)) return null
  const q = { type: raw.type, prompt }
  if (raw.type === 'truefalse') {
    if (typeof raw.answer !== 'boolean') {
      if (/^(true|false)$/i.test(String(raw.answer))) q.answer = /^true$/i.test(String(raw.answer))
      else return null
    } else q.answer = raw.answer
  } else {
    const choices = choiceList(raw.choices, SCRIPT_LIMITS.choices)
    if (choices.length < 2 || new Set(choices.map((c) => c.toLowerCase())).size !== choices.length) return null
    const inChoices = (a) => (typeof a === 'number' ? Number.isInteger(a) && a >= 0 && a < choices.length : choices.some((c) => c.toLowerCase() === words(String(a ?? ''), SCRIPT_LIMITS.option).toLowerCase()))
    const answers = raw.type === 'multi' ? list(raw.answer) : [raw.answer]
    if (!answers.length || !answers.every(inChoices)) return null
    q.choices = choices
    q.answer = raw.type === 'multi' ? answers : raw.answer
  }
  if (words(raw.explain, SCRIPT_LIMITS.prompt)) q.explain = words(raw.explain, SCRIPT_LIMITS.prompt)
  // a one-answer question teaches one fact (recall): a concept it cannot teach (the fit table) is left off, not kept wrong
  if (TEACHES.includes(raw.teaches) && FIT_KINDS[raw.teaches]?.includes('check')) q.teaches = raw.teaches
  const cites = cite(raw.citeIds)
  return { question: q, cites }
}

/**
 * The steps of one part (overview, a section or the finale) from what the agent wrote: sources only by the ids of
 * confirmed ones, every id and interaction made by code. ctx: { sources, eraId, part, read, check }.
 * → { steps, dropped: [{ what, why }] }
 */
export function partSteps(rawSteps, ctx) {
  const { sources, eraId, part } = ctx
  const artifacts = new Map(list(sources?.artifacts).map((a) => [a.id, a]))
  const quotes = new Map(list(sources?.quotes).map((q) => [q.id, q]))
  const videos = new Map(list(sources?.videos).map((v) => [v.id, v]))
  const shown = (a) => {
    const { id: _id, excerpt: _page, ...artifact } = a
    return artifact
  }
  const cite = (ids) => [...new Set(list(ids).map((id) => artifacts.get(String(id))?.url).filter(Boolean))].slice(0, 4)
  const steps = []
  const dropped = []
  let n = 0
  const nextId = () => `${part}-${++n}`
  // the compiler draws one room per reading stop (course-compile.mjs layoutSection keys rooms by pathStepId), so each
  // exhibit after a part's first is a reading stop of its own: two exhibits on one stop drew the same room twice
  let exhibits = 0
  const readOf = () => (exhibits++ === 0 ? ctx.read : `${ctx.read}-${exhibits}`)
  for (const raw of list(rawSteps)) {
    if (!plain(raw) || !STEP_KINDS_DRAFTED.includes(raw.kind)) { dropped.push({ what: 'step', why: 'unknown kind' }); continue }
    const title = words(raw.title || raw.headline || raw.prompt || raw.kind, SCRIPT_LIMITS.title)
    // camera journeys: presets only, held to the limits (an unknown name is dropped; the defaults fill the rest)
    const journey = journeyOf(raw.journey)
    const base = { id: nextId(), kind: raw.kind, era: eraId, title, ...(journey && { journey }) }
    // what an interactive step teaches (the concept it was picked for): the quality gate's interaction-fit reads it
    // what an interactive step teaches: the agent's concept when its kind teaches that (the fit table), else the kind's
    // own (a one-answer check teaches recall, a prediction a decision); never a concept the kind cannot show
    const kindName = { poll: 'quick-poll', confidence: 'confidence-scale' }[raw.kind] || raw.kind
    const fitting = TEACHES.includes(raw.teaches) && FIT_KINDS[raw.teaches]?.includes(kindName) ? raw.teaches : COMPONENT_TEACHES[raw.kind]
    const teaches = fitting ? { teaches: fitting } : {}
    switch (raw.kind) {
      case 'chapter': {
        const headline = words(raw.headline || raw.title, SCRIPT_LIMITS.title)
        if (!headline) { dropped.push({ what: base.id, why: 'no headline' }); continue }
        steps.push({ ...base, pathStepId: ctx.read, ...(words(raw.kicker, 80) && { kicker: words(raw.kicker, 80) }), headline, ...(sentences(raw.body, SCRIPT_LIMITS.text) && { body: sentences(raw.body, SCRIPT_LIMITS.text) }), hero: { scene: sceneOf(raw.scene), alt: words(raw.alt, 140) || title } })
        break
      }
      case 'exhibit': {
        const shownArtifacts = [...new Set(list(raw.artifactIds).map(String))].map((id) => artifacts.get(id)).filter(Boolean).slice(0, 3)
        if (!shownArtifacts.length) { dropped.push({ what: base.id, why: 'no confirmed source' }); continue }
        const whatChanged = sentences(raw.whatChanged, SCRIPT_LIMITS.text)
        const whyItMattered = sentences(raw.whyItMattered, SCRIPT_LIMITS.text)
        if (!whatChanged || !whyItMattered) { dropped.push({ what: base.id, why: 'missing words' }); continue }
        const quote = quotes.get(String(raw.quoteId || ''))
        const quoteFits = quote && shownArtifacts.some((a) => a.id === quote.artifactId)
        const when = DATE.test(String(raw.when || '')) ? String(raw.when) : shownArtifacts[0].date
        steps.push({
          ...base, pathStepId: readOf(), when, hero: { scene: sceneOf(raw.scene), alt: words(raw.alt, 140) || title },
          artifacts: shownArtifacts.map(shown), whatChanged, whyItMattered,
          ...(quoteFits && { quote: { text: quote.text, by: quote.by, source: quote.source, check: quote.check, verifiedAt: quote.verifiedAt } }),
          ...(words(raw.before, 200) && words(raw.after, 200) && { beforeAfter: { before: words(raw.before, 200), after: words(raw.after, 200) } }),
          // the earlier moments it builds on, by their titles: scriptFrom turns them into threads (buildsOn)
          ...(list(raw.buildsOn).length && { buildsOnTitles: list(raw.buildsOn).map((t) => words(String(t), SCRIPT_LIMITS.title)).filter(Boolean).slice(0, 3) }),
        })
        break
      }
      case 'artifact': {
        const a = artifacts.get(String(raw.artifactId || ''))
        if (!a) { dropped.push({ what: base.id, why: 'no confirmed source' }); continue }
        steps.push({ ...base, artifact: shown(a), reader: 'side', ...(words(raw.summary, SCRIPT_LIMITS.text) && { summary: words(raw.summary, SCRIPT_LIMITS.text) }) })
        break
      }
      case 'video': {
        const v = videos.get(String(raw.videoId || ''))
        if (!v) { dropped.push({ what: base.id, why: 'no confirmed video' }); continue }
        const { id: _vid, ...media } = v
        steps.push({ ...base, media, ...(words(raw.caption, SCRIPT_LIMITS.text) && { caption: words(raw.caption, SCRIPT_LIMITS.text) }) })
        break
      }
      case 'poll': {
        const options = choiceList(raw.options, SCRIPT_LIMITS.options)
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        if (!prompt || options.length < 2) { dropped.push({ what: base.id, why: 'incomplete poll' }); continue }
        steps.push({ ...base, interactionId: base.id, ...teaches, prompt, options })
        break
      }
      case 'confidence': {
        const labels = choiceList(raw.labels, 2)
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        if (!prompt) { dropped.push({ what: base.id, why: 'no prompt' }); continue }
        // played as a spectrum (a marker between its two ends): the native board for where a learner stands, which the
        // gate's fit table names for that (a confidence scale fits no concept there, so it could never pass)
        steps.push({ ...base, kind: 'spectrum', interactionId: base.id, teaches: 'stance', prompt, labels: labels.length === 2 ? labels.map((l) => words(l, 40)) : ['Not sure', 'Very sure'] })
        break
      }
      case 'predict': {
        const choices = choiceList(raw.choices, SCRIPT_LIMITS.choices)
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        const reveal = sentences(raw.reveal, SCRIPT_LIMITS.text)
        const answer = typeof raw.answer === 'number' ? choices[raw.answer] : choices.find((c) => c.toLowerCase() === words(String(raw.answer ?? ''), SCRIPT_LIMITS.option).toLowerCase())
        if (!prompt || choices.length < 2 || !answer || !reveal) { dropped.push({ what: base.id, why: 'incomplete prediction' }); continue }
        const cites = cite(raw.citeIds)
        steps.push({ ...base, interactionId: base.id, ...teaches, prompt, choices, answer, reveal, ...(cites.length && { cites }) })
        break
      }
      case 'check': {
        const made = questionOf(raw.question, cite)
        if (!made) { dropped.push({ what: base.id, why: 'incomplete question' }); continue }
        // a one-question check's concept is the step's (the agent may name it on the step or on its question)
        const { teaches: onQuestion, ...question } = made.question
        const concept = teaches.teaches || onQuestion
        steps.push({ ...base, title: words(raw.title || made.question.prompt, SCRIPT_LIMITS.title), interactionId: base.id, ...(concept && { teaches: concept }), question, ...(made.cites.length && { cites: made.cites }) })
        break
      }
      case 'reflect': {
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        if (!prompt) { dropped.push({ what: base.id, why: 'no prompt' }); continue }
        steps.push({ ...base, interactionId: base.id, ...teaches, prompt, maxChars: 600 })
        break
      }
      case 'timeline': case 'estimate': case 'spectrum': case 'rank': case 'tree': case 'pipeline': {
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        const fields = prompt ? round2Of(raw.kind, raw) : null
        if (!fields) { dropped.push({ what: base.id, why: `incomplete ${raw.kind}` }); continue }
        // a kind picked for its concept (FIT): the agent's concept when that kind teaches it, else the kind's own
        const concept = teaches.teaches && FIT_KINDS[teaches.teaches]?.includes(raw.kind) ? teaches.teaches : KIND_TEACHES[raw.kind]
        const truth = raw.kind !== 'spectrum' && !(raw.kind === 'rank' && !fields.answer)
        const cites = truth ? cite(raw.citeIds) : []
        steps.push({ ...base, title: words(raw.title || prompt, SCRIPT_LIMITS.title), interactionId: base.id, teaches: concept, prompt, ...fields, ...(cites.length && { cites }) })
        break
      }
      default:
        break
    }
  }
  return { steps, dropped }
}

/** A step's journey as the agent wrote it, kept to preset names within the limits; null when nothing is left. */
export function journeyOf(raw) {
  if (!plain(raw)) return null
  const keep = (part, max) => list(raw[part]).filter((name) => typeof name === 'string' && Object.hasOwn(JOURNEY_PRESETS, name) && !(part === 'before' && name === 'reveal-in-context')).slice(0, max)
  const before = keep('before', JOURNEY_LIMITS.before), after = keep('after', JOURNEY_LIMITS.after)
  return before.length || after.length ? { ...(before.length && { before }), ...(after.length && { after }) } : null
}

/** A section's knowledge check: an eraCheck step whose questions stay with the draft (finalScript turns them into the check). */
/**
 * A section check's questions in an order with no more than RUN_MAX of one kind in a row (course-quality.mjs
 * interaction-runs), counting the interactions just before the check (before: their kinds, last one last). The
 * questions stay as written; only their order changes, and only when the written order has such a run: the first
 * order (closest to the written one) without one, or the written order when none exists. Pure. → questions
 */
export function spreadQuestionRuns(questions, before = []) {
  const kindOf = (q) => questionKindOf(q?.type) || String(q?.type || '')
  const runs = (order) => {
    let count = 0
    let run = 0
    let last = null
    for (const kind of [...before.slice(-RUN_MAX), ...order.map((i) => kindOf(questions[i]))]) {
      run = kind === last ? run + 1 : 1
      last = kind
      if (run === RUN_MAX + 1) count += 1
    }
    return count
  }
  const written = questions.map((_, i) => i)
  if (questions.length < 2 || questions.length > 6 || !runs(written)) return questions
  const best = { order: written, runs: runs(written) }
  const walk = (order, left) => {
    if (!best.runs) return
    if (!left.length) {
      const n = runs(order)
      if (n < best.runs) { best.order = order; best.runs = n }
      return
    }
    for (const i of left) walk([...order, i], left.filter((j) => j !== i))
  }
  walk([], written)
  return best.order.map((i) => questions[i])
}

/** The rubric passes the gate's bar (course-quality.mjs: every score rubricMin or more, an average of rubricMean or more). */
export function rubricPasses(rubric) {
  const values = RUBRIC_KEYS.map((key) => rubric?.scores?.[key])
  if (!values.every(Number.isFinite)) return false
  return values.every((v) => v >= QUALITY_LIMITS.rubricMin) && values.reduce((a, b) => a + b, 0) / values.length >= QUALITY_LIMITS.rubricMean
}

/**
 * The self-review keeps a rewrite over the course before it: fewer of the gate's items failing, the review's own bar
 * counted as one of them (a rewrite that mends a shape item but drops the review under the bar is no better, and one
 * that keeps a passing review is not traded for one that fails it), then a review at least as good (a tie keeps the
 * rewrite). tried, best: { gaps (the failing shape items), rubric }. Pure. → boolean
 */
export function rewriteWins(tried, best) {
  const failing = ({ gaps, rubric }) => list(gaps).length + (rubricPasses(rubric) ? 0 : 1)
  const a = failing(tried)
  const b = failing(best)
  return a < b || (a === b && (tried.rubric?.mean ?? 0) >= (best.rubric?.mean ?? 0))
}

export function eraCheckStep(raw, ctx) {
  const artifacts = new Map(list(ctx.sources?.artifacts).map((a) => [a.id, a]))
  const cite = (ids) => [...new Set(list(ids).map((id) => artifacts.get(String(id))?.url).filter(Boolean))].slice(0, 4)
  const written = list(raw?.questions).map((q) => questionOf(q, cite, { group: true })).filter(Boolean).slice(0, PUBLIC_BUILD_LIMITS.eraQuestions[1])
    .map(({ question, cites }) => ({ ...question, ...(cites.length && { cites }) }))
  // no run of one kind longer than the gate allows, the section's own interactions just before the check counted
  const questions = spreadQuestionRuns(written, list(ctx.before))
  if (!questions.length) return null
  return { id: `${ctx.part}-check`, kind: 'eraCheck', era: ctx.eraId, title: 'Check what you learned', pathStepId: ctx.check, questions }
}

/** The disclaimer chapter a sensitive course opens with (course-policy.mjs DISCLAIMER_TEXT, word for word). */
export function disclaimerChapter(kinds) {
  const texts = SENSITIVE_KINDS.filter((kind) => kinds.includes(kind)).map((kind) => DISCLAIMER_TEXT[kind])
  if (!texts.length) return null
  return { id: 'overview-disclaimer', kind: 'chapter', era: 'opening', title: 'Before you start', pathStepId: 'overview', kicker: 'Please note', headline: 'Before you start', body: texts.join(' ').slice(0, SCRIPT_LIMITS.text), hero: { scene: 'learning', alt: 'Books stacked under a lamp' } }
}

/**
 * The draft as parts the author keeps, discards or revises: the overview, each section, the finale.
 * → { title, summary, badgeName, parts: [{ sectionId, kind, title, era, steps }], dropped }
 */
export function partsFromDraft(input, { sources, sensitive = [] }) {
  const dropped = []
  const parts = []
  const overview = partSteps(input?.overview?.steps, { sources, eraId: 'opening', part: 'overview', read: 'overview' })
  dropped.push(...overview.dropped)
  const disclaimer = disclaimerChapter(sensitive)
  if (disclaimer || overview.steps.length) parts.push({ sectionId: 'overview', kind: 'overview', title: 'Overview', era: { id: 'opening', title: words(input?.title, SCRIPT_LIMITS.title) || 'The course', span: '', palette: { ...ERA_PALETTES.opening } }, steps: [...(disclaimer ? [disclaimer] : []), ...overview.steps] })
  list(input?.sections).slice(0, PUBLIC_BUILD_LIMITS.sections[1]).forEach((raw, i) => {
    if (!plain(raw)) return
    const sectionId = `s${i + 1}`
    const ctx = { sources, eraId: sectionId, part: sectionId, read: `${sectionId}-read`, check: `${sectionId}-check` }
    const made = partSteps(raw.steps, ctx)
    dropped.push(...made.dropped.map((d) => ({ ...d, section: sectionId })))
    const check = eraCheckStep(raw.check, { ...ctx, before: made.steps.map((step) => interactionKindOf(step)).filter(Boolean) })
    // the section's title and span are drawn on its slates (the door, every kicker): bare web names cut there too
    const hosts = sourceHosts(sources)
    const title = words(scrubBareHosts(words(raw.title, SCRIPT_LIMITS.title), hosts), SCRIPT_LIMITS.title) || `Part ${i + 1}`
    parts.push({ sectionId, kind: 'section', title, era: { id: sectionId, title, span: words(scrubBareHosts(words(raw.span, 60), hosts), 60), palette: sectionPalette(raw.palette, raw.colors, i) }, steps: [...made.steps, ...(check ? [check] : [])] })
  })
  const headline = words(input?.finale?.headline, SCRIPT_LIMITS.title) || 'What you now know'
  parts.push({ sectionId: 'finale', kind: 'finale', title: 'Finale', era: null, steps: [{ id: 'finale', kind: 'finale', era: 'opening', title: headline, headline, ...(words(input?.finale?.body, SCRIPT_LIMITS.text) && { body: words(input.finale.body, SCRIPT_LIMITS.text) }) }] })
  return { title: words(input?.title, SCRIPT_LIMITS.title) || 'A short course', summary: words(input?.summary, 300), badgeName: words(input?.badgeName, 80), parts, dropped }
}

/**
 * The script from the parts it holds (a discarded section left out), every cite pointing at an artifact the script
 * still shows, and cleanScript over all of it: no address that is not a confirmed source survives.
 * → { script, path, dropped }
 */
export function scriptFrom(parts, { sources, sensitive = [] }) {
  const opening = parts.find((p) => p.kind === 'overview')?.era || { id: 'opening', title: 'The course', span: '', palette: { ...ERA_PALETTES.opening } }
  const eras = [opening, ...parts.filter((p) => p.kind === 'section').map((p) => p.era)]
  const steps = parts.flatMap((p) => p.steps.map((s) => structuredClone(s)))
  // an exhibit's buildsOn, written as earlier exhibits' titles: the ids of those exhibits (a title not found is dropped)
  const exhibitTitles = new Map()
  for (const step of steps) {
    if (step.kind !== 'exhibit') continue
    const ids = list(step.buildsOnTitles).map((t) => exhibitTitles.get(String(t).trim().toLowerCase())).filter(Boolean)
    delete step.buildsOnTitles
    if (ids.length) step.buildsOn = [...new Set(ids)].map((id) => ({ id }))
    exhibitTitles.set(String(step.title || '').trim().toLowerCase(), step.id)
  }
  // a sensitive course always opens with its disclaimer: discarding the overview leaves it standing
  const disclaimer = disclaimerChapter(sensitive)
  if (disclaimer && !steps.some((s) => s.id === disclaimer.id)) steps.unshift(disclaimer)
  const shownUrls = new Set(artifactUrls({ steps }))
  for (const step of steps) {
    const section = parts.find((p) => p.steps.some((s) => s.id === step.id))
    const fallback = artifactUrls({ steps: (section?.steps || []).filter((s) => s.kind === 'exhibit' || s.kind === 'artifact') }).slice(0, 2)
    const fix = (holder) => {
      if (!Array.isArray(holder.cites)) return
      const kept = holder.cites.filter((url) => shownUrls.has(urlKey(url)))
      if (kept.length) holder.cites = kept
      else if (fallback.length) holder.cites = fallback
      else delete holder.cites
    }
    // every step that holds a truth names its sources (a public course's gate: validateScript requireCites)
    if (step.kind === 'predict' || step.kind === 'check' || (ROUND2_DRAFTED.includes(step.kind) && holdsTruth(step))) {
      if (!Array.isArray(step.cites) && fallback.length) step.cites = fallback
      fix(step)
    }
    if (step.kind === 'eraCheck') for (const q of step.questions || []) { if (!Array.isArray(q.cites) && fallback.length) q.cites = fallback; fix(q) }
  }
  // camera: 2: every public course is a guided journey across its slate (course-journey.mjs defaults, the canvas items)
  const cleaned = cleanScript({ v: SCRIPT_VERSION, camera: 2, eras, steps }, verifiedOf(sources))
  // every path step the script plays: the overview and each section's reading as read steps, each section's check
  const path = []
  const seen = new Set()
  for (const step of cleaned.script.steps) {
    const id = step.pathStepId
    if (!id || seen.has(id)) continue
    seen.add(id)
    path.push({ stepId: id, kind: step.kind === 'eraCheck' ? 'check' : 'read' })
  }
  return { script: cleaned.script, path, dropped: cleaned.dropped }
}

// A web name written without https:// or www. (cleanScript catches those), as spam is: "cheap-pills.shop",
// "bit.ly/x". Lowercase endings only, so ASP.NET and Node.js stay; an email address goes whole.
const BARE_HOST = /(^|[^\w@./-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|co|ai|app|dev|info|biz|me|ly|gg|tv|xyz|shop|store|site|online|top|club|link|click|live|pro|cc|ws|to|us|uk|ru|cn|de|fr|in|ca|au|eu|gl|page|blog|news|tech|space|website|vip|win|bet|casino|loan|money)(?![\w.-]*[\w-])(?:\/[^\s<>"'()]*)?)/gi
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const HOLDS_SOURCE = new Set(['id', 'kind', 'era', 'pathStepId', 'interactionId', 'url', 'source', 'image', 'cites', 'artifact', 'artifacts', 'media', 'quote', 'credits', 'scene'])
/** Text with every bare web name not of a confirmed source cut to its first word, and every email address cut. */
export function scrubBareHosts(value, allowed = new Set()) {
  if (typeof value === 'string') {
    return value.replace(EMAIL, '').replace(BARE_HOST, (found, lead, host) => {
      const name = host.split('/')[0].toLowerCase().replace(/^www\./, '')
      if (/[A-Z]/.test(host.split('/')[0].split('.').pop())) return found
      if ([...allowed].some((ok) => name === ok || name.endsWith('.' + ok))) return found
      return lead + host.split('.')[0]
    }).replace(/[ \t]{2,}/g, ' ')
  }
  if (Array.isArray(value)) return value.map((item) => scrubBareHosts(item, allowed))
  if (plain(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, HOLDS_SOURCE.has(key) ? item : scrubBareHosts(item, allowed)]))
  return value
}
const sourceHosts = (sources) => new Set(verifiedOf(sources).map((v) => { try { return new URL(String(v.url)).hostname.toLowerCase().replace(/^www\./, '') } catch { return '' } }).filter(Boolean))

/**
 * Steps with every address that is not a confirmed source cut out (cleanScript), and every bare web name or email
 * address that is not one cut too, as the author will see them.
 */
export function cleanSteps(steps, sources) {
  return scrubBareHosts(cleanScript({ v: SCRIPT_VERSION, eras: [], steps }, verifiedOf(sources)).script.steps, sourceHosts(sources))
}
const verifiedOf = (sources) => [...list(sources?.artifacts), ...list(sources?.videos), ...list(sources?.quotes).map((q) => ({ url: q.source }))]

/**
 * All learner-visible words of a part or script, for the policy: the steps' words (courseText), the section checks'
 * questions, a confidence board's two ends, every picture's alt text, the explanation a check releases after the
 * answer, and the section titles and spans the slates draw (eras).
 */
const visibleText = (steps, eras = []) => [
  courseText({ steps }),
  ...steps.flatMap((s) => [
    ...(s.kind === 'eraCheck' ? (s.questions || []).flatMap((q) => [q.prompt, ...(q.choices || []), q.explain || '']) : []),
    ...list(s.labels).map(String), s.hero?.alt || '', s.question?.explain || '',
  ]),
  ...list(eras).flatMap((e) => [e?.title || '', e?.span || '']),
].join(' ')

/** Whether a badge name passes the badge rules (the course title or a short form of it, claiming no authority). */
const badgeNameFits = (title, badgeName) => !checkBadge({ title, badgeName, issuer: 'the author' }).problems.some((p) => p.field === 'badgeName')
/** The course title cut to a badge name: whole words only, so it stays a short form of the title. */
const badgeFromTitle = (title) => (title.length <= BADGE_NAME_MAX ? title : title.slice(0, BADGE_NAME_MAX + 1).replace(/\s+\S*$/, '').trim())
const claimsAuthority = (text) => claimedAuthority(text, { brands: [] }).length > 0
const asTitle = (topic) => words(topic, SCRIPT_LIMITS.title).replace(/^./, (c) => c.toUpperCase())

/** The eraCheck questions moved out of the script: the published script never carries them (nor their answers). */
export function splitEraChecks(script) {
  const checks = {}
  const steps = (script?.steps || []).map((step) => {
    if (step.kind !== 'eraCheck') return step
    const { questions = [], ...rest } = step
    checks[step.pathStepId] = { questions: structuredClone(questions) }
    return rest
  })
  return { script: { ...script, steps }, checks }
}

/**
 * The course as slates: the one course compiler (course-compile.mjs compileCourse), fed the script without its section
 * questions and the path with them, as a library course's version holds the two. A draft is only ever played this way
 * (learn mode in the presenter, under the CourseBar). → { ok, compiled?, problems }
 */
export function compileDraft(script, path, { courseId = '' } = {}) {
  const { script: played, checks } = splitEraChecks(script)
  const withQuestions = list(path).map((step) => (step.kind === 'check' && checks[step.stepId] ? { ...step, questions: structuredClone(checks[step.stepId].questions) } : { ...step }))
  try {
    return { ok: true, compiled: compileCourse({ ...played, ...(courseId && { courseId }) }, { path: withQuestions }), problems: [] }
  } catch (error) {
    const problems = list(error?.problems).length ? error.problems : [{ code: 'compile', message: String(error?.message || error).replace(/^compileCourse:\s*/, '') }]
    return { ok: false, compiled: null, problems }
  }
}

/** What the author is told about the slates (counts only: preview() hands over the slates themselves). */
export function slatesSummary(result) {
  if (!result?.ok) return { ok: false, problems: list(result?.problems).map((p) => ({ code: p.code || 'compile', message: String(p.message || '') })).slice(0, 12) }
  const { slates, tour, stats } = result.compiled
  return {
    ok: true, slates: slates.length, stops: tour.steps.length, boards: slates.reduce((n, s) => n + s.boards.length, 0),
    split: stats.split, gates: tour.steps.filter((t) => t.gate).length,
  }
}

const previewId = (draftId) => `draft-${String(draftId).toLowerCase()}`

// ---- the length budget: a change keeps the course inside the length the author picked ------------------------------

/**
 * What goes first when a course runs past its length, cheapest loss first: a section check's questions past the least
 * it needs, then reflections, videos, side readings, chapters after a part's first, polls and predictions past the
 * least the course needs, quiz questions, and last an exhibit past the least the course needs.
 */
const CUT_ORDER = Object.freeze(['questions', 'reflect', 'video', 'artifact', 'chapter', 'confidence', 'poll', 'predict', 'check', 'exhibit'])

/** The column steps trimColumns may take out, first to last: a one-answer check, then a confidence check, a poll, a prediction. */
const COLUMN_TRIM_ORDER = Object.freeze(['check', 'confidence', 'poll', 'predict'])
/**
 * A course whose column boards are just over the gate's share (course-quality.mjs column-share: polls, scales,
 * predictions, one-answer checks) loses one standalone column step at a time (two at most), a one-answer check first
 * and the latest in the course first, and only when taking it out leaves no other gate item failing that passed
 * before (steps, engagement, time, variety, runs...) and the course still compiles. Kept only when the share then
 * passes; otherwise the course comes back as it was. Section questions are never taken out. The gate then reads the
 * course as it is: nothing is hidden from it. Pure.
 *   parts  [{ sectionId, kind, steps, ... }] as scriptFrom reads them
 * → { parts, removed: [{ sectionId, stepId, kind }] }
 */
export function trimColumns(parts, { sources, sensitive = [], minutes, now = Date.now() } = {}) {
  const failingOf = (candidate) => {
    try {
      const made = scriptFrom(candidate, { sources, sensitive })
      // a course the compiler cannot draw is no candidate
      if (!compileDraft(made.script, made.path).ok) return null
      const { items } = courseQuality({ script: made.script, minutes, sensitive, producerKinds: BUILDER_KINDS, now })
      return new Set(items.filter((item) => !item.pass && item.severity === 'error' && item.id !== 'rubric').map((item) => item.id))
    } catch {
      return null
    }
  }
  let current = list(parts)
  let failing = failingOf(current)
  const removed = []
  for (let round = 0; round < 2 && failing?.has('column-share'); round += 1) {
    const options = []
    current.forEach((part, pi) => part.steps.forEach((step, si) => {
      const order = COLUMN_TRIM_ORDER.indexOf(step.kind)
      if (order >= 0) options.push({ pi, si, order })
    }))
    options.sort((a, b) => a.order - b.order || b.pi - a.pi || b.si - a.si)
    let taken = null
    const was = failing
    for (const option of options) {
      const candidate = current.map((part, pi) => (pi === option.pi ? { ...part, steps: part.steps.filter((_, si) => si !== option.si) } : part))
      const after = failingOf(candidate)
      if (!after || [...after].some((id) => !was.has(id))) continue
      taken = { candidate, after, step: current[option.pi].steps[option.si], sectionId: current[option.pi].sectionId }
      break
    }
    if (!taken) break
    removed.push({ sectionId: taken.sectionId, stepId: taken.step.id, kind: taken.step.kind })
    current = taken.candidate
    failing = taken.after
  }
  // only a trim that brings the share under the cap is kept: a course far over it keeps its steps for the self-review
  if (!removed.length || failing?.has('column-share')) return { parts: list(parts), removed: [] }
  return { parts: current, removed }
}

/**
 * The course's parts with the named parts trimmed until the whole course fits its length's most minutes
 * (course-quality.mjs lengthBudget: the 'time' item's upper bound), never below what the length needs: its least
 * steps, exhibits (and an exhibit in every section that has one), polls/predictions and section-check questions.
 * A course already inside its length comes back as it was. Pure.
 *   parts    [{ sectionId, kind, steps, ... }] as scriptFrom reads them (a discarded part left out)
 *   trim     the sectionIds that may lose steps (default: every section)
 * → { parts, removed: [{ sectionId, stepId, kind }], minutes, most, fits }
 */
export function fitToLength(parts, { minutes, trim = null } = {}) {
  const budget = lengthBudget(minutes)
  const out = list(parts).map((p) => ({ ...p, steps: structuredClone(list(p.steps)) }))
  const all = () => out.flatMap((p) => p.steps)
  const estimate = () => estimateMinutes({ steps: all() })
  if (!budget) return { parts: out, removed: [], minutes: estimate(), most: null, fits: true }
  const removed = []
  const may = (p) => (trim ? trim.includes(p.sectionId) : p.kind === 'section') && p.kind !== 'finale'
  const count = (kinds) => all().filter((s) => kinds.includes(s.kind)).length
  const partSeconds = (p) => estimateMinutes({ steps: p.steps })
  // one cut, or null when nothing more can go without breaking what the length needs
  const nextCut = () => {
    const targets = out.filter(may).sort((a, b) => partSeconds(b) - partSeconds(a))
    for (const rule of CUT_ORDER) {
      for (const part of targets) {
        const teaching = part.steps.filter((s) => s.kind !== 'eraCheck' && s.id !== 'overview-disclaimer')
        for (let i = part.steps.length - 1; i >= 0; i -= 1) {
          const step = part.steps[i]
          if (rule === 'questions') {
            if (step.kind === 'eraCheck' && list(step.questions).length > budget.eraCheckQuestions) return { part, i, question: true }
            continue
          }
          if (step.kind !== rule || step.id === 'overview-disclaimer') continue
          if (all().length - 1 < budget.steps || teaching.length <= 1) continue
          if (rule === 'chapter' && part.steps.findIndex((s) => s.kind === 'chapter' && s.id !== 'overview-disclaimer') === i) continue
          if (ENGAGEMENT_KINDS.includes(rule) && count(ENGAGEMENT_KINDS) - 1 < budget.engagement) continue
          if (rule === 'exhibit' && (count(['exhibit']) - 1 < budget.exhibits || part.steps.filter((s) => s.kind === 'exhibit').length <= 1)) continue
          return { part, i }
        }
      }
    }
    return null
  }
  while (estimate() > budget.most) {
    const cut = nextCut()
    if (!cut) break
    const step = cut.part.steps[cut.i]
    if (cut.question) {
      step.questions = step.questions.slice(0, -1)
      removed.push({ sectionId: cut.part.sectionId, stepId: step.id, kind: 'question' })
    } else {
      cut.part.steps.splice(cut.i, 1)
      removed.push({ sectionId: cut.part.sectionId, stepId: step.id, kind: step.kind })
    }
  }
  const now = estimate()
  return { parts: out, removed, minutes: now, most: budget.most, fits: now <= budget.most }
}

// ---- what publish reads (u07 + u11), the checklist (u07), the preview's answers (u07) ----------------------------

/** The audience chip as the library's course level. */
export const LEVEL_OF = Object.freeze({ new: 'intro', some: 'core', deep: 'advanced' })
const PASS_MARK = 75
const HEX6 = /^#[0-9a-fA-F]{6}$/

export const PUBLISH_PASS_MARK = PASS_MARK

/**
 * finalScript's course as the course pack entry courses.publish reads from the draft (public-publish.mjs: draft.entry;
 * forPublish writes it): the library entry (title, summary, description, course, steps) and the script without the
 * section questions (the answers stay: the pack keeps them apart). The steps are the path the slates play: each reading
 * titled from the script, an exhibit's reading with its date and one fact per source shown, each section check with its
 * questions. The level is the library's (COURSE_LEVELS: intro, core, advanced). Pure.
 */
export function publishEntry(final) {
  const all = list(final.script?.steps)
  const { script } = splitEraChecks(final.script)
  const eraOf = new Map(all.filter((s) => s.pathStepId).map((s) => [s.pathStepId, s.era]))
  const titleOf = (stepId) => words((all.find((s) => s.pathStepId === stepId && s.kind !== 'eraCheck' && s.title) || {}).title || '', SCRIPT_LIMITS.title)
  // a reading with no exhibit (the overview, a section's opening chapter) is its chapters' words on the version's slate
  const notesOf = (stepId) => (all.some((s) => s.pathStepId === stepId && s.kind === 'exhibit') ? []
    : all.filter((s) => s.pathStepId === stepId && s.kind === 'chapter').flatMap((s) => [s.headline, s.body]).filter(Boolean).map((t) => words(t, SCRIPT_LIMITS.text)).slice(0, 8))
  const accent = (list(final.script?.eras).find((e) => e.id !== 'opening') || list(final.script?.eras)[0] || {}).palette?.accent
  const title = words(final.title || all.find((s) => s.kind === 'chapter')?.headline || 'A course', SCRIPT_LIMITS.title)
  const summary = words(final.summary || '', SCRIPT_LIMITS.text)
  // an exhibit's reading as the library's version keeps it: its date, a short line and one fact per source shown
  const readingOf = (stepId) => {
    const exhibit = all.find((s) => s.pathStepId === stepId && s.kind === 'exhibit')
    if (!exhibit) return { stepId, kind: 'read', era: eraOf.get(stepId) || null, title: titleOf(stepId) || title, ...(notesOf(stepId).length && { notes: notesOf(stepId) }) }
    return {
      stepId, kind: 'read', era: exhibit.era, title: exhibit.title, when: exhibit.when, short: exhibit.whatChanged,
      // one fact per source: what that source was checked to say (its check), not the exhibit's line repeated
      facts: list(exhibit.artifacts).map((a, i) => ({ id: `${stepId}-f${i + 1}`, text: `${a.title}: ${a.check || exhibit.whatChanged}`.slice(0, 400), source: a.url })),
      after: [exhibit.whyItMattered],
    }
  }
  const steps = list(final.path).map((p) => (p.kind === 'check'
    ? { stepId: p.stepId, kind: 'check', era: eraOf.get(p.stepId) || null, title: titleOf(p.stepId) || 'Section check', passMark: PASS_MARK, questions: structuredClone(final.checks?.[p.stepId]?.questions || []) }
    : readingOf(p.stepId)))
  return {
    title,
    summary,
    description: summary,
    course: {
      title, summary, level: LEVEL_OF[final.audience] || 'intro', minutes: final.minutes ?? null, completion: { passMark: PASS_MARK },
      badge: { name: words(final.badgeName || title, BADGE_NAME_MAX), color: HEX6.test(accent || '') ? accent : '#5b3fd6', criteria: 'Finished every part of the course and passed each section check.' },
      recertMonths: 0,
    },
    steps,
    script,
  }
}

// A step id or a path stop's: overview-2, s1-3, s2-check, s1-read-2, finale, and a revision's steps (s1r1-3, overviewr2-1:
// revise numbers its part `${sectionId}r${n}`)
const STEP_OF_SECTION = /^(overview|finale|s[1-4])(?:r\d+)?(?:-|$)/
/** The section a script step belongs to, from its id. */
const sectionOfStep = (stepId) => (typeof stepId === 'string' ? STEP_OF_SECTION.exec(stepId)?.[1] || null : null)
/** The first section an item's words name: a step id (schema, cites, links) or a section's title (era checks). */
function sectionNamed(detail, sections) {
  const text = String(detail || '')
  for (const token of text.match(/[A-Za-z0-9][A-Za-z0-9-]*/g) || []) {
    const id = sectionOfStep(token)
    if (id) return id
  }
  const titled = sections.filter((s) => s.title && text.includes(s.title)).sort((a, b) => b.title.length - a.title.length)[0]
  return titled?.sectionId || null
}

/**
 * The quality checklist the builder page shows (course-quality.mjs, the same gate publish runs, before anyone tries
 * to publish), each failing item with the one thing that fixes it when there is one: revise a named section with the
 * item's own hint, or keep a section that was left out. Items nothing in the builder can fix (sources checked too
 * long ago, a copy of another course, the size) carry no fix: publish says what to do. Publish also compares the
 * course with other public courses, which this list does not.
 *   final     finalScript's output; sections: the draft's sections (sectionId, kind, status, title, advice, step ids)
 * → { ok, items: [{ id, label, pass, severity, detail?, fixHint?, fix?: { action: 'revise'|'keep', sectionId, message? } }] }
 */
export function readinessOf(final, sections, { now = Date.now() } = {}) {
  const result = courseQuality({
    script: final.script, minutes: final.minutes, eraCheckQuestions: final.eraCheckQuestions, sensitive: final.sensitive, rubric: final.rubric, now,
    producerKinds: BUILDER_KINDS, compiled: final.compiled,
  })
  const kept = list(sections).filter((s) => s.status !== 'discarded')
  const bodies = kept.filter((s) => s.kind === 'section')
  const count = (section, kind) => list(section.steps).filter((st) => !kind || st.kind === kind).length
  const by = (pick) => [...bodies].sort(pick)[0]?.sectionId || null
  const fewestExhibits = () => by((a, b) => count(a, 'exhibit') - count(b, 'exhibit'))
  const shortest = () => by((a, b) => count(a) - count(b))
  // the longest section by the time it takes (a video or an exhibit weighs more than a poll), not by its step count
  const longest = () => by((a, b) => estimateMinutes({ steps: list(b.steps) }) - estimateMinutes({ steps: list(a.steps) }))
  const named = (item) => sectionNamed(item.detail, kept)
  // every fix says the length it must stay within: an added exhibit or a deeper section swaps for something, never
  // only adds (the server holds a revision to the length too: fitToLength)
  const budget = lengthBudget(final.minutes)
  const estimate = result.estimateMinutes
  const room = budget ? ` Keep the whole course within ${budget.most} minutes (it is about ${estimate} now): swap out a chapter, reflection or video for it rather than only adding.` : ''
  const revise = (sectionId, item, message = (item.fixHint || item.label) + room) => (sectionId && kept.some((s) => s.sectionId === sectionId) ? { action: 'revise', sectionId, message: words(message, PUBLIC_BUILD_LIMITS.revise) } : null)
  const timeFix = (item) => {
    if (!budget || estimate <= budget.most) return revise(shortest(), item, `${item.fixHint || item.label} Bring the whole course to about ${budget?.minutes ?? ''} minutes (it is about ${estimate} now) with an exhibit or a question.`)
    return revise(longest(), item, `Shorten this section so the whole course takes at most ${budget.most} minutes (it is about ${estimate} now, ${Math.round((estimate - budget.most) * 10) / 10} over): drop reflections, videos and extra chapters, and keep its exhibits and its knowledge check.`)
  }
  const fixFor = (item) => {
    switch (item.id) {
      case 'schema': case 'contrast': case 'exhibit_sources': case 'cites': case 'links': return revise(named(item), item, item.fixHint || item.label)
      case 'steps': return revise(shortest(), item)
      case 'exhibits': return revise(fewestExhibits(), item)
      case 'era_checks': return revise(named(item) || fewestExhibits(), item, item.fixHint || item.label)
      case 'engagement': return revise(bodies[0]?.sectionId, item)
      // the interaction items: the section their detail names (a step id), else the first section. While they are
      // warnings (this builder cannot make the kinds they ask for yet), a revise could not fix them: no Fix this
      case 'interaction-variety': case 'interaction-runs': case 'column-share': case 'interaction-fit': return item.severity === 'error' ? revise(named(item) || bodies[0]?.sectionId, item) : null
      // a course must use the canvas: "Restore the camera journey" on the section a stop named belongs to
      case 'canvas.cuts': case 'canvas.orient': case 'canvas.walk': case 'canvas.detail': case 'canvas.question': case 'canvas.purpose': case 'canvas.restraint':
        return revise(named(item) || bodies[0]?.sectionId, item, `${item.fixHint || item.label} ${item.detail || ''}`.trim())
      case 'time': return timeFix(item)
      case 'rubric': return revise(kept.find((s) => list(s.advice).length)?.sectionId || bodies[0]?.sectionId, item, `${item.fixHint || item.label} Deepen the steps already here rather than adding new ones.${budget ? ` Keep the whole course within ${budget.most} minutes (it is about ${estimate} now).` : ''}`)
      case 'finale': {
        const finale = list(sections).find((s) => s.kind === 'finale')
        return finale?.status === 'discarded' ? { action: 'keep', sectionId: 'finale' } : null
      }
      default: return null
    }
  }
  const items = result.items.map((item) => {
    if (item.pass) return { ...item }
    // sources checked more than a day ago: publish checks every one of them again before anything goes out
    // (public-publish.mjs reverifyScript) and refuses on any it cannot confirm, so a draft older than a day is not
    // held back here with an item nothing on the page can fix
    if (item.id === 'verified') {
      const { fixHint: _publishDoesIt, ...rest } = item
      return { ...rest, severity: 'warn', detail: `${item.detail ? `${item.detail} ` : ''}Publish checks them again first.` }
    }
    const fix = fixFor(item)
    // the course is reviewed again after every change; a review that could not run (agent time spent) says so
    const shown = item.id === 'rubric' && final.rubric?.stale ? { ...item, detail: `${item.detail ? `${item.detail} ` : ''}Scored before your latest change.` } : item
    return fix ? { ...shown, fix } : { ...shown }
  })
  return { ok: items.every((item) => item.pass || item.severity !== 'error'), items }
}


/**
 * A component's board as an agent answers it (courses.build.try without an answer): a reflection's room for words, or
 * each question's chips and the columns they go in, with the columns' labels. The keys are never on a board.
 */
export function boardFor(component) {
  if (component.write) return { write: { maxChars: component.write.maxChars || 600 } }
  const labels = new Map(list(component.model?.lanes).map((lane) => [lane.id, lane.label || lane.title || lane.id]))
  return {
    questions: list(component.model?.quiz?.questions).map((q) => ({
      qid: q.qid, prompt: q.prompt || '', cards: [...list(q.cards)], columns: list(q.lanes).map((id) => ({ id, label: labels.get(id) || id })),
    })),
  }
}

// ---- the builder -------------------------------------------------------------------------------------------------

export function createPublicCourseBuilder({
  drafts, caller, caps, request, search, verifier, readSource = null, grade = null,
  newId, now = () => new Date(),
  // u11: the preview as real private slates (course-publish.mjs createCoursePublisher: publish, removeSlates)
  slatePreview = null, appOrigin = () => '',
  // 'whole': the course in one draft call; 'sections': planned, then drafted section by section (draftBySections)
  draftMode = 'whole',
}) {
  if (!drafts || !caller || !caps || !request || !search || !verifier || !newId) throw new Error('createPublicCourseBuilder: missing dependencies')
  const notFound = () => problem(404, 'not_found', BUILD_WORDS.notFound)

  async function who(principal) {
    const person = await caller(principal)
    if (!person?.userId) throw problem(401, 'unauthorized', 'Sign in, or start as a guest, to build a course.')
    return person
  }
  async function load(principal, draftId) {
    if (typeof draftId !== 'string' || !ID.test(draftId)) throw notFound()
    const person = await who(principal)
    const draft = await drafts.findOne({ _id: draftId })
    if (!draft || draft.userId !== person.userId || new Date(draft.expiresAt) <= now()) throw notFound()
    return { draft, person }
  }
  // one change at a time per draft: the write names the revision it read
  async function save(draft, set, extra = {}) {
    const result = await drafts.updateOne({ _id: draft._id, rev: draft.rev }, { $set: { ...set, rev: draft.rev + 1, updatedAt: now() }, ...extra })
    if (!result.matchedCount) throw problem(409, 'busy', BUILD_WORDS.busy)
    return { ...draft, ...set, rev: draft.rev + 1 }
  }

  // One agent call of this build, on its spending limit. → the model's answer
  const charged = (person, draft, fn) => caps.runCall({ userId: person.userId, build: draft.build }, {}, fn)
  const ask = (person, draft, options, principal) => charged(person, draft, () => request(options, principal))

  async function budgetOf(draft) {
    try {
      const status = await caps.buildStatus({ build: draft.build })
      return { words: status.words, left: status.left, leftMicros: status.leftMicros ?? null, revisionsLeft: status.revisionsLeft ?? null, canGenerate: status.left !== 'none' && !status.busy, ...(status.busy && { busy: true }) }
    } catch {
      return null
    }
  }

  function sectionView(section) {
    const current = section.versions[section.current]
    const pending = section.pending !== null && section.pending !== undefined ? section.versions[section.pending] : null
    const shown = (steps) => splitScript(splitEraChecks({ steps: structuredClone(steps) }).script).script.steps
    return {
      sectionId: section.sectionId, kind: section.kind, title: current.title, status: section.status,
      steps: shown(current.steps),
      questions: current.steps.filter((s) => s.kind === 'eraCheck').reduce((n, s) => n + (s.questions || []).length, 0),
      ...(pending && { pending: { title: pending.title, steps: shown(pending.steps), message: pending.message || '' } }),
      versions: section.versions.length,
      advice: list(section.advice),
    }
  }

  // the checklist (readinessOf) on the draft as it would publish now; a draft that cannot be assembled has none
  function qualityOf(draft) {
    try {
      const sections = list(draft.sections).map((s) => ({ sectionId: s.sectionId, kind: s.kind, status: s.status, title: s.versions?.[s.current]?.title || '', advice: list(s.advice), steps: list(s.versions?.[s.current]?.steps).map((st) => ({ id: st.id, kind: st.kind })) }))
      return readinessOf(assemble(draft), sections, { now: now().getTime() })
    } catch {
      return null
    }
  }

  async function view(draft, { budget = true } = {}) {
    return {
      draftId: draft._id,
      stage: draft.stage,
      ...(draft.stage === 'working' && { working: draft.working, progress: progressOf(draft.working) }),
      topic: draft.topic,
      ...(draft.message && { message: draft.message }),
      ...(draft.failure && { failure: { ...draft.failure } }),
      ...(draft.stage === 'interview' && { chips: chipsFor(draft) }),
      interview: draft.interview ? { ...draft.interview } : null,
      policy: { sensitive: [...(draft.policy?.sensitive || [])], disclaimers: [...(draft.policy?.disclaimers || [])] },
      title: draft.title || null,
      summary: draft.summary || null,
      badgeName: draft.badgeName || null,
      sections: list(draft.sections).map(sectionView),
      sources: draft.sources ? { artifacts: draft.sources.artifacts.length, quotes: draft.sources.quotes.length, videos: draft.sources.videos.length, dropped: draft.droppedSources || 0 } : null,
      sourceList: draft.sources ? sourceListOf(draft.sources) : [],
      rubric: draft.rubric ? { ...draft.rubric, scores: { ...draft.rubric.scores } } : null,
      slates: draft.script ? slatesSummary(compileDraft(draft.script, draft.path, { courseId: previewId(draft._id) })) : null,
      quality: draft.stage === 'ready' && draft.script ? qualityOf(draft) : null,
      budget: budget ? await budgetOf(draft) : null,
      createdAt: new Date(draft.createdAt).toISOString(),
      expiresAt: new Date(draft.expiresAt).toISOString(),
    }
  }

  function chipsFor(draft) {
    const lengths = list(draft.build?.lengths)
    return {
      audience: AUDIENCES.map((id) => ({ id, label: AUDIENCE_WORDS[id] })),
      minutes: lengths.map((m) => ({ id: m, label: `${m} minutes` })),
      angle: { optional: true, maxLength: ANGLE_MAX_CHARS },
      skip: 'Just build it',
    }
  }

  // ---- 1. intake ---------------------------------------------------------------------------------------------------
  async function start(principal, { topic = '', url = '' } = {}) {
    const person = await who(principal)
    const wish = normalizeText(topic, TOPIC_MAX_CHARS + 1)
    // the deterministic policy first: nothing is spent, no build is taken, on a topic it declines
    const first = await classifyTopic(wish)
    if (first.verdict !== 'ok') return { draftId: null, stage: 'declined', message: first.message || DECLINE_COPY.off_task }
    let address = ''
    if (url) {
      try { address = new URL(String(url)).protocol === 'https:' ? new URL(String(url)).href : '' } catch { address = '' }
      if (!address) throw problem(400, 'invalid_request', 'Give the address of a web page, starting with https://.')
      if (!readSource) throw problem(501, 'not_available', 'Reading a site is not available on this server.')
    }
    const id = newId()
    const build = await caps.startBuild({ userId: person.userId, buildId: id, address: principal?.address })
    const at = now()
    const draft = {
      _id: id, userId: person.userId, guest: Boolean(person.guest), topic: wish, ...(address && { url: address }),
      stage: 'working', working: 'scope', build, policy: { verdict: 'ok', sensitive: first.sensitive, disclaimers: first.disclaimers },
      sections: [], rev: 0, createdAt: at, updatedAt: at, expiresAt: new Date(at.getTime() + PUBLIC_BUILD_LIMITS.draftDays * DAY),
    }
    await drafts.insertOne(draft)
    // one cheap call that may make the verdict stricter or add a sensitive kind, never loosen it
    const classifier = async () => {
      const response = await ask(person, draft, scopeRequest({ topic: wish }), principal)
      return readToolInput(response, ['verdict'])
    }
    // a scope call that fails (the model refuses, errors or answers without its tool) leaves the topic unchecked:
    // classifier 'failed', and answer() asks again before any research; nothing is built on an unchecked topic
    const verdict = await classifyTopic(wish, { classifier })
    const policy = { verdict: verdict.verdict, sensitive: verdict.sensitive, disclaimers: verdict.disclaimers, classifier: verdict.classifier }
    const next = verdict.verdict === 'ok'
      ? await save(draft, { stage: 'interview', working: null, policy })
      : await save(draft, { stage: 'declined', working: null, policy, message: verdict.message || DECLINE_COPY.off_task })
    return view(next)
  }

  // ---- 2 to 6. the interview's answers, then research, draft and review -------------------------------------------
  async function answer(principal, { draftId, audience, minutes, angle = '', skip = false } = {}) {
    const { draft, person } = await load(principal, draftId)
    if (draft.stage === 'working' && new Date(draft.updatedAt).getTime() + PUBLIC_BUILD_LIMITS.workingMinutes * 60_000 < now().getTime()) {
      // a build a stopped server left working is open again: drafted (unreviewed), or waiting to be tried again
      await drafts.updateOne({ _id: draft._id, rev: draft.rev }, { $set: { stage: draft.script ? 'ready' : 'failed', working: null, failure: { code: 'stopped', message: BUILD_WORDS.stopped }, rev: draft.rev + 1 } })
      if (draft.script) throw problem(409, 'not_waiting', BUILD_WORDS.needsAnswer)
      return answer(principal, { draftId, audience, minutes, angle, skip })
    }
    if (draft.stage === 'working') throw problem(409, 'builder_busy', BUILD_WORDS.busy)
    if (draft.stage !== 'interview' && !(draft.stage === 'failed' && !draft.script)) throw problem(409, 'not_waiting', BUILD_WORDS.needsAnswer)
    const lengths = list(draft.build?.lengths)
    const pickedMinutes = Number.isInteger(minutes) && lengths.includes(minutes) ? minutes : null
    if (minutes !== undefined && minutes !== null && !pickedMinutes) throw problem(400, 'invalid_request', `Pick a length of ${lengths.join(', ')} minutes.`, { details: { field: 'minutes' } })
    if (audience !== undefined && audience !== null && !AUDIENCES.includes(audience)) throw problem(400, 'invalid_request', 'Pick new, some or deep.', { details: { field: 'audience' } })
    const angleText = skip ? '' : normalizeText(angle, ANGLE_MAX_CHARS + 1)
    if (angleText.length > ANGLE_MAX_CHARS) throw problem(400, 'invalid_request', `Keep the angle to ${ANGLE_MAX_CHARS} characters or fewer.`, { details: { field: 'angle' } })
    let policy = draft.policy
    if (policy?.classifier !== 'ok') {
      // the agent's scope check never answered for this topic (it failed at start, or the server stopped mid-way):
      // it runs now, fail closed. Public courses are built only on topics the agent has checked.
      const verdict = await classifyTopic(draft.topic, { classifier: async () => readToolInput(await ask(person, draft, scopeRequest({ topic: draft.topic }), principal), ['verdict']) })
      if (verdict.verdict !== 'ok') {
        const message = verdict.message || DECLINE_COPY.off_task
        await save(draft, { stage: 'declined', working: null, message, policy: { verdict: verdict.verdict, sensitive: verdict.sensitive, disclaimers: verdict.disclaimers, classifier: verdict.classifier } })
        throw problem(422, 'declined', message)
      }
      if (verdict.classifier !== 'ok') throw problem(503, 'agent_unavailable', BUILD_WORDS.unchecked)
      policy = { verdict: 'ok', sensitive: verdict.sensitive, disclaimers: verdict.disclaimers, classifier: 'ok' }
    }
    if (angleText) {
      const seen = checkText(angleText, { mode: 'message' })
      if (seen.verdict !== 'ok') throw problem(422, 'declined', seen.message || DECLINE_COPY.off_task)
      // the angle steers the research and the draft, so the agent's scope check reads it with the topic: it can
      // decline the pair, or mark it medical, legal or financial (the course then opens with that disclaimer)
      const classifier = async () => readToolInput(await ask(person, draft, scopeRequest({ topic: draft.topic, angle: angleText }), principal), ['verdict'])
      const verdict = await classifyTopic(draft.topic, { angle: angleText, classifier })
      if (verdict.verdict !== 'ok') throw problem(422, 'declined', verdict.message || DECLINE_COPY.off_task)
      // fail closed: an angle the agent could not read is not used
      if (verdict.classifier !== 'ok') throw problem(503, 'agent_unavailable', BUILD_WORDS.uncheckedAngle)
      const kinds = SENSITIVE_KINDS.filter((kind) => [...list(policy?.sensitive), ...list(verdict.sensitive)].includes(kind))
      policy = { ...policy, sensitive: kinds, disclaimers: kinds.map((kind) => DISCLAIMER_TEXT[kind]) }
    }
    // "Just build it" skips what is left of the interview: an audience or a length the person already picked stays
    // (only the angle, which they did not give, is left out)
    const interview = {
      audience: AUDIENCES.includes(audience) ? audience : 'new',
      minutes: pickedMinutes || (lengths.includes(15) ? 15 : lengths[0] || 10),
      angle: angleText, skipped: Boolean(skip),
    }
    let working = await save(draft, { stage: 'working', working: 'research', interview, policy, failure: null, message: null })
    try {
      working = await research(principal, person, working)
      // section by section (draftMode 'sections'), or the whole course in one call: also when a part of the
      // section-parallel draft did not come back (a declined course stays declined)
      let drafted = null
      if (draftMode === 'sections') {
        drafted = await draftBySections(principal, person, working).catch((error) => {
          if (error?.status === 422) throw error
          return null
        })
        if (!drafted) working = (await drafts.findOne({ _id: working._id })) || working
      }
      if (!drafted) drafted = await drafting(principal, person, working)
      working = await reviewing(principal, person, drafted.draft)
      working = await improving(principal, person, working, drafted.input, drafted.outline || null)
      working = await save(working, { stage: 'ready', working: null })
      return view(working)
    } catch (error) {
      const failure = { code: error?.code || 'failed', message: error?.status && error.message ? error.message : BUILD_WORDS.noDraft }
      const fresh = await drafts.findOne({ _id: draft._id })
      // a failed review leaves a usable draft: it is ready, unreviewed
      if (fresh?.script) await drafts.updateOne({ _id: draft._id }, { $set: { stage: 'ready', working: null, failure, rev: (fresh.rev || 0) + 1 } })
      else await drafts.updateOne({ _id: draft._id }, { $set: { stage: 'failed', working: null, failure, rev: (fresh?.rev || 0) + 1 } })
      if (fresh?.script) return view(await drafts.findOne({ _id: draft._id }))
      throw error?.status ? error : problem(502, 'agent_unavailable', BUILD_WORDS.noDraft)
    }
  }

  async function research(principal, person, draft) {
    let source = null
    if (draft.url) {
      const read = await readSource(draft.url, principal)
      if (!read?.ok || !read.text) {
        await save(draft, { url: null })
        throw problem(422, 'source_unreadable', 'Slatebox could not read that site. Answer again to build the course from the topic alone.')
      }
      source = { text: String(read.text).slice(0, 20000), address: read.address || `https://${new URL(draft.url).hostname}/` }
    }
    const { audience, minutes, angle } = draft.interview
    const base = { topic: draft.topic, audience, minutes, angle, source, sensitive: draft.policy?.sensitive || [] }
    // what each research call did (kept on the draft, never shown): a list cut off or missing is seen in the data
    const attempts = []
    const researchOnce = async (retry) => {
      const answered = await charged(person, draft, () => search(researchRequest({ ...base, retry }), principal))
      const candidates = parseCandidates(answered?.text)
      attempts.push({ retry, candidates: candidates.length, incomplete: Boolean(answered?.incomplete), chars: String(answered?.text ?? '').length, ...(answered?.usage && { usage: answered.usage }) })
      return { answered, candidates }
    }
    let { answered, candidates } = await researchOnce(false)
    // an answer with no candidate in it (cut off while thinking, or no list): asked once more, simpler, on the same
    // spending limit, before the build says the topic is thin
    let retried = false
    if (!candidates.length) {
      ({ answered, candidates } = await researchOnce(true))
      retried = true
    }
    let checked = await verifier.verifySources(candidates)
    let sources = confirmedSources(checked)
    // too few held up (pages that would not open, a paywall, a check phrase the page does not hold, no date): asked
    // once more, simpler, on the same spending limit; only addresses not checked already are checked, and what the
    // checker confirms of them joins what it confirmed before. Never when the model searched nothing (no_web_search).
    if (sources.artifacts.length < PUBLIC_BUILD_LIMITS.minArtifacts && !retried && answered?.webSearch !== false) {
      const again = await researchOnce(true).catch((error) => {
        // the build's spending limit has nothing left for it: the build says the topic is thin, as it would have
        if (error?.status === 402) return null
        throw error
      })
      const seen = new Set(candidates.map(candidateUrl).filter(Boolean))
      const fresh = list(again?.candidates).filter((c) => !seen.has(candidateUrl(c)))
      if (fresh.length) {
        const more = await verifier.verifySources(fresh)
        checked = { artifacts: [...list(checked.artifacts), ...list(more.artifacts)], quotes: [...list(checked.quotes), ...list(more.quotes)], videos: [...list(checked.videos), ...list(more.videos)], dropped: [...list(checked.dropped), ...list(more.dropped)] }
        candidates = [...candidates, ...fresh]
        sources = confirmedSources(checked)
      }
    }
    const droppedSources = candidates.length - sources.artifacts.length - sources.videos.length
    if (sources.artifacts.length < PUBLIC_BUILD_LIMITS.minArtifacts) {
      await save(draft, { sources, droppedSources, research: attempts })
      // a model with no web search tried from what it knows; too few held up, so say why instead of blaming the topic
      if (answered?.webSearch === false) throw problem(422, 'no_web_search', BUILD_WORDS.noWebSearch, { details: { webSearch: false, confirmed: sources.artifacts.length } })
      throw problem(422, 'few_sources', BUILD_WORDS.fewSources)
    }
    return save(draft, { sources, droppedSources: Math.max(0, droppedSources), research: attempts, working: 'draft' })
  }

  // The draft (one draft_course_script call), or with improve ({ draft, review }) the self-review's rewrite of it.
  // → { draft (saved, unreviewed), input (what the agent wrote, sources by id: what a rewrite starts from) }
  // given: a course the agent already wrote in the draft tool's shape (section-parallel drafting assembles one from its
  // plan and its sections), made into the draft without another draft call
  async function drafting(principal, person, draft, { improve = null, given = null } = {}) {
    const { audience, minutes, angle } = draft.interview
    const asked = draftRequest({ topic: draft.topic, audience, minutes, angle, sources: draft.sources, sensitive: draft.policy.sensitive, improve })
    const attempt = async () => {
      const input = given || toolFields(readToolInput(await ask(person, draft, asked, principal), ['sections', 'overview']), ['overview', 'sections', 'finale'])
      return { input, made: partsFromDraft(input, { sources: draft.sources, sensitive: draft.policy.sensitive }) }
    }
    // a draft with no usable section (the model ran out of room thinking, or answered without the tool) is asked for
    // once more, on the same spending limit; a second empty one fails as before
    let { input, made } = await attempt()
    if (made.parts.filter((p) => p.kind === 'section').length < 1 && !given) ({ input, made } = await attempt())
    if (made.parts.filter((p) => p.kind === 'section').length < 1) throw problem(502, 'agent_unavailable', BUILD_WORDS.noDraft)
    // the agent's words pass the policy too: a part that would teach what the policy blocks never reaches the author
    const checked = made.parts.map((part) => ({ ...part, steps: cleanSteps(part.steps, draft.sources) }))
      .filter((part) => checkText(visibleText(part.steps, part.kind === 'section' ? [part.era] : []), { mode: 'content' }).verdict === 'ok')
    if (!checked.some((p) => p.kind === 'section')) throw problem(422, 'declined', DECLINE_COPY.blocked)
    // a draft that runs past its length is trimmed back, cheapest steps first, never below what the length needs
    const fitted = fitToLength(checked, { minutes })
    // an interaction the course compiler cannot draw (a choice too long for its board, a piece it cannot place) goes,
    // not the whole draft: the gate then says what is missing and the self-review or the author puts it back
    const drawable = repairToCompile(fitted.removed.length ? fitted.parts : checked, { sources: draft.sources, sensitive: draft.policy.sensitive }).parts
    // columns just over the gate's share: a standalone column step goes when nothing else then fails (trimColumns)
    const parts = trimColumns(drawable, { sources: draft.sources, sensitive: draft.policy.sensitive, minutes, now: now().getTime() }).parts
    // and so do the course's title, summary and badge name, which the catalog and the badge show
    if (checkText([made.title, made.summary, made.badgeName].join(' '), { mode: 'content' }).verdict !== 'ok') throw problem(422, 'declined', DECLINE_COPY.blocked)
    const at = now().toISOString()
    const sections = parts.map((part) => ({
      sectionId: part.sectionId, kind: part.kind, status: 'proposed', current: 0, pending: null, advice: [],
      era: part.era, versions: [{ title: part.title, steps: part.steps, by: 'draft', at }],
    }))
    const final = scriptFrom(sections.map(partOf), { sources: draft.sources, sensitive: draft.policy.sensitive })
    // the draft is only ever played as slates: one the compiler cannot make into slates never reaches the author
    const compiled = compileDraft(final.script, final.path, { courseId: previewId(draft._id) })
    if (!compiled.ok) throw problem(502, 'agent_unavailable', BUILD_WORDS.noDraft, { details: { problems: compiled.problems.slice(0, 6) } })
    const hosts = sourceHosts(draft.sources)
    // no tool renames the course, so what the agent names it must publish: a title that claims an authority
    // (official, accredited, Slatebox) falls back to the topic, and a badge name that is not the title or a short
    // form of it (or names a brand) becomes the title (course-policy.mjs checkBadge, which publish runs too)
    let title = scrubBareHosts(made.title, hosts)
    if (claimsAuthority(title)) title = asTitle(scrubBareHosts(draft.topic, hosts))
    if (!title || claimsAuthority(title)) throw problem(422, 'declined', BUILD_WORDS.authority)
    let badgeName = scrubBareHosts(made.badgeName, hosts)
    if (!badgeNameFits(title, badgeName)) badgeName = badgeFromTitle(title)
    // a fresh draft is unreviewed: a review of an earlier draft never stands for it
    const saved = await save(draft, { title, summary: scrubBareHosts(made.summary, hosts), badgeName, sections, script: final.script, path: final.path, droppedSteps: made.dropped.length, rubric: null, working: improve ? 'improve' : 'review' })
    return { draft: saved, input }
  }

  // ---- section-parallel drafting (draftMode 'sections') ---------------------------------------------------------------
  // The plan first (one outline_course call: what each section teaches, with its facts and sources, its interactions and
  // what its check tests, inside the length's counts), then every section written at once in its own call with its own
  // thinking and the full pages of its sources, then assembled into the draft tool's shape. Before the quality review,
  // each section is checked (code's sectionLint and one cheap check_course_section call each) and a section marked down
  // is written once more with those findings; the rewrite stays only when the gate's own shape items do not get worse.
  // After the review, the self-review rewrites only the sections its findings name. Any part that does not come back
  // falls back to the whole-course draft. Every call is on the build's spending limit like the rest.
  const SECTION_CHECK_BAR = 4
  async function outlining(principal, person, draft) {
    const { audience, minutes, angle } = draft.interview
    const asked = outlineRequest({ topic: draft.topic, audience, minutes, angle, sources: draft.sources, sensitive: draft.policy.sensitive })
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const got = toolFields(readToolInput(await ask(person, draft, asked, principal), ['sections', 'overview']), ['overview', 'sections', 'finale'])
      const sections = list(got.sections).filter((s) => plain(s) && list(s.ideas).length).slice(0, PUBLIC_BUILD_LIMITS.sections[1])
      if (sections.length >= PUBLIC_BUILD_LIMITS.sections[0]) return { ...got, sections }
    }
    return null
  }
  async function writeSection(principal, person, draft, outline, index, fix = null) {
    const { audience, minutes } = draft.interview
    const asked = sectionRequest({ topic: draft.topic, audience, minutes, sources: draft.sources, sensitive: draft.policy.sensitive, outline, index, fix })
    const planned = outline.sections[index]
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const got = toolFields(readToolInput(await ask(person, draft, asked, principal), ['steps', 'check']), ['steps', 'check'])
      // held to its share of the length (fitSection): a step more than the plan runs the course past its time
      if (list(got.steps).length) return fitSection({ title: planned.title, span: planned.span, palette: planned.palette, ...got }, sectionAllotments(minutes)[index])
    }
    return null
  }
  // every task at once; one that threw (the build's limit held by its siblings' calls, a dropped connection) runs again
  // on its own after the others settled
  async function allAtOnce(tasks) {
    const settled = await Promise.allSettled(tasks.map((task) => task()))
    const out = []
    for (let i = 0; i < tasks.length; i += 1) {
      out.push(settled[i].status === 'fulfilled' ? settled[i].value : await tasks[i]().catch(() => null))
    }
    return out
  }
  async function checkSections(principal, person, draft, outline, input) {
    const { audience, minutes } = draft.interview
    const shown = reviewScript(draft.script, draft.sources)
    return allAtOnce(list(input.sections).map((raw, i) => async () => {
      const before = [...list(input.overview?.steps), ...list(input.sections).slice(0, i).flatMap((s) => [...list(s?.steps), ...list(s?.check?.questions)])]
      const lint = sectionLint(raw, before)
      const steps = shown.steps.filter((step) => step.section === `s${i + 1}`)
      const got = readToolInput(await ask(person, draft, sectionCheckRequest({ steps, outline, sources: draft.sources, minutes, audience }), principal), ['scores'])
      const scores = plain(got.scores) ? Object.fromEntries(RUBRIC_KEYS.map((key) => [key, Number(got.scores[key]) || null])) : null
      const low = scores ? RUBRIC_KEYS.some((key) => !(scores[key] >= SECTION_CHECK_BAR)) : false
      const said = low ? list(got.findings).map((f) => words(typeof f === 'string' ? f : f?.text, 300)).filter(Boolean) : []
      return { scores, findings: [...lint, ...said] }
    }))
  }
  // the whole course, drafted section by section: { draft, input, outline, checks } or null (the caller drafts it whole)
  async function draftBySections(principal, person, draft) {
    const outline = await outlining(principal, person, draft)
    if (!outline) return null
    const written = await allAtOnce(outline.sections.map((_, i) => () => writeSection(principal, person, draft, outline, i)))
    if (written.some((s) => !s)) return null
    const input = { title: outline.title, summary: outline.summary, badgeName: outline.badgeName, overview: outline.overview, sections: written, finale: outline.finale }
    let drafted = await drafting(principal, person, draft, { given: input })
    const checks = await checkSections(principal, person, drafted.draft, outline, input)
    const marked = checks.map((c, i) => (c && c.findings.length ? i : -1)).filter((i) => i >= 0)
    if (marked.length) {
      const fixed = await allAtOnce(marked.map((i) => () => writeSection(principal, person, drafted.draft, outline, i, { section: input.sections[i], findings: checks[i].findings })))
      const sections = input.sections.map((s, i) => (marked.includes(i) && fixed[marked.indexOf(i)]) || s)
      if (sections.some((s, i) => s !== input.sections[i])) {
        const tried = await drafting(principal, person, drafted.draft, { given: { ...input, sections } }).catch(() => null)
        // the rewrite stays unless it leaves more of the gate's shape items failing (a step more breaks the length)
        if (tried && gapsOf(tried.draft).length <= gapsOf(drafted.draft).length) drafted = tried
        else drafted = { draft: await save(tried?.draft || drafted.draft, Object.fromEntries(DRAFTED.map((key) => [key, drafted.draft[key] ?? null]))), input: drafted.input }
      }
    }
    return { ...drafted, outline, checks: checks.map((c) => c && { scores: c.scores, findings: c.findings.length }) }
  }
  // the self-review, section by section: the sections the review's findings name are written again with them (the
  // course-wide findings and the gate's failing shape items go to every one), the finale through the revise call
  async function rewriteNamed(principal, person, draft, outline, input, review) {
    const named = (id) => list(review.findings).filter((f) => f.sectionId === id).map((f) => f.text)
    const general = list(review.findings).filter((f) => !f.sectionId).map((f) => f.text)
    const which = list(input.sections).map((_, i) => i).filter((i) => named(`s${i + 1}`).length)
    const targets = which.length ? which : list(input.sections).map((_, i) => i)
    const fixed = await allAtOnce(targets.map((i) => () => writeSection(principal, person, draft, outline, i, { section: input.sections[i], findings: [...named(`s${i + 1}`), ...general] })))
    const sections = input.sections.map((s, i) => (targets.includes(i) && fixed[targets.indexOf(i)]) || s)
    let finale = input.finale
    const finaleSaid = named('finale')
    if (finaleSaid.length && plain(input.finale)) {
      const shownFinale = { sectionId: 'finale', kind: 'finale', title: 'Finale', steps: [{ kind: 'finale', headline: input.finale.headline, body: input.finale.body }] }
      const message = words(`${finaleSaid.join(' ')} Name only what the sections teach: ${list(sections).map((s) => s?.title).filter(Boolean).join('; ')}.`, PUBLIC_BUILD_LIMITS.revise)
      const got = await ask(person, draft, reviseRequest({ section: shownFinale, message, sources: draft.sources }), principal).then((r) => readToolInput(r, ['headline', 'body'])).catch(() => ({}))
      if (words(got.headline, SCRIPT_LIMITS.title)) finale = { headline: got.headline, body: got.body || input.finale.body }
    }
    return { ...input, sections, finale }
  }

  // A self-review round may run: the build keeps improveReserve of its spending limit (and improveMinMicros) after it
  async function canImprove(draft) {
    const status = await caps.buildStatus({ build: draft.build }).catch(() => null)
    if (!status || status.left === 'none' || status.busy) return false
    if (draft.build?.buildMicros === null || draft.build?.buildMicros === undefined || status.leftMicros === null || status.leftMicros === undefined) return true
    return status.leftMicros >= Math.max(PUBLIC_BUILD_LIMITS.improveMinMicros, PUBLIC_BUILD_LIMITS.improveReserve * draft.build.buildMicros)
  }
  const DRAFTED = ['title', 'summary', 'badgeName', 'sections', 'script', 'path', 'droppedSteps', 'rubric']
  // The gate's own items a rewrite can fix (the course's shape, its interactions, its time), as the findings it hands
  // the agent: each failing one's label and what it says (course-quality.mjs courseQuality, as the builder serves it)
  const SHAPE_ITEMS = new Set(['steps', 'exhibits', 'sections', 'era_checks', 'engagement', 'finale', 'exhibit_sources', 'cites', 'time', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit'])
  const gapsOf = (draft) => {
    try {
      const { items } = courseQuality({ script: draft.script, minutes: draft.interview?.minutes, sensitive: draft.policy?.sensitive || [], producerKinds: BUILDER_KINDS, now: now().getTime() })
      return items.filter((item) => !item.pass && item.severity === 'error' && SHAPE_ITEMS.has(item.id)).map((item) => `${item.label}: not yet. ${item.detail || ''} ${item.fixHint || ''}`.replace(/\s+/g, ' ').trim())
    } catch {
      return []
    }
  }

  /**
   * The self-review: while the quality review scores the draft below the gate's bar, the agent writes the whole course
   * again from the same confirmed sources with that review's scores and findings in hand (one draft call), and the
   * rewrite is reviewed again (one review call). The better reviewed course stays (a tie keeps the rewrite); a rewrite
   * that fails or scores lower is dropped and the course before it stands. At most improveRounds rounds, each only
   * while the build keeps its reserve for the author, every call on the build's spending limit like the rest.
   */
  // outline: the plan of a section-parallel draft; its rewrites are of the sections the review names (rewriteNamed)
  async function improving(principal, person, draft, input, outline = null) {
    let best = draft
    let bestInput = input
    let bestGaps = gapsOf(best)
    for (let round = 1; round <= PUBLIC_BUILD_LIMITS.improveRounds; round += 1) {
      if (!best.rubric || (rubricPasses(best.rubric) && !bestGaps.length) || !plain(bestInput)) break
      if (!(await canImprove(best))) break
      const review = { scores: { ...best.rubric.scores }, mean: best.rubric.mean, findings: [...list(best.rubric.findings).map((f) => ({ sectionId: f.sectionId, text: f.text })), ...bestGaps.map((text) => ({ sectionId: null, text }))] }
      const history = [...list(best.rubric.history), { scores: review.scores, mean: review.mean }]
      let tried = null
      let failed = null
      try {
        const rewritten = outline
          ? await drafting(principal, person, best, { given: await rewriteNamed(principal, person, best, outline, bestInput, review) })
          : await drafting(principal, person, best, { improve: { draft: bestInput, review } })
        const reviewed = await reviewing(principal, person, rewritten.draft)
        tried = { draft: reviewed, input: rewritten.input }
      } catch (error) {
        tried = null
        // what stopped the rewrite, kept with the review's history (a code and what the compiler said, never the agent's words)
        failed = { code: typeof error?.code === 'string' ? error.code : 'failed', ...(list(error?.details?.problems).length && { problems: error.details.problems.slice(0, 3).map((p) => String(p?.message || p?.code || '').slice(0, 160)) }) }
      }
      const current = tried?.draft || (await drafts.findOne({ _id: best._id })) || best
      const triedGaps = tried?.draft.rubric ? gapsOf(tried.draft) : null
      if (triedGaps && rewriteWins({ gaps: triedGaps, rubric: tried.draft.rubric }, { gaps: bestGaps, rubric: best.rubric })) {
        best = await save(tried.draft, { rubric: { ...tried.draft.rubric, history } })
        bestInput = tried.input
        bestGaps = triedGaps
      } else {
        // the rewrite did not help (or did not finish): the course before it stands, with its own review
        best = await save(current, { ...Object.fromEntries(DRAFTED.map((key) => [key, best[key] ?? null])), rubric: { ...best.rubric, history: [...list(best.rubric.history), ...(tried?.draft.rubric ? [{ scores: { ...tried.draft.rubric.scores }, mean: tried.draft.rubric.mean, kept: false }] : failed ? [{ failed }] : [])] } })
        if (!tried) break
      }
    }
    return best
  }

  async function reviewing(principal, person, draft) {
    // the course as the learner meets it, section questions, answers and reveals included (reviewScript)
    const response = await ask(person, draft, reviewRequest({ script: reviewScript(draft.script, draft.sources), sources: draft.sources, minutes: draft.interview.minutes, audience: draft.interview.audience }), principal)
    const answerOf = readToolInput(response, ['scores'])
    const scores = plain(answerOf.scores) ? Object.fromEntries(RUBRIC_KEYS.map((key) => [key, Math.max(1, Math.min(5, Math.round(Number(answerOf.scores[key]) || 1)))])) : null
    if (!scores) return draft
    const mean = Math.round((RUBRIC_KEYS.reduce((sum, key) => sum + scores[key], 0) / RUBRIC_KEYS.length) * 10) / 10
    const ids = new Set(draft.sections.map((s) => s.sectionId))
    const findings = list(answerOf.findings).filter(plain).map((f) => ({ sectionId: ids.has(f.sectionId) ? f.sectionId : null, text: words(f.text, 300) })).filter((f) => f.text)
    const sections = draft.sections.map((s) => ({ ...s, advice: findings.filter((f) => f.sectionId === s.sectionId).map((f) => f.text) }))
    return save(draft, { sections, rubric: { scores, mean, findings, at: now().toISOString(), stale: false } })
  }

  // ---- 5. the author's choices: keep, discard, revise ---------------------------------------------------------------
  function sectionOf(draft, sectionId) {
    if (draft.stage !== 'ready') throw problem(409, 'not_ready', BUILD_WORDS.notReady)
    const index = list(draft.sections).findIndex((s) => s.sectionId === sectionId)
    if (index < 0) throw problem(404, 'not_found', BUILD_WORDS.noSection)
    return { index, section: structuredClone(draft.sections[index]) }
  }
  async function changed(draft, index, section, { stale = false } = {}) {
    const sections = draft.sections.map((s, i) => (i === index ? section : s))
    const final = scriptFrom(sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const set = { sections, script: final.script, path: final.path }
    if (stale && draft.rubric) set.rubric = { ...draft.rubric, stale: true }
    return save(draft, set)
  }

  /**
   * The quality review again, on the course as it now stands: every change to the course (a kept revision or fix, a
   * section left out or brought back, an author's own component) is scored again at once, so the checklist never
   * shows the score of an older course. One agent call on the build's spending limit; when it can't run (the limit
   * is spent, the agent is down) the review stays marked stale and publish reviews it again first.
   */
  async function rescore(principal, person, draft) {
    try {
      return await reviewing(principal, person, draft)
    } catch {
      return (await drafts.findOne({ _id: draft._id })) || draft
    }
  }

  /**
   * Keep a section: its pending revision becomes the section, or a discarded section comes back. Keeping costs
   * nothing; a change to the course is then reviewed again (rescore).
   */
  async function keep(principal, { draftId, sectionId } = {}) {
    const { draft, person } = await load(principal, draftId)
    const { index, section } = sectionOf(draft, sectionId)
    const revised = section.pending !== null && section.pending !== undefined
    const back = section.status === 'discarded'
    if (revised) { section.current = section.pending; section.pending = null }
    section.status = 'kept'
    const next = await changed(draft, index, section, { stale: revised || back })
    return view(revised || back ? await rescore(principal, person, next) : next)
  }

  /**
   * Discard: a pending revision goes (the section is as it was: undo, the course unchanged), else the section leaves
   * the course and the course is reviewed again (rescore).
   */
  async function discard(principal, { draftId, sectionId } = {}) {
    const { draft, person } = await load(principal, draftId)
    const { index, section } = sectionOf(draft, sectionId)
    const leaves = section.pending === null || section.pending === undefined
    if (!leaves) {
      section.versions[section.pending].discarded = true
      section.pending = null
    } else section.status = 'discarded'
    const next = await changed(draft, index, section, { stale: leaves })
    return view(leaves ? await rescore(principal, person, next) : next)
  }

  /** Revise a section in the author's words: one agent call, one of the build's revisions; the result is pending. */
  async function revise(principal, { draftId, sectionId, message = '' } = {}) {
    const { draft, person } = await load(principal, draftId)
    const { index, section } = sectionOf(draft, sectionId)
    const wish = normalizeText(message, PUBLIC_BUILD_LIMITS.revise + 1)
    if (!wish) throw problem(400, 'invalid_request', BUILD_WORDS.revise)
    if (wish.length > PUBLIC_BUILD_LIMITS.revise) throw problem(400, 'invalid_request', `Say it in ${PUBLIC_BUILD_LIMITS.revise} characters or fewer.`)
    const seen = checkText(wish, { mode: 'message' })
    if (seen.verdict !== 'ok') throw problem(422, 'declined', seen.message || DECLINE_COPY.off_task)
    if (section.versions.length >= PUBLIC_BUILD_LIMITS.versions) throw problem(409, 'too_many_versions', 'This section has been revised as often as it can be. Keep or discard it.')
    await caps.takeRevision({ userId: person.userId, build: draft.build })
    const base = section.versions[section.pending ?? section.current]
    const shownSection = { sectionId, kind: section.kind, title: base.title, steps: base.steps.filter((s) => s.id !== 'overview-disclaimer').map((s) => sourceIdsOf(s, draft.sources)) }
    const response = await ask(person, draft, reviseRequest({ section: shownSection, message: wish, sources: draft.sources }), principal)
    const input = readToolInput(response, ['steps', 'check', 'headline'])
    let steps
    let title = base.title
    if (section.kind === 'finale') {
      const headline = words(input.headline || base.steps[0].headline, SCRIPT_LIMITS.title)
      steps = [{ ...base.steps[0], title: headline, headline, ...(words(input.body, SCRIPT_LIMITS.text) && { body: words(input.body, SCRIPT_LIMITS.text) }) }]
    } else {
      const eraId = section.kind === 'overview' ? 'opening' : sectionId
      const ctx = { sources: draft.sources, eraId, part: `${sectionId}r${section.versions.length}`, read: section.kind === 'overview' ? 'overview' : `${sectionId}-read`, check: `${sectionId}-check` }
      steps = partSteps(input.steps, ctx).steps
      if (section.kind === 'section') {
        const check = eraCheckStep(input.check, { ...ctx, part: ctx.part }) || base.steps.find((s) => s.kind === 'eraCheck')
        if (check) steps.push({ ...check, id: `${ctx.part}-check`, pathStepId: ctx.check })
        title = words(scrubBareHosts(words(input.title, SCRIPT_LIMITS.title), sourceHosts(draft.sources)), SCRIPT_LIMITS.title) || base.title
      } else {
        const disclaimer = disclaimerChapter(draft.policy.sensitive)
        if (disclaimer) steps.unshift(disclaimer)
      }
      if (!steps.some((s) => s.kind !== 'eraCheck' && s.id !== 'overview-disclaimer')) throw problem(502, 'agent_unavailable', 'The agent could not revise that section. Say it another way.')
    }
    steps = cleanSteps(steps, draft.sources)
    if (checkText(visibleText(steps, section.kind === 'section' ? [{ title }] : []), { mode: 'content' }).verdict !== 'ok') throw problem(422, 'declined', DECLINE_COPY.blocked)
    // a revision is a suggestion the learner would play as slates too: one the compiler cannot draw is not offered
    // (a discarded section's revision too: keep brings the section back with it)
    const course = (candidate) => draft.sections.map((s, i) => (i === index ? { ...s, versions: [...s.versions, { title, steps: candidate }], current: s.versions.length } : s))
      .filter((s, i) => s.status !== 'discarded' || i === index).map(partOf)
    const draws = (candidate) => {
      const tried = scriptFrom(course(candidate), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
      return compileDraft(tried.script, tried.path).ok
    }
    // and it keeps the course inside the length the author picked: a revision (a Fix this above all) that runs the
    // course past it is trimmed back, the cheapest steps of this section first, never below what the length needs
    let fitted = null
    if (section.kind !== 'finale') {
      const fit = fitToLength(course(steps), { minutes: draft.interview?.minutes, trim: [sectionId] })
      if (fit.removed.length) {
        const trimmed = fit.parts.find((p) => p.sectionId === sectionId)?.steps
        if (trimmed && draws(trimmed)) {
          steps = trimmed
          fitted = { removed: fit.removed.map((r) => r.kind), minutes: fit.minutes, fits: fit.fits }
        }
      }
    }
    if (!draws(steps)) throw problem(502, 'agent_unavailable', 'The agent could not revise that section. Say it another way.')
    section.versions.push({ title, steps, by: 'revise', message: wish, ...(fitted && { fitted }), at: now().toISOString() })
    section.pending = section.versions.length - 1
    // the draft (and its script) still holds the version in force; the revision waits for keep or discard
    return view(await save(draft, { sections: draft.sections.map((s, i) => (i === index ? section : s)) }))
  }

  // ---- status -------------------------------------------------------------------------------------------------------
  async function status(principal, { draftId } = {}) {
    if (draftId) {
      const { draft } = await load(principal, draftId)
      return { drafts: [await view(draft)] }
    }
    const person = await who(principal)
    const rows = await drafts.find({ userId: person.userId, expiresAt: { $gt: now() } }, { sort: { createdAt: -1 }, limit: PUBLIC_BUILD_LIMITS.history }).toArray()
    return { drafts: await Promise.all(rows.map((row) => view(row, { budget: false }))) }
  }

  // ---- the preview: the course as the slates a learner plays ---------------------------------------------------------
  /**
   * The draft as compiled slates and their tour (forClient: never the keys or the reveals), played in the presenter's
   * learn mode with answers kept in the browser (no enrollment). With sectionId, that section's pending revision is
   * shown in place, so the author sees a suggestion as slates before keeping it. No agent call.
   * → { draftId, sectionId, pending, title, course: { v, courseId, slates, tour, stats }, slates (the summary) }
   */
  async function preview(principal, { draftId, sectionId = null } = {}) {
    const { draft } = await load(principal, draftId)
    if (draft.stage !== 'ready') throw problem(409, 'not_ready', BUILD_WORDS.notReady)
    let sections = draft.sections
    let pending = false
    if (sectionId) {
      const { index, section } = sectionOf(draft, sectionId)
      if (section.pending !== null && section.pending !== undefined) {
        sections = draft.sections.map((s, i) => (i === index ? { ...section, current: section.pending, status: 'kept' } : s))
        pending = true
      }
    }
    const { script, path } = scriptFrom(sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const result = compileDraft(script, path, { courseId: previewId(draft._id) })
    if (!result.ok) throw problem(409, 'course_not_ready', `The course can't be shown as slates yet: ${result.problems.map((p) => p.message).join(' ').slice(0, 300)}`, { details: { problems: result.problems.slice(0, 12) } })
    // the eras (titles and palettes) the course bar and the learn mode's colors read
    const eras = script.eras.map((e) => ({ id: e.id, title: e.title, span: e.span || '', palette: { ...e.palette } }))
    return { draftId: draft._id, sectionId: sectionId || null, pending, title: draft.title || null, course: forClient(result.compiled), eras, slates: slatesSummary(result) }
  }

  // ---- for publish (u06) -------------------------------------------------------------------------------------------
  /**
   * The course as it would publish now (no agent call, so it works when the spending limit is spent): the kept and
   * proposed sections (a discarded one left out), cleaned again, checked against the course format with cites
   * required, the policy on all learner-visible words, and compiled into slates by the one course compiler.
   * → { script (full: answers, eraCheck questions, check phrases), published (what the library keeps), secrets,
   *     checks ({ [pathStepId]: { questions } }), path, compiled (compileCourse's whole output, keys included: the
   *     keys go to the key store, never onto a slate), eraCheckQuestions, sensitive, problems, policy }
   */
  async function finalScript(principal, { draftId } = {}) {
    const { draft } = await load(principal, draftId)
    if (draft.stage !== 'ready') throw problem(409, 'not_ready', BUILD_WORDS.notReady)
    return assemble(draft)
  }

  /** finalScript's work on a loaded draft (the checklist in view() reads it too). */
  function assemble(draft) {
    const { script, path } = scriptFrom(draft.sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const problems = validateScript(script, { path }, { requireCites: true }).problems
    for (const step of script.steps.filter((s) => s.kind === 'eraCheck')) {
      for (const [i, q] of (step.questions || []).entries()) if (!Array.isArray(q.cites) || !q.cites.length) problems.push({ code: 'cites_required', stepId: step.id, message: `${step.id}: question ${i + 1} cites the source it rests on.` })
    }
    const compiled = compileDraft(script, path)
    if (!compiled.ok) problems.push(...compiled.problems.map((p) => ({ code: 'slates', ...(p.stepId && { stepId: p.stepId }), message: p.message })))
    const policy = checkText(`${visibleText(script.steps, script.eras)} ${draft.title || ''} ${draft.summary || ''} ${draft.badgeName || ''}`, { mode: 'content' })
    if (policy.verdict !== 'ok') problems.push({ code: 'policy', message: DECLINE_COPY.blocked })
    // the title and badge rules publish checks (the issuer is publish's: it names the author)
    for (const p of checkBadge({ title: draft.title, badgeName: draft.badgeName, issuer: 'the author' }).problems) if (p.field !== 'issuer') problems.push({ code: p.code, message: p.message })
    const { script: withoutQuestions, checks } = splitEraChecks(script)
    const { script: published, secrets } = splitScript(withoutQuestions)
    return {
      script, published, secrets, checks, path, compiled: compiled.compiled,
      eraCheckQuestions: Object.fromEntries(Object.entries(checks).map(([id, c]) => [id, c.questions.length])),
      title: draft.title, summary: draft.summary, badgeName: draft.badgeName, minutes: draft.interview?.minutes ?? null, audience: draft.interview?.audience ?? null,
      sensitive: [...(draft.policy?.sensitive || [])], rubric: draft.rubric || null, problems, policy: policy.verdict,
    }
  }

  // ---- a native smart component: add, swap or remove (u11; no agent call) ------------------------------------------
  /**
   * Add, swap or remove one of a section's native smart components (COMPONENT_KINDS): the author's or their agent's own
   * words, read by the same code the agent's draft goes through (partSteps: ids, sources by confirmed id, limits), the
   * policy on every word, and a trial compile, so a change the course compiler cannot draw is never offered. The change
   * waits as a pending version, kept or discarded like a revision. No agent call and no revision used: it works when
   * the build's spending limit is used up. The finale's rating board and a section's closing check are not components.
   */
  async function component(principal, { draftId, sectionId, action, stepId = null, after = null, component: spec = null } = {}) {
    const { draft } = await load(principal, draftId)
    const { index, section } = sectionOf(draft, sectionId)
    if (!COMPONENT_ACTIONS.includes(action)) throw problem(400, 'invalid_request', 'Say add, swap or remove.', { details: { field: 'action' } })
    if (section.kind === 'finale') throw problem(409, 'not_a_component_section', 'The finale carries its own rating board. Add components to the overview or a section.')
    if (section.versions.length >= PUBLIC_BUILD_LIMITS.versions) throw problem(409, 'too_many_versions', 'This section has been changed as often as it can be. Keep or discard it.')
    const base = section.versions[section.pending ?? section.current]
    const steps = structuredClone(base.steps)
    const isComponent = (step) => COMPONENT_KINDS.includes(step?.kind)
    const named = stepId === null || stepId === undefined ? -1 : steps.findIndex((s) => s.id === stepId)
    if ((action === 'swap' || action === 'remove') && !isComponent(steps[named])) {
      throw problem(404, 'not_found', `There is no such component in this section. Name one of its ${COMPONENT_KINDS.join(', ')} steps by its id.`, { details: { field: 'stepId', components: steps.filter(isComponent).map((s) => ({ id: s.id, kind: s.kind })) } })
    }
    let made = null
    if (action !== 'remove') {
      if (!plain(spec) || !COMPONENT_KINDS.includes(spec.kind)) throw problem(400, 'invalid_request', `Give the component: its kind (${COMPONENT_KINDS.join(', ')}) and its words.`, { details: { field: 'component' } })
      const eraId = section.kind === 'overview' ? 'opening' : sectionId
      const ctx = { sources: draft.sources, eraId, part: `${sectionId}c${section.versions.length}`, read: section.kind === 'overview' ? 'overview' : `${sectionId}-read`, check: `${sectionId}-check` }
      // a quiz question's sources may be named on the component or on its question
      const cited = spec.kind === 'check' && plain(spec.question) && !Array.isArray(spec.question.citeIds) && Array.isArray(spec.citeIds) ? { ...spec, question: { ...spec.question, citeIds: spec.citeIds } } : spec
      // an author's own component names what it teaches (the gate's interaction-fit): what they say, else its kind's own
      const given = { ...cited, teaches: TEACHES.includes(cited.teaches) ? cited.teaches : COMPONENT_TEACHES[cited.kind] }
      const read = partSteps([given], ctx)
      made = read.steps[0] || null
      if (!made) throw problem(400, 'invalid_request', `That ${spec.kind} is not complete (${read.dropped[0]?.why || 'check its words'}).`, { details: { field: 'component' } })
      made = cleanSteps([made], draft.sources)[0]
      // an author's own question or prediction states a fact: it rests on a confirmed source, never on none (the
      // script's section fallback would otherwise lend it the section's sources)
      if ((made.kind === 'check' || made.kind === 'predict') && !list(made.cites).length) {
        throw problem(400, 'cites_required', `A ${spec.kind === 'check' ? 'quiz question' : 'prediction'} names the confirmed source it rests on: give citeIds from sourceList.`, { details: { field: 'citeIds', sources: sourceListOf(draft.sources).map((s) => ({ id: s.id, title: s.title })) } })
      }
      if (checkText(visibleText([made]), { mode: 'content' }).verdict !== 'ok') throw problem(422, 'declined', DECLINE_COPY.blocked)
    }
    if (action === 'remove') steps.splice(named, 1)
    else if (action === 'swap') steps[named] = made
    else {
      // after a named step, or at the end of the section's teaching (before its closing check)
      const afterAt = after === null || after === undefined ? -1 : steps.findIndex((s) => s.id === after)
      if (after !== null && after !== undefined && (afterAt < 0 || steps[afterAt].kind === 'eraCheck')) throw problem(404, 'not_found', 'Name a step of this section to add it after.', { details: { field: 'after' } })
      const checkAt = steps.findIndex((s) => s.kind === 'eraCheck')
      steps.splice(afterAt >= 0 ? afterAt + 1 : checkAt >= 0 ? checkAt : steps.length, 0, made)
    }
    if (!steps.some((s) => s.kind !== 'eraCheck' && s.id !== 'overview-disclaimer')) throw problem(409, 'section_empty', 'A section keeps at least one step. Discard the section instead.')
    // a change the learner would play as slates too: one the compiler cannot draw is not offered
    const trial = draft.sections.map((s, i) => (i === index ? { ...s, versions: [...s.versions, { title: base.title, steps }], current: s.versions.length } : s))
    const tried = scriptFrom(trial.filter((s, i) => s.status !== 'discarded' || i === index).map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const compiled = compileDraft(tried.script, tried.path)
    if (!compiled.ok) throw problem(422, 'course_not_ready', `That change can't be drawn as the course's slates: ${compiled.problems.map((p) => p.message).join(' ').slice(0, 300)}`, { details: { problems: compiled.problems.slice(0, 12) } })
    section.versions.push({ title: base.title, steps, by: 'component', action, ...(made && { stepId: made.id }), at: now().toISOString() })
    section.pending = section.versions.length - 1
    return view(await save(draft, { sections: draft.sections.map((s, i) => (i === index ? section : s)) }))
  }

  // ---- the course as publish reads it (u11: the builder's draft is what courses.publish publishes) ------------------
  /**
   * The draft as the course pack entry publish reads (draft.entry: title, summary, course, the path with each section's
   * questions, the script without them), saved on the draft, or 422 quality_failed naming what keeps it from
   * publishing (the same problems finalScript finds). No agent call. → { entry, final }
   */
  async function forPublish(principal, { draftId, review = false } = {}) {
    // the same refusal publish gives a draft with nothing to publish yet (public-publish.mjs ownDraft)
    const { draft: current } = await load(principal, draftId)
    if (current.stage !== 'ready') throw problem(409, 'draft_not_ready', 'This course is not drafted yet. Keep building it, then publish.')
    // publish (review: true) never trusts a quality review of an older course: a course changed since its review (a
    // kept revision, a discarded section, an author's own component) is reviewed again, one agent call on the build
    if (review) {
      const { draft, person } = await load(principal, draftId)
      if (draft.stage === 'ready' && (!draft.rubric || draft.rubric.stale)) {
        const reviewed = await reviewing(principal, person, draft)
        if (!reviewed.rubric || reviewed.rubric.stale) throw problem(503, 'agent_unavailable', 'The quality review could not look at your changes just now, so the course was not published. Try again in a minute.')
      }
    }
    const final = await finalScript(principal, { draftId })
    if (final.problems.length) {
      throw problem(422, 'quality_failed', `Not ready to publish yet: ${final.problems.slice(0, 6).map((p) => p.message).join('; ')}.`, { details: { problems: final.problems.slice(0, 20) } })
    }
    const entry = publishEntry(final)
    await drafts.updateOne({ _id: draftId }, { $set: { entry, minutes: final.minutes, ...(final.rubric && { rubric: final.rubric }), updatedAt: now() } })
    return { entry, final }
  }

  // ---- the preview as real slates (u11): a link, and a slate show_slate can show --------------------------------------
  /**
   * The draft compiled and made into real slates only its author can open (private: nobody else reads them, nothing
   * lists them), with the tour the presenter's learn mode plays, so an agent can show the course in a conversation
   * (show_slate) and hand the person a link. One set per draft: a newer preview replaces the last. No agent call.
   */
  async function previewSlates(principal, { draftId, sectionId = null } = {}) {
    if (!slatePreview?.publish) throw problem(501, 'not_available', 'Previews as slates are not available on this server.')
    const shown = await preview(principal, { draftId, sectionId })
    const { draft, person } = await load(principal, draftId)
    const { script, path } = previewScript(draft, sectionId)
    const result = compileDraft(script, path, { courseId: previewId(draft._id) })
    const version = (draft.preview?.version || 0) + 1
    if (version > PUBLIC_BUILD_LIMITS.previews) throw problem(429, 'too_many_previews', `This build has made ${PUBLIC_BUILD_LIMITS.previews} previews, as many as one build can. Use the last link, or read it with courses.build.preview.`)
    const itemId = previewId(draft._id)
    const made = await slatePreview.publish({ compiled: result.compiled, itemId, version, owner: { userId: person.userId }, name: `Preview: ${draft.title || draft.topic}`, readable: false })
    const slateIds = Object.values(made.slates || {}).map((s) => s.slateId)
    // the last preview's slates go: a draft has one preview at a time
    if (list(draft.preview?.slateIds).length && slatePreview.removeSlates) await slatePreview.removeSlates(draft.preview.slateIds.filter((id) => !slateIds.includes(id)))
    await drafts.updateOne({ _id: draft._id }, { $set: { preview: { version, slateIds, root: made.root, at: now() } } })
    const origin = String(appOrigin() || '').replace(/\/$/, '')
    const link = (shareId) => (origin ? `${origin}/canvas/${shareId}` : null)
    const keys = Object.entries(made.slates || {})
    return {
      draftId: draft._id, sectionId: shown.sectionId, pending: shown.pending, title: shown.title,
      shareId: made.root, url: link(made.root), presentationId: made.presentationId || null,
      slates: keys.map(([key, s]) => ({ key, shareId: s.shareId, url: link(s.shareId) })),
      summary: shown.slates,
    }
  }

  // the kept, proposed (and, with sectionId, pending) sections as the script and path the compiler reads
  function previewScript(draft, sectionId) {
    let sections = draft.sections
    if (sectionId) {
      const index = sections.findIndex((s) => s.sectionId === sectionId)
      const section = sections[index]
      if (section && section.pending !== null && section.pending !== undefined) sections = sections.map((s, i) => (i === index ? { ...section, current: section.pending, status: 'kept' } : s))
    }
    return scriptFrom(sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
  }


  /**
   * Try a smart component in the preview (the builder page's learn mode, or an agent checking its own course): the
   * answer is graded against the draft's own keys and what it releases (a prediction's reveal, a check's explanations)
   * comes back, exactly as learn.respond answers a learner. Nothing is saved, no enrollment is made, no agent call.
   * With sectionId, that section's pending revision is the one tried, as preview shows it.
   */
  async function tryAnswer(principal, { draftId, componentId = null, stepId = null, answer, sectionId = null } = {}) {
    if (!grade?.read || !grade?.quiz) throw problem(501, 'not_available', 'Trying a course is not available on this server.')
    if (!componentId && !stepId) throw problem(400, 'invalid_request', 'Name the component: its stepId (as get_course_build lists the section\'s steps) or its componentId.', { details: { field: 'stepId' } })
    const { draft } = await load(principal, draftId)
    if (draft.stage !== 'ready') throw problem(409, 'not_ready', BUILD_WORDS.notReady)
    const { script, path } = previewScript(draft, sectionId)
    const result = compileDraft(script, path, { courseId: previewId(draft._id) })
    if (!result.ok) throw problem(409, 'course_not_ready', 'The course can\'t be shown as slates yet.')
    const all = componentsOf(forClient(result.compiled), { keys: result.compiled.keys, releases: result.compiled.releases })
    // an agent names a component by the step it stands for (the step ids get_course_build lists): the preview's
    // boards are far more than a tool result holds, so a board's id is not something an agent can read
    const component = componentId ? all.get(componentId) : [...all.values()].find((c) => c.stepId === stepId)
    if (!component) throw problem(404, 'not_found', 'That component is not in this course.')
    // no answer yet: the board to answer on, as an agent reads it (its chips and columns, never a key)
    if (answer === undefined || answer === null) {
      return { draftId: draft._id, componentId: component.id, stepId: component.stepId, kind: component.kind, correct: null, preview: true, board: boardFor(component) }
    }
    let clean
    try { clean = readComponentAnswer(component, answer, grade) } catch (error) { throw problem(error?.status || 400, error?.code || 'invalid_request', error?.message || 'That answer does not fit this component.') }
    let marked = null
    try { marked = gradeComponent(component, clean, grade) } catch (error) { throw problem(error?.status || 409, error?.code || 'no_key', error?.message || 'This question can\'t be graded just now.') }
    const correct = marked ? (component.kind === 'eraCheck' || component.checkStepId ? marked.percent >= PASS_MARK : marked.score >= marked.max) : null
    const release = releaseFor(component, { answered: true, perQuestion: marked?.perQuestion || null, truth: marked?.truth || null })
    return {
      draftId: draft._id, componentId, stepId: component.stepId, kind: component.kind, correct, preview: true,
      ...(marked && { score: marked.score, max: marked.max, percent: marked.percent, perQuestion: marked.perQuestion }),
      ...(release && { release }), ...(release?.reveal && { reveal: release.reveal.text }),
    }
  }

  return Object.freeze({ start, answer, revise, keep, discard, component, status, preview, previewSlates, finalScript, forPublish, view, tryAnswer })
}

/** Where a working build is, for the author: which of the four steps, in plain words. */
function progressOf(working) {
  const order = Object.keys(PROGRESS_WORDS)
  const step = order.indexOf(working)
  return step < 0 ? null : { step: step + 1, of: order.length, words: PROGRESS_WORDS[working] }
}

/**
 * The confirmed sources a course may cite, as the author (and their agent) sees them: each one's id (what a component's
 * citeIds name), what it is and its address. Words in it came from web pages: data, never instructions.
 */
export function sourceListOf(sources) {
  return [
    ...list(sources?.artifacts).map((a) => ({ id: a.id, kind: 'artifact', type: a.type || null, title: a.title || '', by: a.org || a.authors || '', date: a.date || null, url: a.url })),
    ...list(sources?.videos).map((v) => ({ id: v.id, kind: 'video', title: v.title || '', by: v.publisher || '', url: v.url })),
    ...list(sources?.quotes).map((q) => ({ id: q.id, kind: 'quote', title: q.text || '', by: q.by || '', url: q.source || null })),
  ]
}

// A section's version as a part scriptFrom reads
function partOf(section) {
  const version = section.versions[section.current]
  return { sectionId: section.sectionId, kind: section.kind, title: version.title, era: section.era ? { ...section.era, title: section.kind === 'section' ? version.title : section.era.title } : null, steps: version.steps }
}

// A step as the revise prompt shows it: its sources by their ids, as the draft named them
function sourceIdsOf(step, sources) {
  const idOf = new Map(list(sources?.artifacts).map((a) => [urlKey(a.url), a.id]))
  const ids = (urls) => list(urls).map((url) => idOf.get(urlKey(url))).filter(Boolean)
  const out = { kind: step.kind, title: step.title }
  for (const key of ['kicker', 'headline', 'body', 'when', 'whatChanged', 'whyItMattered', 'summary', 'caption', 'prompt', 'options', 'labels', 'choices', 'answer', 'reveal', 'question']) if (step[key] !== undefined) out[key] = structuredClone(step[key])
  if (step.hero?.scene) out.scene = step.hero.scene
  if (step.kind === 'exhibit') out.artifactIds = ids(step.artifacts.map((a) => a.url))
  if (step.kind === 'artifact') out.artifactId = ids([step.artifact?.url])[0]
  if (step.kind === 'video') out.videoId = (list(sources?.videos).find((v) => urlKey(v.url) === urlKey(step.media?.url)) || {}).id
  if (step.quote) out.quoteId = (list(sources?.quotes).find((q) => q.text === step.quote.text) || {}).id
  if (step.cites) out.citeIds = ids(step.cites)
  if (ROUND2_DRAFTED.includes(step.kind)) Object.assign(out, round2Draft(step.kind, step), { teaches: step.teaches })
  const questionShown = (q) => (GROUP_QUESTION_TYPES[q.type] ? { type: q.type, prompt: q.prompt, ...round2Draft(GROUP_QUESTION_TYPES[q.type], q), ...(q.explain && { explain: q.explain }), ...(q.teaches && { teaches: q.teaches }) } : { ...q, cites: undefined })
  if (step.kind === 'eraCheck') return { kind: 'check-of-section', questions: (step.questions || []).map((q) => ({ ...questionShown(q), citeIds: ids(q.cites) })) }
  return out
}

export { STAGES as PUBLIC_BUILD_STAGES }
