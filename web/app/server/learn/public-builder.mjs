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
//   caller(p)    → { userId, guest, student }   a student account builds no course: the topic would go to a web search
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
import { draftMark, strongest } from '../classroom/class-mark.mjs'
import { problem } from '../actions/errors.mjs'
import { promptText, codePromptText } from '../ai-control/prompts/index.mjs'
import { readToolInput } from './builder.mjs'
import { STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'
import {
  ANGLE_MAX_CHARS, BADGE_NAME_MAX, DECLINE_COPY, DISCLAIMER_TEXT, SENSITIVE_KINDS, TOPIC_MAX_CHARS, checkBadge, checkText, claimedAuthority,
  classifyMaterial, classifyTopic, normalizeText, slateboxUseOf, tidyWords, withoutAuthority,
} from '../../imports/api/common/learn/course-policy.mjs'
import {
  ARTIFACT_TYPES, ERA_PALETTES, HINT_CHARS, KEY_FACTS_MAX, QUESTION_TYPES, SCRIPT_LIMITS, SCRIPT_VERSION, BODY_CONTRAST, DISPLAY_CONTRAST,
  artifactUrls, cleanScript, contrastRatio, holdsTruth, splitScript, urlKey, validateScript, wordCount,
} from '../../imports/api/common/learn/course-script.mjs'
import { DOMAIN_ALLOWLIST, ENGAGEMENT_KINDS, FIT, QUALITY_LIMITS, RUBRIC_KEYS, RUN_MAX, STEP_SECONDS, TEACHES, courseQuality, courseText, estimateMinutes, fitPromptText, interactionKindOf, isListingItem, lengthBudget, qualityBar, questionKindOf, registrableDomain } from '../../imports/api/common/learn/course-quality.mjs'
import { METER_CEILINGS } from '../ai-control/catalogue.mjs'
import { compileCourse, forClient } from '../../imports/api/common/learn/course-compile.mjs'
import { sectionTitleFrom } from '../../imports/api/common/learn/section-title.mjs'
import { TAUGHT_AS_WORDS, answerWords, asksAnswer, stepQuestion, teachBeforeTest, teachWords } from '../../imports/api/common/learn/course-teach.mjs'
import { JOURNEY_LIMITS, JOURNEY_PRESETS, journeyPromptText } from '../../imports/api/common/learn/course-journey.mjs'
import { advisesAskingFirst, teachFirstFindings } from '../../imports/api/common/learn/teach-first-advice.mjs'
import { SCENES } from '../../imports/api/common/infographics/kit/scenes.mjs'
import { QUIZ_LIMITS } from '../../imports/api/common/learn/quiz.mjs'
import { componentsOf, gradeComponent, readComponentAnswer, releaseFor } from './component-answers.mjs'
import { GO_PHRASES, isGoNow, sharedIn } from '../../imports/api/common/learn/course-builder-ui.mjs'
import { ATTEST_VERSION, ATTEST_WORDS, resourceUpgradeWords } from '../../imports/api/common/learn/public-course-caps.mjs'
import { connectionOf, madeThrough } from '../connections/connection-id.mjs'
import { slateCourseSource, drillTargets, tooManyNotes, TOO_MANY_FOR_A_COURSE } from './slate-source.mjs'
import { RESOURCE_BUILD, plainResourceText, basedOnOf, creditsOutlook, anyProvided, normalizeByline, providedSources, readPlan, resourceDefaults, resourceMessages, talkRequest } from './resource-course.mjs'

const ON_YOUR_MATERIAL = 'No other sources were confirmed, so the course rests on your material alone.'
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
  // plainChat's count, or an Anthropic reply's own (usage.server_tool_use.web_search_requests: edges B17)
  const counted = Number.isInteger(answer?.searches) && answer.searches > 0 ? answer.searches : Number(usage?.server_tool_use?.web_search_requests)
  const webSearches = Number.isInteger(counted) && counted > 0 ? counted : 0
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
  // the research: at most this many rounds (the first, a simpler one, a last one), the confirmed sources a build aims
  // for after the per-site cap (a round past the second runs only while it is short of them), and the share of the
  // build's spending limit a further round leaves for drafting and the review
  researchRounds: 3, researchTarget: 4, researchReserve: 0.4,
  // what the draft, a revision and the review read of each source's page (excerpt), all sources together and one each
  pageChars: 36_000, pageCharsEach: 3_600,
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
export const COMPONENT_ACTIONS = Object.freeze(['add', 'swap', 'remove', 'question', 'cite'])
/**
 * The author's own fixes for what keeps a course from being shared (fix/builder-coach-blocker): a question added to a
 * section's knowledge check, or the sources a step rests on named. No agent call: they work when the agent could not
 * make the fix or the build's agent time is spent, so the author is never left blocked (the quality bar never refuses).
 */
export const AUTHOR_FIX_ACTIONS = Object.freeze(['question', 'cite'])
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
 * Words quoted to the person, at most `max` characters: cut at the last whole word with an ellipsis, never mid-word
 * (r7 TEST walk 2026-12-14: "...Then bees puke the ho"). Words that fit are as they are.
 */
export function quoteWords(value, max) {
  const all = words(value, Number.MAX_SAFE_INTEGER)
  if (all.length <= max) return all
  const room = all.slice(0, Math.max(1, max - 1))
  // (a word that ends right at the room's edge is whole)
  const space = all[room.length] === ' ' ? room.length : room.lastIndexOf(' ')
  const cut = (space > 0 ? room.slice(0, space) : room).replace(/[\s,;:.!?\u2013\u2014-]+$/, '')
  return `${cut}…`
}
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
  return head.replace(/(?<!\s)\s+\S*$/, '')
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
  providerBusy: 'The agent\'s model is busy or out of credit just now. Your answers are kept: try again in a few minutes.',
  providerRefused: 'The agent\'s model turned the request down. Your answers are kept: try again later, or ask an admin to check the model in AI control.',
  providerDown: 'The agent\'s model did not answer just now. Your answers are kept: try again in a moment.',
  givenBack: 'It didn\'t use one of today\'s course builds.',
})

// a model provider's own answer to a failed call ("HTTP 402: Billing verification failed... go here: https://..."),
// as plainChat and the request layer word it: never shown to a person (a TEST walk, 2026-12-14, showed one to an author)
const PROVIDER_TEXT = /\bHTTP\s?(\d{3})\b/
/**
 * A failed model call in plain words: busy or out of credit (402, 429), turned down (400, 401, 403, 404) or no answer
 * (5xx, a timeout, anything else). The status comes from the error or from the provider's own "HTTP nnn" text. Pure.
 */
export function providerFailureWords(error) {
  const status = Number(PROVIDER_TEXT.exec(String(error?.message || ''))?.[1] || error?.status) || 0
  if (status === 402 || status === 429) return BUILD_WORDS.providerBusy
  if ([400, 401, 403, 404].includes(status)) return BUILD_WORDS.providerRefused
  return BUILD_WORDS.providerDown
}
/** What a failed build says to its author: our own words as they are; a provider's raw answer in plain words. Pure. */
export function failureMessage(error) {
  if (!error?.status || !error.message) return BUILD_WORDS.noDraft
  return PROVIDER_TEXT.test(String(error.message)) ? providerFailureWords(error) : String(error.message)
}

// ---- the tools the agent answers with ------------------------------------------------------------------------------

const questionSchema = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: [...QUESTION_TYPES] },
    prompt: { type: 'string' },
    choices: { type: 'array', items: { type: 'string' }, description: 'single or multi: 2 to 4 choices, each 60 characters or fewer (a few words), told apart in their first words.' },
    answer: { description: 'single: the right choice; multi: the right choices; truefalse: true or false.' },
    explain: { type: 'string' },
    citeIds: { type: 'array', items: { type: 'string' }, description: 'The ids of the sources (a1, a2...) the question rests on.' },
    teaches: { type: 'string', enum: [...TEACHES], description: 'The concept the question teaches (the fit table in your instructions).' },
    taughtBy: { type: 'string', description: 'The title of the earlier exhibit that teaches what this question asks (teach before you test).' },
    taughtAs: { type: 'string', description: 'The words, copied exactly from that exhibit\'s whatChanged, whyItMattered or keyFacts, that teach the answer: every date or number the answer is appears in them.' },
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
    keyFacts: { type: 'array', maxItems: 4, items: { type: 'string' }, description: 'exhibit: up to 4 short sentences a source states that a later question asks (a date, a number, a rule), drawn in its room under Key facts.' },
    before: { type: 'string' },
    after: { type: 'string' },
    artifactId: { type: 'string', description: 'artifact: the id of the confirmed source a learner reads.' },
    summary: { type: 'string' },
    videoId: { type: 'string', description: 'video: the id of a confirmed video (v1...).' },
    caption: { type: 'string' },
    prompt: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, description: 'poll: 2 to 6 options, each 80 characters or fewer.' },
    labels: { type: 'array', items: { type: 'string' }, description: 'confidence or spectrum: its two ends.' },
    choices: { type: 'array', items: { type: 'string' }, description: 'predict: 2 to 4 choices, each 60 characters or fewer, never the same words twice.' },
    answer: { description: 'predict: the choice that happened. estimate: the true number. rank: every item first to last, when a source gives the order (leave it out for an opinion ranking).' },
    reveal: { type: 'string', description: 'predict or estimate: what is true, said after the guess.' },
    ...round2Fields,
    question: questionSchema,
    citeIds: { type: 'array', items: { type: 'string' }, description: 'predict, check, timeline, estimate, tree, pipeline or a graded rank: the ids of the sources it rests on.' },
    teaches: { type: 'string', enum: [...TEACHES], description: 'any interactive step: the concept it teaches, picked first; its kind comes from the fit table in your instructions.' },
    hint: { type: 'string', description: 'check, timeline, estimate, tree, pipeline or a graded rank (practice): a nudge shown after a wrong try, 160 characters or fewer, that points the way without giving the answer. Never on a section check.' },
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
// a course from the person's own material: can this material teach something? (not the open-topic scope question)
export const MATERIAL_TOOL = Object.freeze({
  name: 'judge_course_material',
  description: codePromptText('tool.judge_course_material'),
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

/** What the material judge reads of each resource: its title, credit, size and opening. */
export const MATERIAL_OPENING_CHARS = 1_200
/**
 * The scope check for a course from the person's own material (classifyMaterial): whether the material can teach
 * something, read from each resource's title, credit and opening, with the topic the talk drew from it and the angle.
 */
export function materialRequest({ topic, angle = '', asked = '', resources = [] }) {
  const material = JSON.stringify(list(resources).slice(0, RESOURCE_BUILD.maxResources).map((r, i) => ({
    id: `r${i + 1}`, kind: r.kind, title: words(r.title, 200), by: words(r.author || r.site, 120), site: words(r.site, 120), words: r.words || 0,
    opening: plainResourceText(r).slice(0, MATERIAL_OPENING_CHARS),
  })))
  return { system: promptText('learn.public.material.system'), prompts: userText('learn.public.material.user', { topic, angle, asked: words(asked, ASKED_MAX_CHARS), material }), functions: [withText(MATERIAL_TOOL)], function_call: { name: MATERIAL_TOOL.name } }
}

/** What the person typed alongside their resources, as theirs to answer for: the words with no link in them. */
export const ASKED_MAX_CHARS = 300
// "go now" and its kin only say when to build, not what: they are no topic of the person's own
const GO_WORDS = new RegExp(GO_PHRASES.source, 'gi')
export function typedWords(text) {
  const rest = sharedIn(text).words.replace(GO_WORDS, ' ').replace(/\s+/g, ' ').replace(/^[\s,.;:!?-]+|(?<![\s,;:-])[\s,;:-]+$/g, '').trim()
  return /\p{L}{2,}/u.test(rest) && !/^(go|yes|ok|okay|please)[.!]*$/i.test(rest) ? words(rest, ASKED_MAX_CHARS) : ''
}

/** The simpler research ask's web searches (researchRequest retry). */
export const RESEARCH_RETRY_USES = 4

/**
 * The research request. retry: the second, simpler ask after an answer with no candidate in it (cut off while the
 * model was still thinking, or no list at all): the same rules, fewer items and searches, and the list first
 * (learn.public.research.retry). → { system, user, maxUses }
 */
export function researchRequest({ topic, audience, minutes, angle = '', source = null, sensitive = [], retry = false, resources = false, avoid = '' }) {
  const count = retry ? PUBLIC_BUILD_LIMITS.minArtifacts * 2 : Math.max(PUBLIC_BUILD_LIMITS.minArtifacts * 2, Math.round(minutes / 2) + 4)
  const user = [
    promptText('learn.public.research.user', { minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, sensitive: sensitive.length ? sensitive.join(', ') : 'none', topic, angle, avoid: avoid || 'none' }),
    ...(source?.text ? [promptText('learn.public.research.source', { address: source.address || 'none', source: source.text })] : []),
  ].join('\n\n')
  const system = [promptText('learn.public.research.system', { count, quoteWords: SCRIPT_LIMITS.quoteWords }), ...(resources ? [promptText('learn.public.research.resources')] : [])].join('\n\n')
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
  const pageOf = (a) => (typeof a.excerpt === 'string' && a.excerpt ? { page: a.excerpt.length > each ? `${a.excerpt.slice(0, each).replace(/(?<!\s)\s+\S*$/, '')}...` : a.excerpt } : {})
  return {
    artifacts: artifacts.map((a) => ({ id: a.id, type: a.type, title: a.title, by: a.authors || a.org || '', date: a.date, says: a.check, ...pageOf(a), ...(a.provided && { yours: true, role: a.role || 'support' }) })),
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
export function lengthPlan(minutes) {
  const budget = lengthBudget(minutes)
  if (!budget) return ''
  const q = budget.eraCheckQuestions
  const sec = STEP_SECONDS
  const fixed = sec.chapter + sec.poll + sec.finale // the overview's chapter and poll, and the finale
  let best = null
  // sections, exhibits, answer steps (predictions and checks) and reflections: the plan nearest the length asked for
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
  const table = `chapter ${sec.chapter} s, exhibit ${sec.exhibit} s (15 s more for each extra source), artifact ${sec.artifact} s, video its length, poll ${sec.poll} s, confidence ${sec.confidence} s, predict ${sec.predict} s, check ${sec.check} s, reflect ${sec.reflect} s, timeline ${sec.timeline} s, estimate ${sec.estimate} s, spectrum ${sec.spectrum} s, rank ${sec.rank} s, tree ${sec.tree} s, pipeline ${sec.pipeline} s, each section-check question 30 s whatever its type, finale ${sec.finale} s`
  const needs = `at least ${budget.steps} steps, ${budget.exhibits} exhibits, ${budget.sections} sections with an exhibit each, ${budget.engagement} polls, confidence checks or predictions, and a check of ${q} questions closing every section`
  const plan = best
    ? ` A plan that fits: the overview's chapter and a poll; ${best.sections} sections, each a chapter, its exhibits (${best.exhibits} in all, spread over the sections), interactions between them (${best.asks} in all: timelines, estimates, rankings, pipelines, trees, spectrums or predictions, each picked for what it teaches) and its ${q}-question check;${best.reflects ? ' one reflection;' : ''} the finale. That plays in about ${Math.round(best.mins)} minutes. Put depth into the words of each step, not into more steps.`
    : ''
  return `The course must play in ${budget.least} to ${budget.most} minutes; aim for ${minutes}. What each step costs a learner: ${table}. It needs ${needs}.${plan}`
}

/**
 * The rubric the quality review scores against, in the review's own words (learn.public.review.system's paragraph
 * that defines each of RUBRIC_KEYS, as AI control serves it now), so the draft and the polish aim at exactly what the
 * review reads, never a paraphrase that drifts from it. Pure. → string
 */
export function rubricText() {
  const review = promptText('learn.public.review.system', { keys: RUBRIC_KEYS.join(', ') })
  const paragraphs = review.split(/\n\n+/)
  return (paragraphs.find((p) => RUBRIC_KEYS.every((key) => p.includes(`${key}:`))) || paragraphs[1] || review).trim()
}

/** The rubric's line for each dimension (rubricText cut at each key), plus its closing note ('note'). Pure. → { [key]: string } */
export function rubricLines(text = rubricText()) {
  const at = RUBRIC_KEYS.map((key) => ({ key, i: text.search(new RegExp(`(^|\\s)${key}:`)) })).filter((k) => k.i >= 0).sort((a, b) => a.i - b.i)
  const out = {}
  at.forEach(({ key, i }, n) => {
    const end = n + 1 < at.length ? at[n + 1].i : text.length
    out[key] = text.slice(i, end).trim()
  })
  // the closing note ("Score honestly: ...") rides on the last line: split it off
  const last = at[at.length - 1]?.key
  const note = last ? /\s(Score honestly:.*)$/s.exec(out[last]) : null
  if (note) { out[last] = out[last].slice(0, note.index).trim(); out.note = note[1].trim() }
  return out
}

export function draftRequest({ topic, audience, minutes, angle = '', sources, sensitive = [], improve = null }) {
  const catalog = sourceCatalog(sources)
  // a course from the person's own material: the draft teaches it, with its full text beside the sources (data)
  const mine = resourceMessages(sources)
  return {
    system: [promptText('learn.public.draft.system', {
      minSections: PUBLIC_BUILD_LIMITS.sections[0], maxSections: PUBLIC_BUILD_LIMITS.sections[1], minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0],
      scenes: SCENE_IDS.join(', '), palettes: PALETTE_NAMES.join(', '), fit: fitPromptText(), journey: journeyPromptText(), rubric: rubricText(),
    }), ...(mine.system ? [mine.system] : [])].join('\n\n'),
    prompts: [
      ...mine.prompts,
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
    // a call whose text does not read comes back as it is (req.js), to be mended here (mendDraft), never asked for
    // again whole by the request itself
    rawToolArguments: true,
  }
}

/**
 * A draft asked for again after an answer with no course in it (DRAFT_LEAN; ptc2 2026-12-06): the same request with
 * the person's material cut to its opening (a long post's full text beside a 30-minute plan) and a last system line
 * asking for the fewest sections the length allows, the tool only, its sections as a list. Pure. → request options
 */
export const DRAFT_LEAN = Object.freeze({ materialChars: 12_000 })
export function leanDraftRequest(args) {
  const asked = draftRequest(args)
  const full = resourceMessages(args.sources)
  const cut = resourceMessages(args.sources, { maxChars: DRAFT_LEAN.materialChars })
  const sections = lengthBudget(args.minutes)?.sections || PUBLIC_BUILD_LIMITS.sections[0]
  return {
    ...asked,
    system: `${asked.system}\n\n${promptText('learn.public.draft.lean', { sections })}`,
    // the material's message (the first, when there is material) read again cut to its opening
    prompts: full.prompts.length ? [...cut.prompts, ...asked.prompts.slice(full.prompts.length)] : asked.prompts,
  }
}

export function reviseRequest({ section, message, sources }) {
  const mine = resourceMessages(sources)
  return {
    system: [promptText('learn.public.revise.system', { minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0], scenes: SCENE_IDS.join(', '), fit: fitPromptText(), journey: journeyPromptText() }), ...(mine.system ? [mine.system] : [])].join('\n\n'),
    prompts: [...mine.prompts, ...userText('learn.public.revise.user', { section: JSON.stringify(section), sources: JSON.stringify(sourceCatalog(sources)), message })],
    functions: [withText(REVISE_TOOL)],
    function_call: { name: REVISE_TOOL.name },
  }
}

/**
 * The polish (the self-review's targeted pass): one section written again by the builder itself, driven by the
 * review's own per-dimension feedback. feedback: { scores, below: [{ dimension, score, rubric }], findings (this
 * section's), course (findings that name no section) }; keep: what the section must keep (its steps, in order, and
 * its check's question count) so the course keeps its length and its mix of interactions. The revise system text
 * and tool; the feedback and the section reach the model only as data. Pure.
 */
export function polishRequest({ section, feedback, keep, sources }) {
  return {
    system: promptText('learn.public.revise.system', { minQuestions: PUBLIC_BUILD_LIMITS.eraQuestions[0], scenes: SCENE_IDS.join(', '), fit: fitPromptText(), journey: journeyPromptText() }),
    prompts: userText('learn.public.polish.user', {
      section: JSON.stringify(section), sources: JSON.stringify(sourceCatalog(sources)), review: JSON.stringify(feedback), keep: JSON.stringify(keep),
      floor: QUALITY_LIMITS.rubricMin, mean: QUALITY_LIMITS.rubricMean,
    }),
    functions: [withText(REVISE_TOOL)],
    function_call: { name: REVISE_TOOL.name },
    maxTokens: DRAFT_MAX_TOKENS,
  }
}

/** The score the polish aims each dimension at: the gate needs every score at rubricMin and a mean of rubricMean,
 * which whole scores reach only with dimensions above the floor, so every dimension below this is worked on. */
export const POLISH_AIM = 4
// sections written again per polish round (each one revise call on the build's spending limit)
export const POLISH_LIMITS = Object.freeze({ sections: 3 })

/**
 * What the polish works on, from a review: the dimensions under POLISH_AIM (lowest first) with the rubric's line for
 * each, and the sections to write again: those the findings name (most findings first; a dimension under the floor
 * pulls in every content section when no finding names one), at most POLISH_LIMITS.sections. Pure.
 * → { below, targets: [sectionId], findings: Map(sectionId → [text]), course: [text] }
 */
export function polishPlan(rubric, sections, { lines = rubricLines() } = {}) {
  const live = list(sections).filter((s) => s.status !== 'discarded')
  const ids = new Set(live.map((s) => s.sectionId))
  const below = RUBRIC_KEYS.filter((key) => Number.isFinite(rubric?.scores?.[key]) && rubric.scores[key] < POLISH_AIM)
    .sort((a, b) => rubric.scores[a] - rubric.scores[b])
    .map((key) => ({ dimension: key, score: rubric.scores[key], rubric: lines[key] || '' }))
  const findings = new Map()
  const course = []
  // never a finding that says to ask before teaching (teach-first-advice.mjs): a section is never revised toward it
  for (const f of teachFirstFindings(rubric?.findings)) {
    const text = words(f?.text, 300)
    if (!text) continue
    if (f.sectionId && ids.has(f.sectionId)) findings.set(f.sectionId, [...(findings.get(f.sectionId) || []), text])
    else course.push(text)
  }
  const order = live.map((s) => s.sectionId)
  let targets = [...findings.keys()].sort((a, b) => findings.get(b).length - findings.get(a).length || order.indexOf(a) - order.indexOf(b))
  if (!targets.length && below.length) targets = live.filter((s) => s.kind === 'section').map((s) => s.sectionId)
  return { below, targets: targets.slice(0, POLISH_LIMITS.sections), findings, course }
}

/** What a polished section keeps: each step's kind in order (the section check's question count with it). Pure. */
export function polishKeep(steps, { checkAtLeast = 0 } = {}) {
  const shown = list(steps).filter((s) => s.id !== 'overview-disclaimer')
  const check = shown.find((s) => s.kind === 'eraCheck')
  const count = Math.max(list(check?.questions).length, checkAtLeast)
  return {
    steps: shown.filter((s) => s.kind !== 'eraCheck').map((s) => s.kind),
    ...((check || checkAtLeast) && { checkQuestions: count, ...(list(check?.questions).length >= count && { checkTypes: list(check.questions).map((q) => q.type) }) }),
  }
}

/**
 * The sections the gate's era_checks item reads as missing or short (course-quality.mjs: a section with an exhibit
 * needs a check of QUALITY_LIMITS.eraCheckQuestions or more questions), as live section ids in course order. Pure.
 */
export function shortCheckSections(script, sections) {
  const steps = list(script?.steps)
  const live = list(sections).filter((s) => s.status !== 'discarded' && s.kind === 'section').map((s) => s.sectionId)
  return live.filter((id) => steps.some((st) => st.era === id && st.kind === 'exhibit')
    && !steps.some((st) => st.era === id && st.kind === 'eraCheck' && list(st.questions).length >= QUALITY_LIMITS.eraCheckQuestions))
}

/**
 * What the mend works on: the sections whose check is missing or short (shortCheckSections), each with a finding
 * that says so and how a question stays drawable, plus the review's own findings and dimensions under POLISH_AIM
 * (polishPlan), at most POLISH_LIMITS.sections. Pure. → polishPlan's shape
 */
export function mendPlan(rubric, sections, mend, { lines = rubricLines() } = {}) {
  const plan = polishPlan(rubric, sections, { lines })
  const need = QUALITY_LIMITS.eraCheckQuestions
  const findings = new Map(plan.findings)
  for (const id of mend) {
    const text = `This section's knowledge check reached the course with fewer than ${need} usable questions, and the course cannot publish without ${need} or more in every section. Write its check with ${need} or ${need + 1} questions, each on a different fact this section teaches, never the items of an earlier interaction. A question that cannot be drawn is dropped: keep every choice ${CHECK_CHOICE_CHARS} characters or fewer, give a tree its cards (each with label and under) and a rank its items and answer.`
    findings.set(id, [text, ...(findings.get(id) || [])])
  }
  return { ...plan, findings, targets: mend.slice(0, POLISH_LIMITS.sections) }
}
// the longest choice a section check's board draws (the draft tool's choices: 60 characters or fewer)
const CHECK_CHOICE_CHARS = 60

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
  // the review reads the person's own material too: a fact their text states is sourced, never proven (a plainly
  // false or unsafe claim in it still fails accuracy, as it would from any source)
  const mine = resourceMessages(sources, { review: true })
  return {
    system: [promptText('learn.public.review.system', { keys: RUBRIC_KEYS.join(', ') }), ...(mine.system ? [mine.system] : [])].join('\n\n'),
    prompts: [...mine.prompts, ...userText('learn.public.review.user', { minutes, audience: AUDIENCE_WORDS[audience] || AUDIENCE_WORDS.new, script: JSON.stringify(script), sources: JSON.stringify(sourceCatalog(sources)) })],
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
      piece = raw.slice(from, limit).replace(/(?<![\s,])[\s,]+$/, '') + stack.slice().reverse().map((o) => (o === '{' ? '}' : ']')).join('')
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

/**
 * The confirmed sources with at most QUALITY_LIMITS.perDomain artifacts from any one site (its registrable domain),
 * the same limit the gate's 'links' item keeps, so a draft can never lean on one site past it (TEST 2026-12-05: three
 * atlassian.com pages failed a course). The gate's archives and reference sets (DOMAIN_ALLOWLIST) are not capped. The
 * first found are kept; ids are numbered again, and a quote follows its page or goes with it. Pure.
 * → { sources, capped: [site] (the sites that lost a page), full: [site] (the sites at the limit) }
 */
export function capPerSite(sources, { limit = QUALITY_LIMITS.perDomain, allowlist = DOMAIN_ALLOWLIST } = {}) {
  const counts = new Map()
  const capped = new Set()
  const idMap = new Map()
  const artifacts = []
  const open = (site) => allowlist.some((entry) => site === entry || site.endsWith('.' + entry))
  for (const a of list(sources?.artifacts)) {
    const site = siteKey(a.url)
    if (!open(site) && (counts.get(site) || 0) >= limit) { capped.add(site); continue }
    counts.set(site, (counts.get(site) || 0) + 1)
    const id = `a${artifacts.length + 1}`
    idMap.set(a.id, id)
    artifacts.push({ ...a, id })
  }
  const quotes = list(sources?.quotes).filter((q) => idMap.has(q.artifactId)).map((q, i) => ({ ...q, id: `q${i + 1}`, artifactId: idMap.get(q.artifactId) }))
  const full = [...counts].filter(([site, n]) => n >= limit && !open(site)).map(([site]) => site)
  return { sources: { ...sources, artifacts, quotes, videos: list(sources?.videos) }, capped: [...capped], full }
}

const DROP_WORDS = Object.freeze({ page_unavailable: 'would not open', check_missing: 'did not hold its check phrase', check_short: 'its check phrase was too short', redirected_off_site: 'sent the checker to another site' })
/**
 * What a further research round is told to leave alone, in plain words: the sites the course already uses as often
 * as it may, the sites whose pages would not open for the checker, and the pages that did not hold up (with why).
 * Pure. → string ('' when there is nothing to avoid)
 */
export function avoidText({ full = [], dropped = [] } = {}, maxChars = 1500) {
  const unavailable = new Set()
  const pages = []
  for (const d of list(dropped)) {
    const url = d?.candidate?.artifact?.url || d?.candidate?.media?.url || ''
    if (!url) continue
    if (d.reason === 'page_unavailable') unavailable.add(siteKey(url))
    pages.push(`${url} (${DROP_WORDS[d.reason] || String(d.reason || 'not confirmed').replace(/_/g, ' ')})`)
  }
  const parts = [
    full.length && `These sites are used as often as a course may use one site, so find pages on other sites: ${full.join(', ')}.`,
    unavailable.size && `Pages on these sites would not open for the checker, so prefer other sites: ${[...unavailable].join(', ')}.`,
    pages.length && `These pages could not be confirmed, so do not list them again: ${pages.join('; ')}.`,
  ].filter(Boolean)
  const text = parts.join(' ')
  return text.length > maxChars ? `${text.slice(0, maxChars).replace(/[;,]?\s+\S*$/, '')}...` : text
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
/**
 * A label or a choice held to its room, cut at a word (ptc2 2026-12-06: a spectrum's end read "people approv"): the
 * last whole word that fits, a dangling joining word or mark taken off; a single word longer than the room is cut
 * where it must be. Pure.
 */
export function labelText(value, max) {
  const text = words(value, Number.MAX_SAFE_INTEGER)
  if (text.length <= max) return text
  const head = text.slice(0, max + 1)
  const at = head.lastIndexOf(' ')
  let out = at > 0 ? head.slice(0, at) : text.slice(0, max)
  for (let i = 0; i < 3; i += 1) out = out.replace(/[\s,;:/(&-]+$/, '').replace(/\s+(and|or|but|nor|the|a|an|of|to|in|on|for|with|by|at|from|as|when|if|than|that|vs\.?)$/i, '')
  return out || text.slice(0, max)
}
// a column of a board (a poll's option, a prediction's choice) is named in 80 characters or fewer (the engine's
// workshop labels), under the script's own 90: a longer one made the compiler refuse the whole course
const LANE_LABEL_CHARS = 80
const OPTION_CHARS = Math.min(SCRIPT_LIMITS.option, LANE_LABEL_CHARS)
// a ranking's, a tree's and a pipeline's board title (the step's title) holds 120 characters, under the script's 140
const BOARD_TITLE_CHARS = 120
const choiceList = (value, max) => list(value).map((item) => labelText(String(item ?? ''), OPTION_CHARS)).filter(Boolean).slice(0, max)

/**
 * Choice i told apart from the choices its cut matched: the words from where it parts from each of them on. The whole
 * tail when it fits (as much of the shared start as the room leaves, the first letter raised), else the words around
 * where it parts. Pure. → label
 */
function choiceApart(full, i, size, cut) {
  const key = (s) => String(s).toLowerCase()
  const mine = full[i].split(' ')
  const parts = (other) => {
    const theirs = other.split(' ')
    let d = 0
    while (d < mine.length && d < theirs.length && key(mine[d]) === key(theirs[d])) d += 1
    return d
  }
  const d = Math.max(...full.filter((_, j) => j !== i && key(cut[j]) === key(cut[i])).map(parts))
  if (d >= mine.length) return cut[i]
  let s = 0
  while (s < d && mine.slice(s).join(' ').length > size && mine.slice(s, d + 1).join(' ').length > size) s += 1
  const label = labelText(mine.slice(s).join(' '), size)
  return s > 0 ? label.charAt(0).toUpperCase() + label.slice(1) : label
}

/**
 * A question's choices held to the room its board draws (a check's board: quiz.mjs QUIZ_LIMITS.choice, 60; ptc2 TEST
 * 2026-12-06, a latent.space post: one 70-character choice and the compiler refused the whole course). Each choice is
 * cut at a word (labelText); two the cut made the same are told apart by the words where they part (choiceApart), so
 * no choice is lost and the answer keeps pointing at its own choice (at: the answer as written, its text or its index,
 * or as cut). Two choices the same as written are no question. Pure. → { choices, at(answer) → index or -1 } | null
 */
export function fitChoices(value, size, max = SCRIPT_LIMITS.choices) {
  const key = (s) => String(s).toLowerCase()
  const full = list(value).map((item) => words(String(item ?? ''), Number.MAX_SAFE_INTEGER)).filter(Boolean).slice(0, max)
  if (new Set(full.map(key)).size !== full.length) return null
  const cut = full.map((text) => labelText(text, size))
  const choices = cut.map((label, i) => (cut.some((other, j) => j !== i && key(other) === key(label)) ? choiceApart(full, i, size, cut) : label))
  choices.forEach((label, i) => {
    // still the same as another (they part only in a mark): its place in the list tells it apart
    if (choices.some((other, j) => j !== i && key(other) === key(label))) choices[i] = `${labelText(full[i], size - 4)} (${i + 1})`
  })
  const at = (answer) => {
    if (typeof answer === 'number') return Number.isInteger(answer) && answer >= 0 && answer < full.length ? answer : -1
    const said = words(String(answer ?? ''), Number.MAX_SAFE_INTEGER)
    if (!said) return -1
    let i = full.findIndex((text) => key(text) === key(said))
    if (i < 0) i = choices.findIndex((label) => key(label) === key(said))
    if (i < 0) {
      const short = key(labelText(said, size))
      const hits = cut.map((label, j) => (key(label) === short ? j : -1)).filter((j) => j >= 0)
      if (hits.length === 1) [i] = hits
    }
    if (i < 0 && said.length >= 12) {
      // the answer written short, the opening of one choice only
      const hits = full.map((text, j) => (key(text).startsWith(key(said)) ? j : -1)).filter((j) => j >= 0)
      if (hits.length === 1) [i] = hits
    }
    return i
  }
  return { choices, at }
}

// at most 8 cards to place (the engine's quiz holds a question to 8 answer chips: a tree's cards, a flow's pieces)
const R2 = Object.freeze({ label: 80, rowLabel: 40, chips: [2, 8], rank: [3, 8], parents: [2, 5], cards: [3, 8], flow: [3, 6], decoys: 2, pieces: 8 })
const finite = (value) => (typeof value === 'number' ? value : Number(value))
const shortLabels = (value, max, size = R2.label) => {
  const seen = new Set()
  return list(value).map((item) => labelText(String(item ?? ''), size)).filter((label) => label && !seen.has(label.toLowerCase()) && seen.add(label.toLowerCase())).slice(0, max)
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
      const chips = list(raw.chips).filter(plain).map((c) => ({ label: labelText(c.label, R2.label), at: Math.round(finite(c.at)) }))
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
      const order = list(raw.answer).map((a) => items.find((item) => item.toLowerCase() === labelText(String(a ?? ''), R2.label).toLowerCase())).filter(Boolean)
      const ordered = order.length === items.length && new Set(order).size === items.length
      if (graded && !ordered) return null
      return { items, ...(ordered && { answer: order }) }
    }
    case 'tree': {
      const root = labelText(raw.root, R2.label)
      const parents = shortLabels(raw.parents, R2.parents[1]).filter((label) => label.toLowerCase() !== root.toLowerCase())
      if (!root || parents.length < R2.parents[0]) return null
      const taken = new Set([root, ...parents].map((n) => n.toLowerCase()))
      const cards = []
      // Muse Ember (TEST 2026-12-05) sometimes sends a check's tree cards as its answer: the same { label, under } list
      const given = list(raw.cards).length ? raw.cards : list(raw.answer).filter(plain).every((c) => c.under !== undefined) ? raw.answer : []
      for (const c of list(given).filter(plain)) {
        const label = labelText(c.label, R2.label)
        const at = parents.findIndex((p) => p.toLowerCase() === labelText(String(c.under ?? ''), R2.label).toLowerCase())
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
 * JSON text with a word outside its strings, the way Muse Ember now and then writes a long draft (ptc2 2026-12-06, the
 * latent.space post on TEST): Python's True, False and None for true, false and null, or a stray token between two
 * items ("}住所]"). Outside strings only: True/False/None become JSON's own, any other bare word goes; what is inside a
 * string is never touched, and what it reads is still checked like any draft. Pure. → text
 */
export function mendJsonWords(text) {
  const src = String(text ?? '')
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; out += ch; continue }
    // a letter inside a number (1e6) is the number's own
    if (/[\p{L}_]/u.test(ch) && !(/[eE]/.test(ch) && /[0-9.]/.test(src[i - 1] || ''))) {
      let j = i
      while (j < src.length && /[\p{L}\p{N}_]/u.test(src[j])) j += 1
      const word = src.slice(i, j)
      const json = { True: 'true', False: 'false', None: 'null', true: 'true', false: 'false', null: 'null' }[word]
      if (json) out += json
      i = j - 1
      continue
    }
    out += ch
  }
  return out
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

// one value of a call that did not read whole: the value itself, mended (mendJsonWords, parseClosedEarly), else for a
// list its whole items (wholeItems). → value | undefined
function readPiece(piece) {
  const text = String(piece ?? '').trim()
  if (!text) return undefined
  for (const t of [text, mendJsonWords(text)]) {
    const value = parseClosedEarly(t)
    if (value !== undefined) return value
  }
  if (text.startsWith('[')) {
    const items = wholeItems(text)
    return items?.length ? items : undefined
  }
  return undefined
}

/**
 * The whole items of a JSON list that broke off or broke inside (2026-12-06: a long course draft cut off at its token
 * limit, or one section spelled wrong, made the whole answer unreadable, and the draft was asked for again whole):
 * each top-level item read on its own, mended the way toolFields mends, the ones that still do not read left out (an
 * item cut off at the end among them). What is inside a string is never split. Pure. → plain items | null (no list)
 */
export function wholeItems(text) {
  const src = String(text ?? '')
  const start = src.indexOf('[')
  if (start < 0) return null
  const items = []
  const take = (piece) => {
    const t = piece.trim()
    if (!t) return
    for (const tryText of [t, mendJsonWords(t)]) {
      const value = parseClosedEarly(tryText)
      if (plain(value)) { items.push(value); return }
    }
  }
  let depth = 0
  let inString = false
  let escaped = false
  let from = start + 1
  for (let i = start + 1; i < src.length; i += 1) {
    const ch = src[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{' || ch === '[') depth += 1
    else if (ch === '}' || ch === ']') {
      if (depth === 0) { take(src.slice(from, i)); return items }
      depth -= 1
    } else if (ch === ',' && depth === 0) { take(src.slice(from, i)); from = i + 1 }
  }
  take(src.slice(from))
  return items
}

/**
 * A tool call's text that does not read as JSON, read field by field: each top-level field whose value reads (mended
 * as readPiece does; a list keeps its whole items) is kept, the rest left out. Pure. → object (empty when none reads)
 */
export function readBrokenObject(text) {
  const src = String(text ?? '')
  const start = src.indexOf('{')
  const out = {}
  if (start < 0) return out
  let depth = 0
  let inString = false
  let escaped = false
  let stringFrom = -1
  let lastString = null
  let key = null
  let valueFrom = -1
  const settle = (end) => {
    if (key !== null && valueFrom >= 0) {
      const value = readPiece(src.slice(valueFrom, end))
      if (value !== undefined && !(key in out)) out[key] = value
    }
    key = null
    valueFrom = -1
  }
  for (let i = start + 1; i < src.length; i += 1) {
    const ch = src[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') {
        inString = false
        if (stringFrom >= 0) { try { lastString = JSON.parse(src.slice(stringFrom, i + 1)) } catch { lastString = null } stringFrom = -1 }
      }
      continue
    }
    if (ch === '"') { inString = true; stringFrom = depth === 0 && valueFrom < 0 ? i : -1; continue }
    if (depth === 0 && valueFrom < 0 && ch === ':') { if (typeof lastString === 'string') { key = lastString; valueFrom = i + 1 } continue }
    if (ch === '{' || ch === '[') depth += 1
    else if (ch === '}' || ch === ']') {
      if (depth === 0) { settle(i); return out }
      depth -= 1
    } else if (ch === ',' && depth === 0) { settle(i); lastString = null }
  }
  settle(src.length)
  return out
}

/**
 * A draft answer with no section that reads, mended before the draft is asked for again (2026-12-06 cost trim: the
 * second ask spent another full draft): its sections read item by item from the call's own text (a call that did not
 * read whole, a sections field spelled as text that does not read, or the call written out as plain text), each
 * section kept only with its steps. Mended only when at least `need` sections come back whole (the fewest the length
 * allows), so a draft cut off after one section is still asked for again. Pure. → the draft's fields | null
 */
export function mendDraft(response, input, { need = PUBLIC_BUILD_LIMITS.sections[0] } = {}) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const texts = [
    typeof response?.rawArguments === 'string' ? response.rawArguments : '',
    typeof json?.arguments === 'string' ? json.arguments : '',
    content.filter((part) => part?.type === 'text').map((part) => String(part.text || '')).join(''),
    typeof response?.message?.content === 'string' ? response.message.content : '',
  ].filter((t) => t && t.includes('"sections"'))
  const usable = (sections) => list(sections).filter((s) => plain(s) && Array.isArray(s.steps) && s.steps.length > 0)
  const asked = plain(input) ? input : {}
  const candidates = [
    ...(typeof asked.sections === 'string' ? [{ fields: {}, sections: wholeItems(asked.sections) }] : []),
    ...texts.map((t) => { const fields = readBrokenObject(t); return { fields, sections: fields.sections } }),
  ]
  // the read that keeps the most whole sections
  const best = candidates.map((c) => ({ ...c, sections: usable(c.sections) })).sort((a, b) => b.sections.length - a.sections.length)[0]
  if (!best || best.sections.length < Math.max(1, need)) return null
  const fields = { ...best.fields }
  // what the call's own fields read already stands (a field still spelled as text is left to the mended read)
  for (const [k, v] of Object.entries(asked)) {
    if (k === 'sections' || v === undefined) continue
    if (typeof v === 'string' && !['title', 'summary', 'badgeName'].includes(k)) continue
    fields[k] = v
  }
  return { ...fields, sections: best.sections.slice(0, PUBLIC_BUILD_LIMITS.sections[1]) }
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
      // named fields after it the call did not send itself
      // (and now and then with the call's own closing brace still on the end: "[...], \"finale\": {...}}", the cause of
      // the latent.space post's empty drafts on TEST, ptc2 2026-12-06), so it is read both with and without one more
      // last, the same text with its stray words mended (mendJsonWords: Python's True, a token between two items)
      const tries = [text, mendJsonWords(text)].flatMap((t) => [`{${JSON.stringify(key)}:${t}}`, `{${JSON.stringify(key)}:${t}`])
      const rest = tries.map((spelled) => parseClosedEarly(spelled)).find((value) => plain(value) && key in value)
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

/** What taught a question (teach before you test, course-teach.mjs): the exhibit's title and its words, when given. */
const taughtOf = (raw) => ({
  ...(words(raw?.taughtBy, SCRIPT_LIMITS.title) && { taughtBy: words(raw.taughtBy, SCRIPT_LIMITS.title) }),
  ...(sentences(raw?.taughtAs, SCRIPT_LIMITS.text) && { taughtAs: sentences(raw.taughtAs, SCRIPT_LIMITS.text) }),
})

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
    const q = { type: raw.type, prompt, ...kept, teaches: FIT_KINDS[raw.teaches]?.includes(kind) ? raw.teaches : KIND_TEACHES[kind], ...taughtOf(raw) }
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
    // held to a check board's room (60), each answer kept on its own choice as the choice now reads
    const fit = fitChoices(raw.choices, QUIZ_LIMITS.choice, SCRIPT_LIMITS.choices)
    if (!fit || fit.choices.length < 2) return null
    const answers = (raw.type === 'multi' ? list(raw.answer) : [raw.answer]).map(fit.at)
    if (!answers.length || answers.some((at) => at < 0)) return null
    q.choices = fit.choices
    q.answer = raw.type === 'multi' ? [...new Set(answers)].map((at) => fit.choices[at]) : fit.choices[answers[0]]
  }
  if (words(raw.explain, SCRIPT_LIMITS.prompt)) q.explain = words(raw.explain, SCRIPT_LIMITS.prompt)
  // a one-answer question teaches one fact (recall): a concept it cannot teach (the fit table) is left off, not kept wrong
  if (TEACHES.includes(raw.teaches) && FIT_KINDS[raw.teaches]?.includes('check')) q.teaches = raw.teaches
  Object.assign(q, taughtOf(raw))
  const cites = cite(raw.citeIds)
  return { question: q, cites }
}

/**
 * The steps of one part (overview, a section or the finale) from what the agent wrote: sources only by the ids of
 * confirmed ones, every id and interaction made by code. ctx: { sources, eraId, part, read, check }.
 * → { steps, dropped: [{ what, why }] }
 */
/**
 * The kind of a step the draft wrote without one (Muse Ember, TEST 2026-12-05: a draft whose step keys came back in
 * alphabetical order with "kind" left out, every exhibit lost): only a shape no other kind has is read. An exhibit
 * is the one step with whatChanged or whyItMattered; a chapter the one with a headline and no prompt. Anything else
 * stays without a kind and is dropped as before. Pure. → kind | undefined
 */
export function kindOfUnnamed(raw) {
  if (!plain(raw) || raw.kind !== undefined) return raw?.kind
  if (typeof raw.whatChanged === 'string' || typeof raw.whyItMattered === 'string') return 'exhibit'
  if (typeof raw.headline === 'string' && raw.prompt === undefined && raw.artifactIds === undefined) return 'chapter'
  return undefined
}

/** An exhibit's key facts as written: short sentences, at most KEY_FACTS_DRAFTED of them, none twice. */
const KEY_FACTS_DRAFTED = 4
const keyFactsOf = (raw) => [...new Set(list(raw).map((f) => sentences(f, SCRIPT_LIMITS.text)).filter(Boolean))].slice(0, KEY_FACTS_DRAFTED)

export function partSteps(rawSteps, ctx) {
  const { sources, eraId, part } = ctx
  const artifacts = new Map(list(sources?.artifacts).map((a) => [a.id, a]))
  const quotes = new Map(list(sources?.quotes).map((q) => [q.id, q]))
  const videos = new Map(list(sources?.videos).map((v) => [v.id, v]))
  const shown = (a) => {
    const { id: _id, excerpt: _page, provided: _p, resourceId: _r, sha256: _h, role: _role, ...artifact } = a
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
  for (const given of list(rawSteps)) {
    const raw = plain(given) && given.kind === undefined ? { ...given, kind: kindOfUnnamed(given) } : given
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
    // a practice question's nudge after a wrong try (assessment.mjs practiceHint); a section check (the badge's) has none
    const hint = typeof raw.hint === 'string' && raw.hint.trim() ? { hint: words(raw.hint, HINT_CHARS) } : {}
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
          ...(keyFactsOf(raw.keyFacts).length && { keyFacts: keyFactsOf(raw.keyFacts) }),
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
        steps.push({ ...base, kind: 'spectrum', interactionId: base.id, teaches: 'stance', prompt, labels: labels.length === 2 ? labels.map((l) => labelText(l, R2.rowLabel)) : ['Not sure', 'Very sure'] })
        break
      }
      case 'predict': {
        // the answer found as written (a long one was cut mid-word before and then matched no choice cut at a word)
        const fit = fitChoices(raw.choices, OPTION_CHARS, SCRIPT_LIMITS.choices)
        const choices = fit ? fit.choices : []
        const prompt = words(raw.prompt, SCRIPT_LIMITS.prompt)
        const reveal = sentences(raw.reveal, SCRIPT_LIMITS.text)
        const answer = fit ? choices[fit.at(raw.answer)] : undefined
        if (!prompt || choices.length < 2 || !answer || !reveal) { dropped.push({ what: base.id, why: 'incomplete prediction' }); continue }
        const cites = cite(raw.citeIds)
        // a guess: "Your guess", never scored, its reveal straight after; it comes after the exhibit that teaches its answer (teachFirst)
        steps.push({ ...base, title: 'Your guess', interactionId: base.id, ...teaches, prompt, choices, answer, reveal, ...(cites.length && { cites }) })
        break
      }
      case 'check': {
        const made = questionOf(raw.question, cite)
        if (!made) { dropped.push({ what: base.id, why: 'incomplete question' }); continue }
        // a one-question check's concept is the step's (the agent may name it on the step or on its question)
        const { teaches: onQuestion, ...question } = made.question
        const concept = teaches.teaches || onQuestion
        steps.push({ ...base, title: words(raw.title || made.question.prompt, SCRIPT_LIMITS.title), interactionId: base.id, ...(concept && { teaches: concept }), ...hint, question, ...(made.cites.length && { cites: made.cites }) })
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
        steps.push({ ...base, title: labelText(raw.title || prompt, BOARD_TITLE_CHARS), interactionId: base.id, teaches: concept, ...(truth && hint), prompt, ...fields, ...(cites.length && { cites }) })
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
  // the overview opens on a board (withWarmUp: the agent's own, else the warm-up), so the length and every fix count it
  const overviewEra = { id: 'opening', title: words(input?.title, SCRIPT_LIMITS.title) || 'The course', span: '', palette: { ...ERA_PALETTES.opening } }
  parts.push({ sectionId: 'overview', kind: 'overview', title: 'Overview', era: overviewEra, steps: withWarmUp([...(disclaimer ? [disclaimer] : []), ...overview.steps], overviewEra) })
  list(input?.sections).slice(0, PUBLIC_BUILD_LIMITS.sections[1]).forEach((raw, i) => {
    if (!plain(raw)) return
    const sectionId = `s${i + 1}`
    const ctx = { sources, eraId: sectionId, part: sectionId, read: `${sectionId}-read`, check: `${sectionId}-check` }
    const made = partSteps(raw.steps, ctx)
    dropped.push(...made.dropped.map((d) => ({ ...d, section: sectionId })))
    const check = eraCheckStep(raw.check, { ...ctx, before: made.steps.map((step) => interactionKindOf(step)).filter(Boolean) })
    // the section's title and span are drawn on its slates (the door, every kicker): bare web names cut there too
    const hosts = sourceHosts(sources)
    // a section the agent left untitled is named from its own content (its first chapter's headline), never "Part 2"
    const title = words(scrubBareHosts(words(raw.title, SCRIPT_LIMITS.title), hosts), SCRIPT_LIMITS.title) ||
      words(scrubBareHosts(sectionTitleFrom(made.steps, i + 1, { max: SCRIPT_LIMITS.title }), hosts), SCRIPT_LIMITS.title) || `Part ${i + 1}`
    parts.push({ sectionId, kind: 'section', title, era: { id: sectionId, title, span: words(scrubBareHosts(words(raw.span, 60), hosts), 60), palette: sectionPalette(raw.palette, raw.colors, i) }, steps: [...made.steps, ...(check ? [check] : [])] })
  })
  const headline = words(input?.finale?.headline, SCRIPT_LIMITS.title) || 'What you now know'
  parts.push({ sectionId: 'finale', kind: 'finale', title: 'Finale', era: null, steps: [{ id: 'finale', kind: 'finale', era: 'opening', title: headline, headline, ...(words(input?.finale?.body, SCRIPT_LIMITS.text) && { body: words(input.finale.body, SCRIPT_LIMITS.text) }) }] })
  return { title: words(input?.title, SCRIPT_LIMITS.title) || 'A short course', summary: words(input?.summary, 300), badgeName: words(input?.badgeName, 80), parts, dropped }
}

/**
 * The kinds the opening may already start on: a poll, a where-you-stand spectrum, a guess. Anyone answers them and they
 * are never scored (course-quality.mjs openingBeatItem's fixHint names the spectrum and the prediction).
 */
// Only a spectrum: its gate is soft (course-compile.mjs SOFT_KINDS), so Next is lit on the first screen. A poll's or a
// guess's gate holds Next until an answer (2026-12-13: a quick run opening on a locked guess refused every press of
// Next), so an opening that starts on one gets the spectrum in front of it.
const WARM_UP_KINDS = new Set(['spectrum'])
const OPENING_BOARD_KINDS = new Set(['poll', 'spectrum', 'predict'])

/**
 * The warm-up a course opens on when its steps have none (edges A4, 2026-12-13): the catalog bar (course-quality.mjs
 * 'opening-beat') asks for a board anyone can answer in the first two stops a learner plays, and the agent's draft often
 * opened on chapters alone, so a course built here could never be listed. A "Before we start" spectrum (where do you
 * stand), the shape the library courses open with (course-opening.mjs warmUpStop), after the opening's leading chapters
 * (the disclaimer stays first). → { at, step }, or null when the opening's boards right after those chapters (polls,
 * guesses, spectrums) already hold a spectrum. Pure.
 */
export function warmUpStep(steps, opening = null) {
  const all = list(steps)
  const era = opening?.id || 'opening'
  let at = 0
  while (at < all.length && all[at]?.kind === 'chapter' && (all[at]?.era == null || all[at].era === era)) at += 1
  if (all.some((s) => s?.id === 'overview-warmup')) return null
  // the opening's own boards right after the chapters: a spectrum among them opens the course (openingFirst moves it
  // first); a poll or a guess alone does not
  for (let j = at; j < all.length && OPENING_BOARD_KINDS.has(all[j]?.kind); j += 1) if (WARM_UP_KINDS.has(all[j].kind)) return null
  const topic = opening?.title && opening.title !== 'The course' ? opening.title : ''
  const prompt = words(topic ? `Before we start: how much do you already know about ${topic}?` : 'Before we start: how much do you already know about this?', SCRIPT_LIMITS.prompt)
  return { at, step: { id: 'overview-warmup', kind: 'spectrum', era, title: 'Where do you stand?', interactionId: 'overview-warmup', teaches: 'stance', prompt, labels: ['Just starting', 'I know it well'] } }
}

/** The steps with warmUpStep's board put in, or the same array when the opening already starts on one. Pure. */
export function withWarmUp(steps, opening = null) {
  const warm = warmUpStep(steps, opening)
  if (!warm) return steps
  const all = list(steps)
  return [...all.slice(0, warm.at), warm.step, ...all.slice(warm.at)]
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
  // every course opens on something to do (edges A4, 2026-12-13): the catalog's opening beat needs a board anyone can
  // answer in the first stops, and a draft without the overview's poll (or with the overview discarded) had none
  const warm = warmUpStep(steps, opening)
  if (warm) steps.splice(warm.at, 0, warm.step)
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

/**
 * What a draft answer held, in shape only (ptc2 2026-12-06: drafts came back empty with nothing to say why): whether
 * the tool was called, its fields, what its sections were (a list and how long, text and whether it reads as JSON),
 * how much plain text came instead and why the answer stopped. Never the agent's words. Pure.
 */
export function draftShapeOf(response, input) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  const tool = content.find((part) => part?.type === 'tool_use')
  const raw = tool?.input
  const text = content.filter((part) => part?.type === 'text').map((part) => String(part.text || '')).join('') || (typeof response?.message?.content === 'string' ? response.message.content : '')
  const sectionsOf = (value) => {
    if (Array.isArray(value)) return { type: 'array', length: value.length, plain: value.filter(plain).length, withSteps: value.filter((s) => plain(s) && Array.isArray(s.steps) && s.steps.length).length }
    if (typeof value === 'string') {
      let reads = true
      let at = null
      try { JSON.parse(value) } catch (error) { reads = false; at = /position (\d+)/.exec(String(error?.message || ''))?.[1] ?? null }
      return { type: 'string', length: value.length, reads, ...(at !== null && { breaksAt: Number(at) }) }
    }
    return { type: value === undefined ? 'missing' : value === null ? 'null' : typeof value }
  }
  return {
    tool: Boolean(tool), ...(tool?.name && { name: String(tool.name).slice(0, 60) }),
    keys: plain(raw) ? Object.keys(raw).slice(0, 12) : [], read: plain(input) ? Object.keys(input).slice(0, 12) : [],
    sections: sectionsOf(plain(raw) ? raw.sections : undefined), textChars: text.length,
    ...((json?.stop_reason || json?.finish_reason) && { stop: String(json.stop_reason || json.finish_reason).slice(0, 40) }),
  }
}

/** What the course compiler said, short: each problem's code and message (at most six, 200 characters each). Pure. */
export const compileProblems = (problems) => list(problems).slice(0, 6).map((p) => ({ ...(p?.code && { code: String(p.code).slice(0, 60) }), message: String(p?.message || p?.code || p || '').slice(0, 200) }))

/** A failed build's details kept on its draft: the stage, empty answers' shapes and the compiler's problems. Pure. */
export function failureDetails(error) {
  const details = error?.details
  if (!plain(details)) return null
  const out = {}
  if (typeof details.stage === 'string') out.stage = details.stage.slice(0, 40)
  if (Array.isArray(details.empty)) out.empty = details.empty.slice(0, 3)
  if (Array.isArray(details.problems)) out.problems = compileProblems(details.problems)
  for (const key of ['webSearch', 'confirmed']) if (details[key] !== undefined) out[key] = details[key]
  return Object.keys(out).length ? out : null
}

// A web name written without https:// or www. (cleanScript catches those), as spam is: "cheap-pills.shop",
// "bit.ly/x". Lowercase endings only, so ASP.NET and Node.js stay; an email address goes whole.
const BARE_HOST = /(^|[^\w@./-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|io|co|ai|app|dev|info|biz|me|ly|gg|tv|xyz|shop|store|site|online|top|club|link|click|live|pro|cc|ws|to|us|uk|ru|cn|de|fr|in|ca|au|eu|gl|page|blog|news|tech|space|website|vip|win|bet|casino|loan|money)(?![\w.-]*[\w-])(?:\/[^\s<>"'()]*)?)/gi
const EMAIL = /[\w.+-]+(@[\w-]+(?:\.[\w-]+)+)?/g
const HOLDS_SOURCE = new Set(['id', 'kind', 'era', 'pathStepId', 'interactionId', 'url', 'source', 'image', 'cites', 'artifact', 'artifacts', 'media', 'quote', 'credits', 'scene'])
/** Text with every bare web name not of a confirmed source cut to its first word, and every email address cut. */
export function scrubBareHosts(value, allowed = new Set()) {
  if (typeof value === 'string') {
    return value.replace(EMAIL, (found, at) => (at ? '' : found)).replace(BARE_HOST, (found, lead, host) => {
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
// the site a source is on (its registrable domain), for the per-site limit the quality gate keeps
const siteKey = (url) => registrableDomain(url) || String(url || '')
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
const badgeNameFits = (title, badgeName, basedOn = null) => !checkBadge({ title, badgeName, issuer: 'the author', basedOn }).problems.some((p) => p.field === 'badgeName')
/** The course title cut to a badge name: whole words only, so it stays a short form of the title. */
const badgeFromTitle = (title) => (title.length <= BADGE_NAME_MAX ? title : title.slice(0, BADGE_NAME_MAX + 1).replace(/(?<!\s)\s+\S*$/, '').trim())
const claimsAuthority = (text, slatebox = 'product') => claimedAuthority(text, { brands: [], slatebox }).length > 0
const asTitle = (topic) => words(topic, SCRIPT_LIMITS.title).replace(/^./, (c) => c.toUpperCase())
/** The fallback when no candidate title can be used even rewritten (never a failed build over a title). */
export const FALLBACK_TITLE = 'A short course'
/**
 * The course's title: the one the agent wrote when it claims no authority; else the spine source's own title (a course
 * from the person's material), else the topic; else the first of those rewritten without what claims an authority
 * (withoutAuthority). A build never fails on its title alone. slatebox: how the title may name Slatebox
 * (slateboxUseOf: the product taught always; its author too when the sources are Slatebox's own pages). → string
 */
export function courseTitle({ made = '', source = '', topic = '', slatebox = 'product', hosts = new Set() } = {}) {
  const tidy = (value) => asTitle(scrubBareHosts(value, hosts))
  const candidates = [scrubBareHosts(made, hosts), tidy(source), tidy(topic)].map((t) => words(t, SCRIPT_LIMITS.title))
  const fits = candidates.find((t) => t && !claimsAuthority(t, slatebox))
  if (fits) return fits
  for (const t of candidates) {
    const rewritten = asTitle(withoutAuthority(t, { slatebox }))
    if (rewritten.length >= 3 && !claimsAuthority(rewritten, slatebox)) return rewritten
  }
  return FALLBACK_TITLE
}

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
 * Questions framed with their moment (course-quality.mjs canvas.question, which the gate reads off the compiled
 * slates): a question the agent gave a camera journey that asks it without its moment in view loses that journey, so
 * the default journey frames it, or is asked in context (question-in-context: the item's own two fix hints), then the
 * step before it loses its journey when that is not enough. Kept only when the item then passes and nothing else starts failing; the
 * words and the steps never change. Pure. → { parts, cleared: [stepId] }
 */
const UNFRAMED = /^Asked without its moment in view: (.*?)(?: and \d+ more)?\.$/
export function frameQuestions(parts, { sources, sensitive = [], minutes, now = Date.now() } = {}) {
  const verdict = (candidate) => {
    try {
      const made = scriptFrom(candidate, { sources, sensitive })
      const compiled = compileDraft(made.script, made.path)
      if (!compiled.ok) return null
      const { items } = courseQuality({ script: made.script, minutes, sensitive, producerKinds: BUILDER_KINDS, now, compiled: compiled.compiled })
      const failing = new Set(items.filter((item) => !item.pass && item.severity === 'error' && item.id !== 'rubric').map((item) => item.id))
      const question = items.find((item) => item.id === 'canvas.question')
      const ids = question && !question.pass ? (UNFRAMED.exec(String(question.detail || ''))?.[1] || '').split(', ').filter(Boolean) : []
      return { failing, ids }
    } catch {
      return null
    }
  }
  const before = verdict(list(parts))
  if (!before || !before.failing.has('canvas.question')) return { parts: list(parts), cleared: [] }
  let current = list(parts)
  let state = before
  const cleared = []
  const without = (candidate, ids) => candidate.map((part) => ({ ...part, steps: part.steps.map((step) => {
    if (!ids.has(step.id) || !step.journey) return step
    const { journey: _journey, ...rest } = step
    return rest
  }) }))
  // the item's other fix: the question pulled back with its moment first (the question-in-context preset)
  const inContext = (candidate, ids) => candidate.map((part) => ({ ...part, steps: part.steps.map((step) => (ids.has(step.id) ? { ...step, journey: { ...(step.journey || {}), before: ['question-in-context'] } } : step)) }))
  for (let round = 0; round < 4 && state.failing.has('canvas.question') && state.ids.length; round += 1) {
    // the unframed steps' own journeys first; then each asked in context; then the journey of the step just before each
    const flat = current.flatMap((part) => part.steps.map((step) => step.id))
    const own = new Set(state.ids.filter((id) => current.some((p) => p.steps.some((st) => st.id === id && st.journey))))
    const prev = new Set(state.ids.map((id) => flat[flat.indexOf(id) - 1]).filter(Boolean))
    const asked = new Set(state.ids.filter((id) => flat.includes(id)))
    let next = null
    for (const [ids, change] of [[own, without], [asked, inContext], [prev, without]]) {
      if (!ids.size) continue
      const candidate = change(current, ids)
      const after = verdict(candidate)
      if (!after || [...after.failing].some((id) => !state.failing.has(id)) || after.ids.length >= state.ids.length) continue
      next = { candidate, after, ids }
      break
    }
    if (!next) break
    current = next.candidate
    state = next.after
    cleared.push(...next.ids)
  }
  if (state.failing.has('canvas.question')) return { parts: list(parts), cleared: [] }
  return { parts: current, cleared }
}

/**
 * Teach before you test (owner 2026-12-08): a question that asks what no earlier stop taught (course-teach.mjs
 * teachBeforeTest on the compiled draft) is mended, never refused (the bar never refuses), and the person is told what
 * changed (taughtFirstNote). Never ask what was not covered (owner 2026-12-13): a guess, an estimate or a practice
 * board with an answer is held to it too, so it is mended the same way. In order:
 *   - a question whose teaching exhibit (taughtBy) comes after it moves into the first section check after that
 *     exhibit, when its own check keeps at least one question;
 *   - a guess, estimate or practice board asked before its section's first exhibit moves to just after that exhibit;
 *   - a question that named no taught words names the sentence of an earlier exhibit that says its answer (the one
 *     holding most of the answer's words, at least half of them), and that exhibit as taughtBy;
 *   - what is still missing goes into the room of the exhibit that teaches it (taughtBy when it comes first, else the
 *     last exhibit before the question) as a key fact: the question's own taughtAs words, or a timeline chip's date
 *     ("Apollo 11: 1969"). An explanation or a guess's reveal is never copied there: it is released only once the
 *     learner answers. A guess still untaught keeps the item failing, and the author is told what to teach first.
 * Kept only when fewer questions are then untaught, the course still compiles, and no other gate item starts failing.
 * Pure. → { parts, taught: [{ sectionId, stepId, exhibit, question, line?, moved? }] }
 */
export function teachFirst(parts, { sources, sensitive = [], minutes = null, now = Date.now() } = {}) {
  const run = (candidate) => {
    try {
      const made = scriptFrom(candidate, { sources, sensitive })
      const compiled = compileDraft(made.script, made.path)
      if (!compiled.ok) return null
      const { problems } = teachBeforeTest(compiled.compiled, { script: made.script, path: made.path })
      const failing = new Set(courseQuality({ script: made.script, minutes, sensitive, producerKinds: BUILDER_KINDS, now }).items.filter((item) => !item.pass && item.severity === 'error').map((item) => item.id))
      return { problems, failing }
    } catch {
      return null
    }
  }
  const before = run(list(parts))
  if (!before || !before.problems.length) return { parts: list(parts), taught: [] }
  const out = list(parts).map((p) => ({ ...p, steps: structuredClone(list(p.steps)) }))
  const taught = []
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
  const flat = () => out.flatMap((part) => part.steps.map((step) => ({ part, step })))
  // a guess, an estimate or a practice board is its own question: what is named on it is written back to the step
  const questionAt = (step, index) => (step.kind === 'eraCheck' ? list(step.questions)[index] : step.kind === 'check' ? step.question : asksAnswer(step) ? stepQuestion(step) : null)
  const named = (step, q) => { if (asksAnswer(step) && q) { step.taughtAs = q.taughtAs; if (q.taughtBy) step.taughtBy = q.taughtBy } }
  // 1. a question asked before the exhibit it names moves to the first section check after that exhibit
  for (const problem of [...before.problems].reverse()) {
    const all = flat()
    const at = all.findIndex((f) => f.step.id === problem.stepId)
    const from = all[at]?.step
    const q = from && questionAt(from, problem.question)
    if (!q?.taughtBy || from.kind !== 'eraCheck' || list(from.questions).length < 2) continue
    const teacher = all.findIndex((f) => f.step.kind === 'exhibit' && (same(f.step.title, q.taughtBy) || f.step.id === q.taughtBy))
    if (teacher < at) continue
    const into = all.slice(teacher).find((f) => f.step.kind === 'eraCheck')
    if (!into || into.step === from || list(into.step.questions).length >= PUBLIC_BUILD_LIMITS.eraQuestions[1]) continue
    from.questions = from.questions.filter((x) => x !== q)
    into.step.questions = [...list(into.step.questions), q]
    taught.push({ sectionId: into.part.sectionId, stepId: into.step.id, exhibit: all[teacher].step.title, question: into.step.questions.length - 1, moved: true })
  }
  // 1b. a guess, an estimate or a practice board asked before its section's first exhibit goes just after that exhibit
  for (const problem of before.problems.filter((p) => p.guess)) {
    const part = out.find((p) => p.steps.some((x) => x.id === problem.stepId))
    if (!part) continue
    const at = part.steps.findIndex((x) => x.id === problem.stepId)
    if (part.steps.slice(0, at).some((x) => x.kind === 'exhibit')) continue
    const next = part.steps.findIndex((x, k) => k > at && x.kind === 'exhibit')
    if (next < 0) continue
    const [step] = part.steps.splice(at, 1)
    part.steps.splice(next, 0, step)
    taught.push({ sectionId: part.sectionId, stepId: step.id, exhibit: part.steps[next - 1].title, question: 0, moved: true })
  }
  // 2 and 3: name the words that teach it, then teach what is still missing in an earlier exhibit
  const placed = run(out)
  for (const problem of (placed || before).problems) {
    const all = flat()
    const at = all.findIndex((f) => f.step.id === problem.stepId)
    if (at < 0) continue
    const { part, step } = all[at]
    const q = questionAt(step, problem.question)
    if (!plain(q)) continue
    const earlier = all.slice(0, at).filter((f) => f.step.kind === 'exhibit')
    // no taught words named, or only a scrap of them (course-teach.mjs TAUGHT_AS_WORDS): name the sentence that says it
    if ((!q.taughtAs || teachWords(q.taughtAs).length < TAUGHT_AS_WORDS) && problem.missing.some((m) => m.kind === 'unnamed')) {
      const found = teachingSentence(q, earlier.map((f) => f.step))
      if (found) {
        q.taughtAs = found.sentence
        q.taughtBy = found.exhibit.title
        named(step, q)
        taught.push({ sectionId: earlier.find((f) => f.step === found.exhibit).part.sectionId, stepId: step.id, exhibit: found.exhibit.title, question: problem.question, named: true })
      }
    }
    const room = earlier.find((f) => q.taughtBy && (same(f.step.title, q.taughtBy) || f.step.id === q.taughtBy))
      || [...earlier].reverse().find((f) => f.part === part) || earlier.at(-1)
    if (!room) continue
    const lines = []
    for (const m of problem.missing) {
      if (m.kind === 'phrase') lines.push(m.text)
      else if (m.kind === 'token' && q.type === 'place') lines.push(`${m.text}.`)
    }
    const keyFacts = list(room.step.keyFacts)
    for (const line of [...new Set(lines.map((l) => sentences(l, SCRIPT_LIMITS.text)).filter(Boolean))]) {
      if (keyFacts.includes(line) || keyFacts.length >= KEY_FACTS_MAX || exhibitSays(room.step, line)) continue
      keyFacts.push(line)
      taught.push({ sectionId: room.part.sectionId, stepId: step.id, exhibit: room.step.title, question: problem.question, line })
    }
    if (keyFacts.length) room.step.keyFacts = keyFacts
  }
  if (!taught.length) return { parts: list(parts), taught: [] }
  const after = run(out)
  if (!after || after.problems.length >= before.problems.length || [...after.failing].some((id) => !before.failing.has(id))) return { parts: list(parts), taught: [] }
  return { parts: out, taught: taught.filter((t) => t.line || t.moved) }
}

/** Whether an exhibit already says these words (its story or its key facts). */
const exhibitSays = (x, line) => [x.whatChanged, x.whyItMattered, x.quote?.text, ...list(x.keyFacts)].some((t) => String(t || '').toLowerCase().includes(String(line).toLowerCase().replace(/\.$/, '')))
/**
 * The sentence of an earlier exhibit that says a question's answer: the one holding most of the answer's words (at
 * least half of them, and every number the answer is). A false statement is never "said" by a sentence. → { exhibit,
 * sentence } | null
 */
export function teachingSentence(q, exhibits) {
  const target = teachWords(answerWords(q))
  if (!target.length) return null
  const nums = target.filter((w) => /^\d/.test(w))
  let best = null
  for (const x of list(exhibits)) {
    for (const block of [x.whatChanged, x.whyItMattered, ...list(x.keyFacts)]) {
      for (const sentence of String(block || '').split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean)) {
        const has = new Set(teachWords(sentence))
        if (nums.some((n) => !has.has(n))) continue
        const share = target.filter((w) => has.has(w)).length / target.length
        if (share >= 0.5 && (!best || share > best.share)) best = { exhibit: x, sentence, share }
      }
    }
  }
  return best && { exhibit: best.exhibit, sentence: best.sentence }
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
      badge: { name: words(final.badgeName || title, BADGE_NAME_MAX), color: HEX6.test(accent || '') ? accent : '#5b3fd6', criteria: 'Finished every part of the course and passed each section check.', ...(list(final.basedOn).length && { basedOn: structuredClone(final.basedOn) }) },
      recertMonths: 0,
      // "Based on <title> by <author>": the person's own posts, notes or slates this course was made from
      ...(list(final.basedOn).length && { basedOn: structuredClone(final.basedOn) }),
    },
    steps,
    script,
  }
}

// A step id or a path stop's: overview-2, s1-3, s2-check, s1-read-2, finale, a revision's steps (s1r1-3, overviewr2-1:
// revise numbers its part `${sectionId}r${n}`) and a changed component's (overviewc1-1: change numbers it
// `${sectionId}c${n}`; a TEST walk, 2026-12-14, saw a guess added to the overview fixed on s1 instead)
const STEP_OF_SECTION = /^(overview|finale|s[1-4])(?:[rc]\d+)?(?:-|$)/
/** The section a script step belongs to, from its id. */
const sectionOfStep = (stepId) => (typeof stepId === 'string' ? STEP_OF_SECTION.exec(stepId)?.[1] || null : null)
/** The first section an item's words name: a step id (schema, cites, links) or a section's title (era checks). */
export function sectionNamed(detail, sections) {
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
 * → { ok, usable, meetsBar, items: [{ id, label, pass, severity, detail?, fixHint?, fix?: { action: 'revise'|'keep', sectionId, message? } }] }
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
      // teach before you test: the section of the question its detail names first
      case 'teach-before-test': return revise(named(item) || bodies[0]?.sectionId, item, `${item.fixHint || item.label} ${item.detail || ''}`.trim())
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
  // publish refuses on every step that rests on facts and names no source (validateScript requireCites: an estimate
  // or a chapter, not only the questions courseQuality's cites item reads). A TEST walk (2026-12-06) told the person
  // "share it by link now" while publish refused on the overview's estimate: the checklist carries them too.
  const uncited = list(final.problems).filter((p) => p.code === 'cites_required' || p.code === 'cites')
  if (uncited.length && !items.some((item) => item.id === 'cites' && !item.pass)) {
    const item = { id: 'cites', pass: false, severity: 'error', label: 'Every step that states facts cites a source in the course', detail: uncited.slice(0, 3).map((p) => p.message).join(' '), fixHint: 'Point each step named here at the source it rests on (one of the course\'s artifacts).' }
    const fix = revise(named(item), item, `${item.fixHint} ${item.detail}`)
    items.push(fix ? { ...item, fix } : item)
  }
  // and anything else publish would refuse on (forPublish: the slates, the policy, the title and badge rules): the
  // checklist and the coaching never say "share it by link now" for a course publish would turn down
  const other = list(final.problems).filter((p) => p.code !== 'cites_required' && p.code !== 'cites' && p.code !== 'contrast' && p.code !== 'cite_unknown')
  if (other.length) items.push({ id: 'publish_ready', pass: false, severity: 'error', label: 'The course holds together for publishing', detail: other.slice(0, 3).map((p) => p.message).join(' '), fixHint: 'Revise or discard the section named here, then check again.' })
  // ok: it meets the catalog's bar too; usable: nothing outside the bar fails, so it publishes link only and is shared
  // with the author's team (the bar governs only the public catalog listing: course-quality.mjs qualityBar)
  const bar = qualityBar({ items })
  // what the page shows: the detail keeps its step ids (the fixes and manualFixOf find the step by them), said names
  // each step by its own words (a TEST walk, 2026-12-06, showed "Missing or unknown cite: s1r2-2." to the author)
  const shown = items.map((item) => (item.detail ? { ...item, said: detailForPerson(item.detail, final.script) } : item))
  return { ok: items.every((item) => item.pass || item.severity !== 'error'), usable: bar.usable, meetsBar: bar.meetsBar, items: shown }
}

/**
 * A knowledge check's questions that name no source, as publish refuses them: ONE problem per check, its questions
 * listed in it, so the checklist names the check once (a TEST walk, 2026-12-06, read the check's name again for every
 * question, and one check's questions filled all three of the item's lines).
 */
export function uncitedQuestionProblems(steps) {
  const problems = []
  for (const step of list(steps).filter((s) => s && s.kind === 'eraCheck')) {
    const nums = list(step.questions).map((q, i) => (Array.isArray(q?.cites) && q.cites.length ? 0 : i + 1)).filter(Boolean)
    if (!nums.length) continue
    const which = nums.length === 1 ? `question ${nums[0]} cites the source it rests on` : `questions ${nums.slice(0, -1).join(', ')} and ${nums.at(-1)} each cite the source they rest on`
    problems.push({ code: 'cites_required', stepId: step.id, message: `${step.id}: ${which}.` })
  }
  return problems
}

/** An item's detail as the author reads it: each step id named by the step's own words, any other internal id left out. */
export function detailForPerson(detail, script) {
  const steps = Array.isArray(script?.steps) ? script.steps.filter((st) => st && typeof st.id === 'string') : []
  const byId = new Map(steps.map((st) => [st.id, st]))
  const named = String(detail || '').replace(/[A-Za-z0-9][A-Za-z0-9-]*/g, (token) => {
    const step = byId.get(token)
    if (!step) return token
    const kind = STEP_NAMES[step.kind] || 'step'
    const title = String(step.title || '').trim()
    return title && !new RegExp(`^${INTERNAL_ID}$`).test(title) ? `the ${kind} "${words(title, 80)}"` : `a ${kind}`
  })
  return forPerson(named)
}


// ---- coaching: the quality bar never refuses (owner 2026-12-05) -------------------------------------------------------
/**
 * The quality review's dimensions in plain words: what a low score means for the person, never the number.
 */
export const RUBRIC_WORDS = Object.freeze({
  accuracy: 'some facts need firmer support',
  clarity: 'some parts could be clearer',
  depth: 'it stays near the surface in places',
  engagement: 'learners need more to do',
  sources: 'it leans on too few sources',
})
/** The catalog bar's own items as a person reads them, on the section they name (the item's numbers stay in the checklist). */
export const GATE_WORDS = Object.freeze({
  steps: 'it is short for the length you picked: add an exhibit or a question',
  exhibits: 'add another exhibit with its source',
  sections: 'give it its own exhibit, so it stands as a section',
  era_checks: 'its knowledge check needs more questions',
  cites: 'name the source behind each fact it states',
  engagement: 'add a poll or a prediction between its exhibits',
  time: 'bring it to the length you picked',
  'interaction-variety': 'vary what learners do here: not the same kind of question each time',
  'interaction-runs': 'break up the run of the same kind of question',
  'column-share': 'swap a sorting question for a different kind',
  'interaction-fit': 'match each question to what it teaches',
  'interaction-useful': 'give learners something to keep from it',
  'teach-before-test': 'teach what each question and guess asks before it asks it: a key fact in an earlier exhibit, or move it after the exhibit that teaches it',
})
/** At most this many improvements are offered (and applied by one "yes"): one revision of each named section. */
export const COACH_LIMITS = Object.freeze({ suggestions: 3, minWords: 4 })
// what one agent call of a build may spend at most (the meter's ceiling): improve starts a call only while the build
// has this much left, so its rounds never run past the build's spending limit (a TEST walk overran a guest's cap)
export const IMPROVE_CALL_MICROS = METER_CEILINGS['course-public-build'] ?? 120_000
// a suggestion that names nothing the person could point at ("add more content") is never offered
const GENERIC = /^(?:(?:please\s+)?(?:add|include|provide|use|give|needs?|consider adding|could use|more)\b)?\s*(?:some\s+|more\s+|additional\s+|extra\s+|better\s+)*(?:content|detail|details|information|info|depth|examples?|engagement|interactivity|sources?|context|substance|material|clarity)(?:\s+(?:here|overall|throughout|in general))?\.?$/i
// the review names sources and sections by their ids (a1, s2) for the agent that revises; the person never reads them
const SOURCE_MOVE = /(?:(?<!\s)\s+)?\bfrom\s+a\d{1,3}\s+to\s+a\d{1,3}\b/g
const TO_SOURCE = /(?<!\s)\s+(?:to|from)\s+(?:source\s+)?a\d{1,3}\b(?=\s+(?:because|since|so|as|for|instead)\b|[.,;:]|$)/g
// every internal id form, lower case and whole only: a source (a1), quote (q1), video (v1) or resource (r1); a section
// (s1) and its steps (s1-2, s1-check, s1-read-2, a fact s1-2-f1), a revised or changed part's steps (s1r2-2, s1c3-1,
// overviewr2-1) and the overview's (overview-1, overview-disclaimer). A TEST walk (2026-12-06) showed "Split the dense
// s1r2-2 exhibit" to the author after an improve round. "Overview" alone, Q1 and S3 stay.
const STEP_TAIL = '(?:-(?:\\d{1,3}|check|read|disclaimer|f\\d{1,3}))'
const INTERNAL_ID = `(?:(?:[as]\\d{1,3}(?:[rc]\\d{1,3})?|overview[rc]\\d{1,3})${STEP_TAIL}*|overview${STEP_TAIL}+|[qvr]\\d{1,3})`
const BARE_ID = new RegExp(`(?:(?<!\\s)\\s+)?\\(?(?<![\\w-])(?:source\\s+|section\\s+)?${INTERNAL_ID}(?![\\w-])\\)?`, 'g')
/** A review finding in the person's words: internal source and section ids taken out, the sentence kept. */
export function forPerson(text) {
  return String(text || '').replace(SOURCE_MOVE, '').replace(TO_SOURCE, '').replace(BARE_ID, '')
    .replace(/(?<!\s)\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}
// a section named by its bare id in a review finding ("the s2 exhibit", "until s3"; "section s2"): whole, lower case only
const SECTION_ID = /(?<![\w-])(?:section\s+)?(s[1-4])(?![\w-])/g
/**
 * A finding's words with each section it names by id ("the s2 exhibit", "until s3") named by its title instead
 * ('the "How bees dance" exhibit'), so the person and the agent that revises read the same thing (a TEST walk,
 * 2026-12-14, read "until s3" in a suggestion). An id with no section kept is left for forPerson to take out. Pure.
 */
export function withSectionTitles(text, sections = []) {
  const titleOf = new Map(list(sections).filter((s) => s && s.status !== 'discarded' && s.title).map((s) => [s.sectionId, String(s.title)]))
  return String(text || '').replace(SECTION_ID, (found, id) => (titleOf.has(id) ? `"${titleOf.get(id)}"` : found))
}
/** Whether a suggestion's words are too generic to offer (they name no step, fact, source or gap). */
export function isGenericAdvice(text) {
  const plainText = String(text || '').replace(/\s+/g, ' ').trim()
  if (!plainText) return true
  if (plainText.split(' ').length < COACH_LIMITS.minWords) return true
  return GENERIC.test(plainText.replace(/^(?:this section|the course|it)\s+(?:needs|could use|should have)\s+/i, ''))
}

/** The words of the author's own way through (coaching's manual): plain, never an id. */
export const MANUAL_WORDS = Object.freeze({
  label: 'Fix this myself',
  ask: 'You can make this change yourself: choose Fix this myself, and I will check the course again as soon as you save it.',
})
// what a step is called when the author is pointed at it (its own title first)
const STEP_NAMES = Object.freeze({ chapter: 'chapter', exhibit: 'moment', artifact: 'source page', video: 'video', poll: 'poll', confidence: 'confidence scale', predict: 'prediction', check: 'quiz question', reflect: 'reflection', eraCheck: 'knowledge check', estimate: 'estimate', timeline: 'timeline', spectrum: 'where-you-stand scale', rank: 'ranking', tree: 'tree', pipeline: 'flow' })
/**
 * The author's own way through a blocking item the agent could not fix (fix/builder-coach-blocker; owner 2026-12-05:
 * the quality bar never refuses, never a dead end): the exact step to change and what to do there, in plain words,
 * with what the builder needs to open it (courses.build.component question or cite, no agent call), or, when nothing
 * on the page edits it, leaving the section out (courses.build.discard). Pure.
 * → { action: 'question'|'cite'|'discard', sectionId, stepId?, text, label, need?, has?, sources? } | null
 */
export function manualFixOf({ itemId, detail = '', sectionId, section, sections = [], sources = [] } = {}) {
  const part = list(sections).find((s) => s.sectionId === sectionId)
  if (!part) return null
  const steps = list(part.steps)
  const label = MANUAL_WORDS.label
  // a question or a cite rests on a source the course shows: with none to pick, leaving the section out is the way
  const cites = list(sources).length > 0
  if (itemId === 'era_checks' && part.kind === 'section' && cites) {
    const check = steps.find((st) => st.kind === 'eraCheck')
    const has = Number.isFinite(check?.questions) ? check.questions : 0
    const need = QUALITY_LIMITS.eraCheckQuestions
    const more = Math.max(1, need - has)
    return { action: 'question', sectionId, ...(check?.id && { stepId: check.id }), has, need, label, sources: list(sources).map((src) => ({ id: src.id, title: src.title })),
      text: `Or add ${more === 1 ? 'a question' : `${more} questions`} to the knowledge check at the end of "${section}" yourself: it has ${has === 0 ? 'none' : has} and needs ${need}.` }
  }
  if (itemId === 'cites' && cites) {
    const said = String(detail || '')
    const step = steps.find((st) => st.id && new RegExp(`(?<![\\w-])${String(st.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(said))
    if (step) {
      const name = step.title && !new RegExp(INTERNAL_ID).test(String(step.title).trim()) ? `the ${STEP_NAMES[step.kind] || 'step'} "${words(step.title, 80)}"` : `its ${STEP_NAMES[step.kind] || 'step'}`
      return { action: 'cite', sectionId, stepId: step.id, label, sources: list(sources).map((src) => ({ id: src.id, title: src.title })),
        text: `Or pick the source behind ${name} in "${section}" yourself.` }
    }
  }
  // leaving it out only where the course keeps its shape: one of several sections, never the overview, the finale or the
  // last section (any of those gone, publish refuses the course: a dead end of its own)
  const others = list(sections).filter((s) => s.kind === 'section' && s.sectionId !== sectionId && s.status !== 'discarded')
  if (part.kind !== 'section' || !others.length) return null
  return { action: 'discard', sectionId, label: 'Leave it out', text: `Or leave "${section}" out of the course: what keeps it from being shared goes with it.` }
}

/**
 * What Slatebox says once a course is built (the conversation; every surface): how it scored in plain words (no raw
 * numbers), whether it can be shared now, and the 2 or 3 improvements worth most, from the quality review's own
 * findings first (on the sections they name), then the bar's own items the builder can fix, each specific (it names
 * the section and what is missing) and each one revision of its section. Pure.
 *   rubric   the draft's quality review ({ scores, findings: [{ sectionId, text }], stale })
 *   quality  readinessOf's checklist (items with fix: { action: 'revise', sectionId, message })
 *   sections the draft's sections ({ sectionId, kind, status, title })
 * → { meetsBar, usable, summary, suggestions: [{ id, sectionId, section, text, message }], ask, say }
 */
export function coachingOf({ rubric = null, quality = null, sections = [], tried = [], failed = [], agent = true, sources = [], taughtFirst = [] } = {}) {
  const bar = qualityBar(quality || { items: [] })
  const kept = list(sections).filter((s) => s.status !== 'discarded')
  const titleOf = (sectionId) => kept.find((s) => s.sectionId === sectionId)?.title || null
  const scores = rubric?.scores && typeof rubric.scores === 'object' ? rubric.scores : null
  const scored = scores ? RUBRIC_KEYS.filter((key) => Number.isFinite(scores[key])) : []
  const least = scored.length ? Math.min(...scored.map((key) => scores[key])) : null
  // the dimensions that hold it back most: the lowest scores, when they are under a solid 4
  const weakest = least !== null && least < 4 ? scored.filter((key) => scores[key] === least).slice(0, 2) : []
  const fromReview = []
  const fromGate = []
  let candidates = fromReview
  // what the review scored lowest, named for the agent that revises (the person reads the plain words instead)
  const lift = weakest.length ? ` This should lift the course's ${weakest.join(' and ')}.` : ''
  const offer = (sectionId, text, message, itemId = null, extra = {}) => {
    const said = words(forPerson(withSectionTitles(text, kept)), 300)
    if (!sectionId || !titleOf(sectionId) || isGenericAdvice(said)) return
    candidates.push({ sectionId, section: titleOf(sectionId), text: said, message: words(withSectionTitles(message || said, kept), PUBLIC_BUILD_LIMITS.revise), ...(itemId && { item: itemId }), ...extra })
  }
  // a revision never takes away what the bar counts (a TEST walk's "remove the poll" cost the course its engagement item)
  const hold = ' Keep its polls, predictions and questions, its knowledge check, its sources and every step\'s cites.'
  // the review's own findings, on the sections they name (never one that says to ask before teaching: a draft reviewed
  // before teach-first-advice.mjs may still hold one)
  const findings = teachFirstFindings(rubric?.findings)
  for (const f of findings) offer(f?.sectionId || null, f?.text, `${f?.text || ''}${lift}${hold}`)
  // the bar's own items the builder can fix (a section's missing check, a thin section, the camera journey)
  candidates = fromGate
  for (const item of list(quality?.items)) {
    if (item.pass || item.severity === 'warn' || item.id === 'rubric') continue
    // what keeps the course from being shared at all (publish refuses it) is always offered, a fix named or not: on
    // the section the item names, so the author is never left blocked with nothing to do (fix/builder-coach-blocker)
    const blocking = !isListingItem(item.id)
    if (!blocking && item.fix?.action !== 'revise') continue
    const sectionId = item.fix?.action === 'revise' ? item.fix.sectionId : blocking ? sectionNamed(item.detail, kept) : null
    const said = GATE_WORDS[item.id] || (String(item.id).startsWith('canvas.') ? 'its stops need the camera journey back (each stop framed for what it shows)' : item.fixHint || item.label)
    const message = item.fix?.message || words(`${item.fixHint || item.label} ${item.detail || ''}`.trim(), PUBLIC_BUILD_LIMITS.revise)
    offer(sectionId, `${said.charAt(0).toUpperCase()}${said.slice(1)}.`, message, item.id, blocking ? { blocking: true, detail: String(item.detail || '') } : {})
  }
  // the review's course-wide findings last, on the section with the most advice (or the first one)
  const first = kept.find((s) => s.kind === 'section')?.sectionId || null
  candidates = fromReview
  const sectionFindings = fromReview.length
  for (const f of findings.filter((f) => !f?.sectionId)) offer(first, f?.text, `${f?.text || ''}${lift}${hold}`)
  // the order they are offered in: with the review at the bar, what the bar's own items still miss comes first;
  // under it, the review's findings and the bar's items take turns, so neither crowds the other out
  const reviewPasses = list(quality?.items).some((item) => item.id === 'rubric' && item.pass)
  const course = fromReview.slice(sectionFindings)
  const named = fromReview.slice(0, sectionFindings)
  // (and when something outside the bar keeps it from being shared at all, that comes first of everything)
  const order = reviewPasses || !bar.usable ? [...fromGate.sort((a, b) => Number(isListingItem(a.item)) - Number(isListingItem(b.item))), ...named, ...course]
    : [...Array.from({ length: Math.max(named.length, fromGate.length) }, (_, i) => [named[i], fromGate[i]]).flat().filter(Boolean), ...course]
  // one suggestion per section (one revision each); what else the same section needs rides along in its revision
  const suggestions = []
  for (const c of order) {
    const same = suggestions.find((sug) => sug.sectionId === c.sectionId)
    if (same) {
      if (!same.message.includes(c.message)) same.message = words(`${same.message} Also: ${c.message}`, PUBLIC_BUILD_LIMITS.revise)
      continue
    }
    const text = `In "${c.section}": ${c.text.replace(/^in\s+"[^"]*":\s*/i, '')}`
    // a change already tried that did not lift the course is not offered again (improve put the course back), unless
    // it is what keeps the course from being shared: that stays offered until it is fixed, with a way to fix it by
    // hand once the agent has tried it and failed, or can't try (its time on this build is spent)
    if (suggestions.length >= COACH_LIMITS.suggestions || (tried.includes(text) && !c.blocking)) continue
    const { item: itemId, detail, ...rest } = c
    const stuck = c.blocking && (tried.includes(text) || failed.includes(text) || !agent)
    const manual = stuck ? manualFixOf({ itemId, detail, sectionId: c.sectionId, section: c.section, sections: kept, sources }) : null
    suggestions.push({ id: `fix-${suggestions.length + 1}`, ...rest, text, ...(manual && { manual }) })
  }
  const why = weakest.length ? weakest.map((key) => RUBRIC_WORDS[key]).join(' and ') : !scores ? 'it has not been reviewed yet' : 'a few parts are still thin'
  const summary = !bar.usable
    ? `Your course is built and you can play it here. Before you can share it: ${bar.blocking.slice(0, 2).map((item) => item.label.replace(/\.$/, '')).join('; ')}.`
    : bar.meetsBar
      ? 'Your course is ready. You can share it with your team now, and it meets the bar for the public course catalog.'
      : `Your course is built and ready to play. You can share it with your team by link now, and they can earn its badge. It is not at the bar for the public catalog yet: ${why}.`
  const byHand = suggestions.filter((sug) => sug.manual)
  const ask = suggestions.length && agent ? (suggestions.length === 1 ? 'Want me to make this change now?' : 'Want me to make these changes now?')
    : byHand.length ? MANUAL_WORDS.ask : ''
  const taughtNote = taughtFirstNote(taughtFirst, kept)
  const say = [summary, ...(taughtNote ? [taughtNote] : []), ...(suggestions.length ? ['Here is what would lift it most:', ...suggestions.flatMap((sug) => [`- ${sug.text}`, ...(sug.manual ? [`  ${sug.manual.text}`] : [])]), ask].filter(Boolean) : [])].join('\n')
  return { meetsBar: bar.meetsBar, usable: bar.usable, summary, ...(taughtNote && { taughtFirst: taughtNote }), ...(weakest.length && { weakest }), suggestions, ask, say }
}

/** What teachFirst changed, kept on the draft: the earlier changes and the new ones, each once (the last 20). Pure. */
export function mergeTaught(...lists) {
  const seen = new Set()
  const out = []
  for (const t of lists.flatMap(list)) {
    const key = JSON.stringify([t?.sectionId, t?.stepId, t?.exhibit, t?.question, t?.line ?? null, Boolean(t?.moved), Boolean(t?.named)])
    if (seen.has(key)) continue
    seen.add(key)
    out.push(t)
  }
  return out.slice(-20)
}

/**
 * What teachFirst changed, said to the person (teach before you test: the builder fixes the order itself and says
 * so): "So no question asks about something before the course teaches it, I made 2 changes: in "Section", "Exhibit"
 * now says "…"; in "Section", a question now comes after "Exhibit"." The sections still in the course only; null when
 * nothing changed. Pure.
 */
export function taughtFirstNote(taught, sections = []) {
  const titleOf = new Map(list(sections).map((s) => [s.sectionId, s.title]))
  const lineOf = (t) => (t.moved ? `in "${titleOf.get(t.sectionId)}", a question now comes after "${t.exhibit}", which teaches it` : `in "${titleOf.get(t.sectionId)}", "${t.exhibit}" now says "${quoteWords(t.line, 120)}"`)
  // each change said once: one new line that teaches two questions, or a change an improve round kept again, reads the
  // same twice (r10 TEST walk 2026-12-14: 'in "Finding food", "Finding flowers by memory…" now says …' x2)
  const shown = [...new Set(list(taught).filter((t) => titleOf.has(t.sectionId) && (t.line || t.moved)).map(lineOf))]
  if (!shown.length) return null
  const each = shown.slice(0, 3)
  const more = shown.length > 3 ? `, and ${shown.length - 3} more` : ''
  return `So no question asks about something before the course teaches it, I made ${shown.length === 1 ? 'one change' : `${shown.length} changes`}: ${each.join('; ')}${more}.`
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
  onReady = null,
  drafts, caller, caps, request, search, verifier, readSource = null, grade = null,
  newId, now = () => new Date(),
  // u11: the preview as real private slates (course-publish.mjs createCoursePublisher: publish, removeSlates)
  slatePreview = null, appOrigin = () => '',
  // courses from the person's own resources (owner 2026-12-05; resource-reader.mjs, resource-course.mjs):
  //   store      the courseResources collection (MongoDB driver shape)
  //   reader     createResourceReader(): readUrl, fromText, fromUpload, fromSlate
  //   readSlate  (principal, shareId) → { slateId, title, nodes, own, classCopy? } | null: a slate the caller may read
  //   hostedUrl  (resourceId) → the Slatebox page a resource with no public address of its own is cited at
  resources = null,
  // ({ userId, since, code, details }) → marks the build's last answered call on the call's own record as an answer
  // the build could not use (public-builder-meteor.js: aiAudit invalid_response); optional
  rejectCall = null,
}) {
  if (!drafts || !caller || !caps || !request || !search || !verifier || !newId) throw new Error('createPublicCourseBuilder: missing dependencies')
  const notFound = () => problem(404, 'not_found', BUILD_WORDS.notFound)

  async function who(principal) {
    const person = await caller(principal)
    if (!person?.userId) throw problem(401, 'unauthorized', 'Sign in, or start as a guest, to build a course.')
    return person
  }
  // A student account (Slatebox Classes) builds no course: its topic and its interview would go to a web search.
  function refuseStudent(person) {
    if (person.student) throw problem(403, 'classroom_blocked', STUDENT_LOCKS.buildCourses)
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

  // A declined course gives its build back (ptc2 2026-12-06: a chore declined by the scope call had spent one of the
  // person's builds today): the build is taken before the scope call, so every decline before research hands it back,
  // once per draft (buildReturned), whatever the scope call cost
  async function returnBuild(principal, person, draftId, build) {
    if (!caps.giveBackBuild || !build) return false
    const marked = await drafts.updateOne({ _id: draftId, buildReturned: { $ne: true } }, { $set: { buildReturned: true } }).catch(() => null)
    if (!marked?.matchedCount) return false
    await caps.giveBackBuild({ userId: person.userId, address: principal?.address, build }).catch(() => null)
    return true
  }

  const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
  // A build that ended with nothing drafted: the build, and a free try of a course from resources, are the person's again.
  // Trying the same draft again takes a build again (buildAgain). Only on the UTC day the build was taken: a later day's
  // count never held it. Once per try, whichever tab or server sees it end. → whether the build came back
  async function giveBackFailed(principal, person, draftId) {
    const draft = await drafts.findOne({ _id: draftId }).catch(() => null)
    if (!draft || draft.script) return false
    if (draft.mode === 'resources' && draft.build?.resourceTry && !draft.tryReturned && caps.giveBackResourceTry) {
      const marked = await drafts.updateOne({ _id: draftId, tryReturned: { $ne: true } }, { $set: { tryReturned: true } })
      if (marked?.matchedCount) await caps.giveBackResourceTry({ userId: person.userId }).catch(() => null)
    }
    if (!caps.giveBackBuild || !draft.build || dayOf(draft.buildAt || draft.createdAt || now()) !== dayOf(now())) return false
    const marked = await drafts.updateOne({ _id: draftId, buildReturned: { $ne: true } }, { $set: { buildReturned: true } }).catch(() => null)
    if (!marked?.matchedCount) return false
    const given = await caps.giveBackBuild({ userId: person.userId, address: principal?.address, build: draft.build, failed: true }).catch(() => null)
    if (given) await drafts.updateOne({ _id: draftId }, { $set: { buildAgain: true } })
    return Boolean(given)
  }
  // Builds a stopped server left with no draft come back when the person starts another, so a restart never costs one.
  async function settleStopped(principal, person) {
    const before = new Date(now().getTime() - PUBLIC_BUILD_LIMITS.workingMinutes * 60_000)
    const left = await drafts.find({ userId: person.userId, stage: 'working', updatedAt: { $lt: before }, expiresAt: { $gt: now() } }, { limit: 20 }).toArray()
    for (const draft of left.filter((one) => !one.script)) {
      const { matchedCount } = await drafts.updateOne({ _id: draft._id, rev: draft.rev }, { $set: { stage: 'failed', working: null, failure: { code: 'stopped', message: BUILD_WORDS.stopped }, rev: draft.rev + 1 } })
      if (matchedCount) await giveBackFailed(principal, person, draft._id)
    }
  }

  // An answer the build could not use (an empty draft, one the compiler refused) marked on the call's own record
  // (aiAudit, through the server's rejectCall: its status and a code with what went wrong, never the agent's words or
  // any key), and one line in the server log, so a failed build says why
  async function rejected(principal, person, draft, code, details = {}, since = null) {
    const line = { draftId: draft._id, code, ...details }
    console.warn(`[course-draft] ${JSON.stringify(line).slice(0, 1500)}`) // eslint-disable-line no-console
    if (typeof rejectCall === 'function') await Promise.resolve(rejectCall({ userId: person.userId, principal, since, code, details })).catch(() => null)
  }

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
      // (never advice to ask before teaching, even on a draft reviewed before teach-first-advice.mjs)
      advice: list(section.advice).filter((text) => !advisesAskingFirst(text)),
    }
  }

  // coachingOf on a draft (the review, the checklist and the sections as they stand)
  // agent: whether the agent can still make a change on this build (room for a revision and the review after it); a
  // blocking item it can't make is offered to the author to fix by hand (fix/builder-coach-blocker)
  function coachOf(draft, budget = null) {
    try {
      const agent = !budget || (budget.canGenerate !== false && budget.revisionsLeft !== 0 && (!Number.isFinite(budget.leftMicros) || budget.leftMicros >= 2 * IMPROVE_CALL_MICROS))
      const sections = list(draft.sections).map((s) => {
        const steps = list(s.versions?.[s.current]?.steps)
        return { sectionId: s.sectionId, kind: s.kind, status: s.status, title: s.versions?.[s.current]?.title || '', steps: steps.map((st) => ({ id: st.id, kind: st.kind, title: st.title || st.prompt || st.headline || '', ...(st.kind === 'eraCheck' && { questions: list(st.questions).length }) })) }
      })
      return coachingOf({ rubric: draft.rubric, quality: qualityOf(draft), tried: list(draft.coachTried), failed: list(draft.coachFailed), agent, sections, sources: shownSources(draft), taughtFirst: list(draft.taughtFirst) })
    } catch {
      return null
    }
  }

  // the confirmed sources the course shows its learners (a step may cite only these: scriptFrom drops any other)
  function shownSources(draft) {
    const steps = list(draft.sections).filter((s) => s.status !== 'discarded').flatMap((s) => list(s.versions?.[s.current]?.steps))
    const shown = new Set(artifactUrls({ steps }))
    return list(draft.sources?.artifacts).filter((a) => shown.has(urlKey(a.url))).map((a) => ({ id: a.id, title: a.title || a.url, url: a.url }))
  }

  // the checklist (readinessOf) on the draft as it would publish now; a draft that cannot be assembled has none
  function qualityOf(draft) {
    try {
      const sections = list(draft.sections).map((s) => ({ sectionId: s.sectionId, kind: s.kind, status: s.status, title: s.versions?.[s.current]?.title || '', advice: list(s.advice).filter((text) => !advisesAskingFirst(text)), steps: list(s.versions?.[s.current]?.steps).map((st) => ({ id: st.id, kind: st.kind })) }))
      return readinessOf(assemble(draft), sections, { now: now().getTime() })
    } catch {
      return null
    }
  }

  async function view(draft, { budget = true } = {}) {
    const left = budget ? await budgetOf(draft) : null
    return {
      draftId: draft._id,
      stage: draft.stage,
      ...(draft.stage === 'working' && { working: draft.working, progress: progressOf(draft.working) }),
      topic: draft.topic,
      ...(draft.message && { message: draft.message }),
      ...(draft.failure && { failure: { ...draft.failure } }),
      ...(draft.stage === 'interview' && { chips: chipsFor(draft) }),
      interview: draft.interview ? { ...draft.interview } : null,
      ...(draft.mode === 'resources' && {
        from: 'resources',
        resources: list(draft.resources).map((r) => ({ resourceId: r.resourceId, kind: r.kind, title: r.title, author: r.author || '', site: r.site || '', url: r.url || '', words: r.words || 0, role: r.role || 'support' })),
        talk: draft.talk ? { reply: draft.talk.reply || '', questions: [...list(draft.talk.questions)], turns: draft.talk.turns || 0 } : null,
        suggested: draft.suggested ? { ...draft.suggested } : null,
        attested: Boolean(draft.attestation),
        basedOn: basedOnOf(draft.resources, { credit: draft.attestation?.credit || '', own: draft.attestation?.own === true }),
        // what its credits mean for the catalog listing, so the publish dialog never says "public" for a course that
        // goes to review (creditsOutlook: null, always, posts or names)
        creditCheck: creditsOutlook(draft.resources, { credit: draft.attestation?.credit || '', own: draft.attestation?.by === 'own-slates' }),
        ...(draft.supportNote && { supportNote: draft.supportNote }),
        ...(draft.build?.resourceTry && { freeTry: true }),
      }),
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
      // what Slatebox says about the course once it is built: how it did in plain words, and what would lift it
      ...(draft.stage === 'ready' && draft.script && { coaching: coachOf(draft, left) }),
      budget: left,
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
  async function start(principal, { topic = '', url = '', resources: shared = null, brief = '', go = false, attest = false, credit = '' } = {}) {
    if (Array.isArray(shared) && shared.length) return startFromResources(principal, { topic, resources: shared, brief, go, attest, credit })
    const person = await who(principal)
    refuseStudent(person)
    const wish = tidyWords(topic, TOPIC_MAX_CHARS + 1)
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
    await settleStopped(principal, person)
    const build = await caps.startBuild({ userId: person.userId, buildId: id, address: principal?.address })
    const at = now()
    const draft = {
      _id: id, userId: person.userId, ...madeThrough(principal), guest: Boolean(person.guest), topic: wish, ...(address && { url: address }),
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
    if (verdict.verdict !== 'ok') {
      const declined = await save(draft, { stage: 'declined', working: null, policy, message: verdict.message || DECLINE_COPY.off_task })
      await returnBuild(principal, person, id, build)
      return view(declined)
    }
    return view(await save(draft, { stage: 'interview', working: null, policy }))
  }

  // ---- courses from the person's own resources (owner 2026-12-05) ---------------------------------------------------
  const resourceStore = () => {
    if (!resources?.store || !resources?.reader) throw problem(501, 'not_available', 'Making a course from your own resources is not available on this server.')
    return resources
  }
  const hosted = (id) => (resources?.hostedUrl ? resources.hostedUrl(id) : `${String(appOrigin() || '').replace(/\/$/, '')}/courses/sources/${id}`)
  const RESOURCE_ID = /^[A-Za-z0-9_-]{1,64}$/
  const resourceView = (doc, extra = {}) => ({
    resourceId: doc._id, kind: doc.kind, readable: true, title: doc.title, author: normalizeByline(doc.author), site: doc.site || '',
    url: doc.kind === 'url' ? doc.canonicalUrl || doc.sourceUrl || '' : hosted(doc._id), words: doc.words, truncated: Boolean(doc.truncated),
    credit: normalizeByline(doc.author) || doc.site || '', own: Boolean(doc.own), ...extra,
  })
  // whether this person may make a course from resources now (Pro on Cloud, or a free try left); throws the upgrade.
  // slate: the resource is one of their slates, so the refusal names slates (resourceUpgradeWords).
  async function resourceGate(person, { slate = false } = {}) {
    if (!caps.resourceAccess) return { ok: true, via: 'tier' }
    const access = await caps.resourceAccess({ userId: person.userId })
    if (!access?.ok) {
      const words = slate ? resourceUpgradeWords({ tier: access?.tier || 'guest', selfHost: access?.upgrade === false, slate: true, paused: access?.paused === true }) : access?.words
      throw problem(402, 'course_resource_upgrade', words || 'Making a course from your own posts and files is not open to you here.', { details: { upgrade: access?.upgrade !== false, tier: access?.tier || null, ...(access?.paused && { paused: true }) } })
    }
    return access
  }

  /**
   * Read one resource the person shares and keep it (30 days, or while a published course cites it): a link (that page,
   * on its own site, when robots.txt allows; never behind a paywall or a sign-in), pasted text, an attached text or
   * captions file, or one of their slates. No agent call. A resource that cannot be read is answered, not thrown:
   * { readable: false, reason, message } says why in one sentence and nothing is kept.
   */
  async function addResource(principal, input = {}) {
    const person = await who(principal)
    const { store, reader, readSlate } = resourceStore()
    const access = await resourceGate(person, { slate: input.slateId !== undefined && input.slateId !== null && input.slateId !== '' })
    const given = ['url', 'text', 'upload', 'slateId'].filter((key) => input[key] !== undefined && input[key] !== null && input[key] !== '')
    if (given.length !== 1) throw problem(400, 'invalid_request', 'Share one thing at a time: a url, pasted text, a file (upload) or one of your slates (slateId).')
    let read
    let own = false
    let fromClassSlate
    if (input.url !== undefined) {
      // a page read from the web counts against today's reads (per person and per network address)
      if (caps.takeResourceRead) await caps.takeResourceRead({ userId: person.userId, address: principal?.address })
      read = await reader.readUrl(String(input.url))
    } else if (input.text !== undefined) read = reader.fromText({ text: input.text, title: input.title || '' })
    else if (input.upload !== undefined) read = await reader.fromUpload(input.upload || {})
    else {
      const slate = readSlate ? await readSlate(principal, String(input.slateId)) : null
      if (!slate) throw problem(404, 'not_found', 'Slate not found or unavailable.')
      // the note count first: a slate past it is answered before anything else is read or worked out
      if (tooManyNotes(slate.nodes)) return { resourceId: null, readable: false, reason: 'too_many_notes', message: TOO_MANY_FOR_A_COURSE }
      const { source, othersChildren, ofClass } = await slateSource(principal, String(input.slateId), slate)
      // the slates its drill links open come along: one that is not theirs makes the whole resource someone else's
      // (attest before it is built from, as with any slate that is not theirs)
      own = slate.own === true && !othersChildren
      fromClassSlate = ofClass
      read = reader.fromSlate({ slateId: slate.slateId, title: slate.title, nodes: slate.nodes, author: slate.author || '', source })
    }
    if (!read?.ok) return { resourceId: null, readable: false, reason: read?.reason || 'unreadable', message: read?.message || 'Slatebox could not read that.', ...(input.url && { label: String(input.url).slice(0, 200) }) }
    // the words pass the policy before anything is kept: a resource Slatebox would not build from is declined now
    const seen = checkText(read.resource.text, { mode: 'content' })
    if (seen.verdict === 'blocked') return { resourceId: null, readable: false, reason: 'declined', message: DECLINE_COPY.blocked }
    const at = now()
    const doc = { _id: newId(), userId: person.userId, ...madeThrough(principal), ...read.resource, own, ...(fromClassSlate !== undefined && { fromClassSlate }), readAt: at, expiresAt: new Date(at.getTime() + PUBLIC_BUILD_LIMITS.draftDays * DAY) }
    await store.insertOne(doc)
    return resourceView(doc, { ...(access.via === 'try' && { freeTry: true }) })
  }

  // A slate as the course's source (slate-source.mjs): its frames and groups as modules, each note with its address,
  // its lines, and the slates its drill links open that the person may open too (each read through readSlate, the
  // canvas's own rule; any other is left out). Read only: a recipe-kept slate is read, never changed.
  async function slateSource(principal, shareId, slate) {
    const { readSlate } = resourceStore()
    const origin = appOrigin() || ''
    const viewerId = principal?.userId || null
    const children = []
    const others = new Set()
    let ofClass = strongest(slate.classCopy)
    for (const childId of drillTargets({ nodes: slate.nodes, viewerId, origin })) {
      if (childId === shareId) continue
      const child = await readSlate(principal, childId).catch(() => null)
      if (!child) continue
      children.push({ shareId: childId, title: child.title, nodes: child.nodes })
      ofClass = strongest(ofClass, child.classCopy)
      if (child.own !== true) others.add(childId)
    }
    const source = slateCourseSource({ slate: { shareId, title: slate.title, nodes: slate.nodes, locked: slate.locked === true }, children, viewerId, origin })
    // only the child slates the source actually read count (the caps may leave some out)
    const othersChildren = Boolean(source?.ok) && list(source.children).some((c) => others.has(c.shareId))
    return { source, othersChildren, ofClass }
  }

  /**
   * Make a course from a slate (courses.fromSlate; owner 2026-12-10: team training from your own slates). The slate is
   * read as a resource (its modules, notes, lines and linked child slates) and the course is built from it the way a
   * course from a post is: the same talk, defaults, quality review, teach-before-test audit and publish gate. The
   * course is private until the person publishes it; the slate itself is never changed.
   */
  async function fromSlate(principal, { shareId = '', brief = '', go = false, attest = false, credit = '' } = {}) {
    const added = await addResource(principal, { slateId: shareId })
    if (!added.readable) throw problem(422, 'resource_unreadable', added.message || 'Slatebox could not read that slate.', { details: { reason: added.reason } })
    return start(principal, { resources: [added.resourceId], brief, go, attest, credit })
  }

  async function loadResources(person, ids) {
    const { store } = resourceStore()
    const rows = await store.find({ _id: { $in: ids }, userId: person.userId }).toArray()
    const byId = new Map(rows.filter((r) => !r.expiresAt || new Date(r.expiresAt) > now()).map((r) => [r._id, r]))
    return ids.map((id) => byId.get(id)).filter(Boolean)
  }

  // a build that runs on after the call that started it returns (go now): its promise, for status to wait on in tests
  const running = new Map()
  function buildSoon(principal, draftId, input) {
    const run = answer(principal, { draftId, ...input }).catch(() => null).finally(() => running.delete(draftId))
    running.set(draftId, run)
    return run
  }
  /** Waits for a build started by "go now" (tests and scripts; the page polls courses.build.status instead). */
  const settled = (draftId) => running.get(draftId) || Promise.resolve(null)
  const workingView = async (draft) => ({ ...(await view(draft)), stage: 'working', working: 'research', progress: progressOf('research') })

  /**
   * A course from the person's own resources, in conversation (courses.build.start with resources). Each resource is a
   * stored resourceId (courses.resources.add) or an https address read now. The person confirms they wrote them or
   * have the right to use them (attest: an agent passes it only after its person says yes); without it the answer is
   * 409 attest_required and nothing is spent. Then one build is taken (Pro on Cloud, or the one free try), and one
   * cheap talk call says what the course would be and asks at most three skippable questions. With go (or "go now" in
   * the brief, or the talk hearing it) the build runs straight away with the defaults and the answer is stage working.
   */
  async function startFromResources(principal, { topic = '', resources: shared = [], brief = '', go = false, attest = false, credit = '' }) {
    const person = await who(principal)
    refuseStudent(person)
    resourceStore()
    const access = await resourceGate(person)
    const max = Math.min(RESOURCE_BUILD.maxResources, access.resourcesPerBuild || RESOURCE_BUILD.maxResources)
    if (shared.length > max) throw problem(400, 'invalid_request', `A course takes up to ${max} resources.`, { details: { field: 'resources' } })
    const wish = tidyWords(brief, RESOURCE_BUILD.briefChars + 1)
    if (wish.length > RESOURCE_BUILD.briefChars) throw problem(400, 'invalid_request', `Keep what you ask for to ${RESOURCE_BUILD.briefChars} characters or fewer.`, { details: { field: 'brief' } })
    if (wish) {
      const seen = checkText(wish, { mode: 'message' })
      if (seen.verdict !== 'ok') return { draftId: null, stage: 'declined', message: seen.message || DECLINE_COPY.off_task }
    }
    // links given straight here are read now, the same way courses.resources.add reads them
    const ids = []
    const unreadable = []
    for (const item of shared) {
      const value = String(item ?? '').trim()
      if (/^https:\/\//i.test(value)) {
        const added = await addResource(principal, { url: value })
        if (added.readable) ids.push(added.resourceId)
        else unreadable.push({ url: value.slice(0, 200), reason: added.reason, message: added.message })
      } else if (RESOURCE_ID.test(value)) ids.push(value)
      else throw problem(400, 'invalid_request', 'Each resource is a resourceId from courses.resources.add or an https address.', { details: { field: 'resources' } })
    }
    const docs = await loadResources(person, [...new Set(ids)])
    if (!docs.length) throw problem(422, 'resource_unreadable', unreadable[0]?.message || 'Slatebox could not read any of those. Paste the text or attach it instead.', { details: { unreadable } })
    // the one step "go now" never skips: the person says these are theirs to use (their own slates need no word)
    const needsWord = docs.some((d) => !(d.kind === 'slate' && d.own))
    if (needsWord && attest !== true) {
      throw problem(409, 'attest_required', principal?.kind === 'agent' ? ATTEST_WORDS.agent : ATTEST_WORDS.ask, {
        details: { confirm: ATTEST_WORDS.confirm, resources: docs.map((d) => resourceView(d)), unreadable },
      })
    }
    // the material passes the policy too, before any build is taken or anything is spent
    const seen = checkText(docs.map((d) => `${d.title}\n${d.text}`).join('\n\n'), { mode: 'content' })
    if (seen.verdict === 'blocked') return { draftId: null, stage: 'declined', message: DECLINE_COPY.blocked }
    // the person's own words (a typed topic, else what they said with the resources): the deterministic floor first,
    // read as any message inside a build (chores and rule changes are refused before a build is taken)
    const asked = words(tidyWords(topic, TOPIC_MAX_CHARS) || (typedWords(normalizeText(wish)) && typedWords(wish)), ASKED_MAX_CHARS)
    if (asked) {
      const own = await classifyMaterial(asked, { typed: true })
      if (own.verdict !== 'ok') return { draftId: null, stage: 'declined', message: own.message || DECLINE_COPY.off_task }
    }
    const id = newId()
    await settleStopped(principal, person)
    const build = await caps.startBuild({ userId: person.userId, buildId: id, address: principal?.address, resources: true })
    const at = now()
    const ordered = [...docs].sort((a, b) => (b.text?.length || 0) - (a.text?.length || 0))
    const own = docs.every((d) => d.kind === 'slate' && d.own)
    const drafted = {
      _id: id, userId: person.userId, ...madeThrough(principal), guest: Boolean(person.guest), mode: 'resources', topic: tidyWords(topic, TOPIC_MAX_CHARS) || words(ordered[0].title, TOPIC_MAX_CHARS),
      // a topic the person typed is checked as theirs (classifyMaterial typed), not as one drawn from the material
      topicTyped: Boolean(tidyWords(topic, TOPIC_MAX_CHARS)),
      // and so is anything else they typed with the resources (the page sends their words as the brief, links and
      // "go now" left out): what they asked for must be a course this material teaches (ptc2 2026-12-06: "clean my
      // garage" with a blog link was built, the words never reaching the judge)
      ...(asked && { asked }),
      resources: ordered.map((d, i) => ({ resourceId: d._id, kind: d.kind, title: d.title, author: normalizeByline(d.author), site: d.site || '', url: d.kind === 'url' ? d.canonicalUrl || d.sourceUrl || '' : hosted(d._id), words: d.words || 0, license: d.license || '', role: i === 0 ? 'spine' : 'support' })),
      brief: wish,
      // (for the server alone: the course's slates and copies are a class slate's, classroom/outside-search.mjs)
      fromClassSlate: strongest(...docs.filter((d) => d.kind === 'slate').map((d) => d.fromClassSlate ?? 'unsure')),
      attestation: needsWord ? { at, version: ATTEST_VERSION, words: ATTEST_WORDS.confirm, credit: tidyWords(credit, 120), own, by: principal?.kind === 'agent' ? 'agent' : 'person', resources: docs.map((d) => ({ resourceId: d._id, sha256: d.sha256 })) } : { at, version: ATTEST_VERSION, own: true, by: 'own-slates', resources: docs.map((d) => ({ resourceId: d._id, sha256: d.sha256 })) },
      stage: 'working', working: 'scope', build, policy: { verdict: 'ok', sensitive: [], disclaimers: [] },
      sections: [], rev: 0, createdAt: at, updatedAt: at, expiresAt: new Date(at.getTime() + PUBLIC_BUILD_LIMITS.draftDays * DAY),
    }
    await drafts.insertOne(drafted)
    // the talk: what Slatebox read and the course it would make (a failed call still lets the person build)
    let plan = { topic: '', angle: '', audience: null, minutes: null, reply: '', questions: [], go: false }
    try {
      plan = readPlan(readToolInput(await ask(person, drafted, talkRequest({ resources: ordered, brief: wish, lengths: build.lengths, turn: 0 }), principal), ['topic', 'reply']), { lengths: build.lengths })
    } catch { /* the plan's defaults stand */ }
    const reply = plan.reply && checkText(plan.reply, { mode: 'content' }).verdict === 'ok' ? plan.reply : talkFallback(ordered)
    const angle = plan.angle && checkText(plan.angle, { mode: 'message' }).verdict === 'ok' ? words(plan.angle, ANGLE_MAX_CHARS) : ''
    const courseTopic = tidyWords(topic, TOPIC_MAX_CHARS) || words(plan.topic, TOPIC_MAX_CHARS) || drafted.topic
    // the agent's scope check (fail closed later, in answer): for a course from the person's own material the question
    // is whether the material can teach something (a product how-to, a team doc or a company blog post can), never
    // whether its topic sounds like a school subject (classifyMaterial, learn.public.material)
    const verdict = await scopeOf(principal, person, drafted, { topic: courseTopic, angle, docs: ordered })
    // sensitive (medical, legal, financial) comes from what the course teaches (the topic and the angle, as for any
    // course), not from a word anywhere in a long post: a post that mentions a price is not a financial course
    const policy = { verdict: verdict.verdict, sensitive: list(verdict.sensitive).filter((k) => SENSITIVE_KINDS.includes(k)), disclaimers: [], classifier: verdict.classifier }
    policy.disclaimers = policy.sensitive.map((kind) => DISCLAIMER_TEXT[kind])
    if (verdict.verdict !== 'ok') {
      const declined = await save(drafted, { stage: 'declined', working: null, topic: courseTopic, policy, message: verdict.message || DECLINE_COPY.off_task })
      if (build.resourceTry && caps.giveBackResourceTry) { await caps.giveBackResourceTry({ userId: person.userId }).catch(() => null); await drafts.updateOne({ _id: id }, { $set: { tryReturned: true } }) }
      await returnBuild(principal, person, id, build)
      return view(declined)
    }
    const defaults = resourceDefaults({ words: docs.reduce((n, d) => n + (d.words || 0), 0), lengths: build.lengths, audience: plan.audience })
    const suggested = { audience: defaults.audience, minutes: plan.minutes || defaults.minutes, angle }
    const next = await save(drafted, { stage: 'interview', working: null, topic: courseTopic, policy, suggested, talk: { reply, questions: plan.questions, turns: 0 } })
    if (go === true || isGoNow(normalizeText(wish)) || plan.go) {
      buildSoon(principal, id, { skip: true, audience: suggested.audience, minutes: suggested.minutes })
      return workingView(next)
    }
    return view(next)
  }

  /**
   * The agent's scope check for a draft: a course from the person's own material asks the material judge whether it
   * can teach something (classifyMaterial; docs: the resources, when already loaded); any other course asks the
   * open-topic classifier, unchanged (classifyTopic). Same verdict shape either way.
   */
  async function scopeOf(principal, person, draft, { topic, angle = '', docs = null }) {
    if (draft.mode === 'resources') {
      const material = docs || await loadResources(person, list(draft.resources).map((r) => r.resourceId))
      const asked = words(draft.asked, ASKED_MAX_CHARS)
      return classifyMaterial(topic, { angle, typed: draft.topicTyped === true, asked, classifier: async () => readToolInput(await ask(person, draft, materialRequest({ topic, angle, asked, resources: material }), principal), ['verdict']) })
    }
    return classifyTopic(topic, { angle, classifier: async () => readToolInput(await ask(person, draft, scopeRequest({ topic, angle }), principal), ['verdict']) })
  }

  // what Slatebox says when the talk call could not answer: what it read, and that it can build now
  const talkFallback = (docs) => {
    const named = docs.slice(0, 3).map((d) => `"${words(d.title, 80)}"${normalizeByline(d.author) ? ` by ${normalizeByline(d.author, 60)}` : ''}`).join(' and ')
    return `I read ${named}. I can turn ${docs.length === 1 ? 'it' : 'them'} into a short course. Who is it for, and how long should it be? Or say go now and I will build it straight away.`
  }

  /**
   * The conversation about a course from resources, before it is built (courses.build.talk): the person answers in
   * their own words. "Go now" (or the talk hearing it) builds straight away; otherwise one cheap talk call updates the
   * plan and answers, and after RESOURCE_BUILD.talkTurns turns Slatebox builds with what it has. A topic course takes
   * the words as its angle and builds. → the draft (stage interview, or working once it builds)
   */
  async function talk(principal, { draftId, message = '' } = {}) {
    const { draft, person } = await load(principal, draftId)
    refuseStudent(person)
    if (draft.stage !== 'interview') throw problem(409, 'not_waiting', BUILD_WORDS.needsAnswer)
    const said = tidyWords(message, RESOURCE_BUILD.briefChars + 1)
    if (!said) throw problem(400, 'invalid_request', 'Say what you want, or say go now.')
    if (said.length > RESOURCE_BUILD.briefChars) throw problem(400, 'invalid_request', `Say it in ${RESOURCE_BUILD.briefChars} characters or fewer.`)
    const seen = checkText(said, { mode: 'message' })
    if (seen.verdict !== 'ok') throw problem(422, 'declined', seen.message || DECLINE_COPY.off_task)
    const lengths = list(draft.build?.lengths)
    if (isGoNow(normalizeText(said))) {
      buildSoon(principal, draft._id, { skip: true, ...(draft.suggested?.audience && { audience: draft.suggested.audience }), ...(lengths.includes(draft.suggested?.minutes) && { minutes: draft.suggested.minutes }) })
      return workingView(draft)
    }
    if (draft.mode !== 'resources') {
      buildSoon(principal, draft._id, { angle: words(said, ANGLE_MAX_CHARS) })
      return workingView(draft)
    }
    const docs = await loadResources(person, list(draft.resources).map((r) => r.resourceId))
    const turns = (draft.talk?.turns || 0) + 1
    const brief = words(`${draft.brief || ''} ${said}`, RESOURCE_BUILD.briefChars)
    let plan = null
    try {
      plan = readPlan(readToolInput(await ask(person, draft, talkRequest({ resources: docs, brief: draft.brief || '', message: said, lengths, turn: turns }), principal), ['topic', 'reply']), { lengths })
    } catch { plan = null }
    const angle = plan?.angle && checkText(plan.angle, { mode: 'message' }).verdict === 'ok' ? words(plan.angle, ANGLE_MAX_CHARS) : draft.suggested?.angle || ''
    const suggested = { audience: plan?.audience || draft.suggested?.audience || 'some', minutes: plan?.minutes || draft.suggested?.minutes || null, angle }
    const reply = plan?.reply && checkText(plan.reply, { mode: 'content' }).verdict === 'ok' ? plan.reply : 'Got it. I will build it with that in mind.'
    const goes = Boolean(plan?.go) || turns >= RESOURCE_BUILD.talkTurns
    const next = await save(draft, { brief, suggested, talk: { reply, questions: goes ? [] : list(plan?.questions), turns, said: [...list(draft.talk?.said), said].slice(-4) } })
    if (goes) {
      buildSoon(principal, draft._id, { skip: true, audience: suggested.audience, ...(lengths.includes(suggested.minutes) && { minutes: suggested.minutes }) })
      return workingView(next)
    }
    return view(next)
  }

  /**
   * The research for a course from resources: the person's resources are the course's provided sources (read and
   * kept by Slatebox now, cited at their own address or their Slatebox source page). Web research only supports them:
   * it runs for a course of 15 minutes or more while the build keeps its reserve, its finds are checked like any
   * source (none from the material's own sites past the per-site limit), and when it fails or finds nothing the
   * course is still built from the person's material (a note on the draft, never a failed build).
   */
  async function researchResources(principal, person, draft) {
    const docs = await loadResources(person, list(draft.resources).map((r) => r.resourceId))
    if (!docs.length) throw problem(410, 'resource_gone', 'The resources this course was built from are gone. Share them again to start a new course.')
    const changed = list(draft.attestation?.resources).some((r) => docs.find((d) => d._id === r.resourceId)?.sha256 !== r.sha256)
    if (changed) throw problem(409, 'resource_changed', 'A resource changed since you confirmed it. Start the course again.')
    const credit = draft.attestation?.credit || ''
    const { artifacts } = providedSources(docs, { now: now(), hostedUrl: hosted, credit })
    const attempts = []
    let support = { artifacts: [], quotes: [], videos: [] }
    let supportNote = null
    const { audience, minutes, angle } = draft.interview
    const wantsContext = minutes >= 15 || /\b(context|background|sources?|research|history|evidence)\b/i.test(draft.brief || '')
    // the search is written from the material: none where that came from a class slate, or nobody can tell (classroom/class-mark.mjs)
    if (wantsContext && draftMark(draft)) supportNote = ON_YOUR_MATERIAL
    else if (wantsContext && await canImprove(draft)) {
      try {
        const spine = artifacts[0]
        const asked = researchRequest({ topic: draft.topic, audience, minutes, angle, sensitive: draft.policy?.sensitive || [], resources: true, source: { text: String(spine.excerpt || '').slice(0, 6000), address: spine.url } })
        const answered = await charged(person, draft, () => search(asked, principal))
        const ownUrls = new Set(artifacts.map((a) => urlKey(a.url)))
        const perSite = new Map()
        for (const a of artifacts) { const site = siteKey(a.url); perSite.set(site, (perSite.get(site) || 0) + 1) }
        const candidates = parseCandidates(answered?.text).filter((c) => {
          const url = c.kind === 'artifact' ? c.artifact?.url : c.media?.url
          if (!url || ownUrls.has(urlKey(url))) return false
          if (c.kind !== 'artifact') return true
          const site = siteKey(url)
          if ((perSite.get(site) || 0) >= 2) return false
          perSite.set(site, (perSite.get(site) || 0) + 1)
          return true
        })
        attempts.push({ support: true, candidates: candidates.length, incomplete: Boolean(answered?.incomplete), chars: String(answered?.text ?? '').length, ...(answered?.usage && { usage: answered.usage }) })
        support = confirmedSources(await verifier.verifySources(candidates))
        if (!support.artifacts.length && !support.videos.length) supportNote = ON_YOUR_MATERIAL
      } catch (error) {
        attempts.push({ support: true, failed: typeof error?.code === 'string' ? error.code : 'failed' })
        supportNote = 'Slatebox could not look for other sources just now, so the course rests on your material alone.'
      }
    } else supportNote = minutes < 15 ? null : 'There was not enough agent time left to look for other sources, so the course rests on your material alone.'
    // the supporting finds after the person's own (a1 ...), renumbered, at most RESOURCE_BUILD.supportMax
    const offset = artifacts.length
    const idMap = new Map()
    const extra = support.artifacts.slice(0, RESOURCE_BUILD.supportMax).map((a, i) => { const id = `a${offset + i + 1}`; idMap.set(a.id, id); return { ...a, id } })
    const quotes = support.quotes.filter((q) => idMap.has(q.artifactId)).map((q, i) => ({ ...q, id: `q${i + 1}`, artifactId: idMap.get(q.artifactId) }))
    const sources = { artifacts: [...artifacts, ...extra], quotes, videos: support.videos.slice(0, 2) }
    return save(draft, { sources, droppedSources: 0, research: attempts, supportNote, working: 'draft' })
  }

  // ---- 2 to 6. the interview's answers, then research, draft and review -------------------------------------------
  async function answer(principal, { draftId, audience, minutes, angle = '', skip = false } = {}) {
    const { draft, person } = await load(principal, draftId)
    refuseStudent(person)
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
    const angleText = skip ? '' : tidyWords(angle, ANGLE_MAX_CHARS + 1)
    if (angleText.length > ANGLE_MAX_CHARS) throw problem(400, 'invalid_request', `Keep the angle to ${ANGLE_MAX_CHARS} characters or fewer.`, { details: { field: 'angle' } })
    let policy = draft.policy
    if (policy?.classifier !== 'ok') {
      // the agent's scope check never answered for this topic (it failed at start, or the server stopped mid-way):
      // it runs now, fail closed. Public courses are built only on topics the agent has checked.
      const verdict = await scopeOf(principal, person, draft, { topic: draft.topic })
      if (verdict.verdict !== 'ok') {
        const message = verdict.message || DECLINE_COPY.off_task
        await save(draft, { stage: 'declined', working: null, message, policy: { verdict: verdict.verdict, sensitive: verdict.sensitive, disclaimers: verdict.disclaimers, classifier: verdict.classifier } })
        // nothing was researched or drafted: the build (and a free try not given back yet) is the person's again
        if (draft.mode === 'resources' && draft.build?.resourceTry && !draft.tryReturned && caps.giveBackResourceTry) {
          await caps.giveBackResourceTry({ userId: person.userId }).catch(() => null)
          await drafts.updateOne({ _id: draft._id }, { $set: { tryReturned: true } })
        }
        await returnBuild(principal, person, draft._id, draft.build)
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
      const verdict = await scopeOf(principal, person, draft, { topic: draft.topic, angle: angleText })
      if (verdict.verdict !== 'ok') throw problem(422, 'declined', verdict.message || DECLINE_COPY.off_task)
      // fail closed: an angle the agent could not read is not used
      if (verdict.classifier !== 'ok') throw problem(503, 'agent_unavailable', BUILD_WORDS.uncheckedAngle)
      const kinds = SENSITIVE_KINDS.filter((kind) => [...list(policy?.sensitive), ...list(verdict.sensitive)].includes(kind))
      policy = { ...policy, sensitive: kinds, disclaimers: kinds.map((kind) => DISCLAIMER_TEXT[kind]) }
    }
    // "Just build it" skips what is left of the interview: an audience or a length the person already picked stays
    // (only the angle, which they did not give, is left out)
    // a course from the person's own material: what the talk suggested, else the defaults from how much there is
    const fallback = draft.mode === 'resources'
      ? resourceDefaults({ words: list(draft.resources).reduce((n, r) => n + (r.words || 0), 0), lengths, audience: draft.suggested?.audience })
      : { audience: 'new', minutes: lengths.includes(15) ? 15 : lengths[0] || 10 }
    const suggestedMinutes = draft.mode === 'resources' && lengths.includes(draft.suggested?.minutes) ? draft.suggested.minutes : null
    const interview = {
      audience: AUDIENCES.includes(audience) ? audience : fallback.audience,
      minutes: pickedMinutes || suggestedMinutes || fallback.minutes,
      angle: angleText || (draft.mode === 'resources' ? words(draft.suggested?.angle, ANGLE_MAX_CHARS) : ''), skipped: Boolean(skip),
    }
    // one of two tabs goes on (the save names the revision it read), and only that one takes anything of the day's
    let working = await save(draft, { stage: 'working', working: 'research', interview, policy, failure: null, message: null })
    let took = false
    try {
      // a build given back when an earlier try of it failed is taken again, with the same spending limit
      if (draft.buildAgain) {
        await caps.startBuild({ userId: person.userId, buildId: draft.build.buildId || draft._id, address: principal?.address })
        took = true
        await drafts.updateOne({ _id: draft._id }, { $set: { buildAgain: false, buildReturned: false, buildAt: now() } })
      }
      // and so is a free try
      if (draft.mode === 'resources' && draft.tryReturned && caps.takeResourceTry) {
        await caps.takeResourceTry({ userId: person.userId })
        await drafts.updateOne({ _id: draft._id }, { $set: { tryReturned: false } })
      }
    } catch (error) {
      // none is left: the draft waits as it was
      if (took) await caps.giveBackBuild?.({ userId: person.userId, address: principal?.address, build: draft.build }).catch(() => null)
      await save(working, { stage: draft.stage, working: null, interview: draft.interview ?? null, failure: draft.failure ?? null, message: draft.message ?? null, ...(took && { buildAgain: true, buildReturned: true }) }).catch(() => null)
      throw error
    }
    try {
      working = await research(principal, person, working)
      const drafted = await drafting(principal, person, working)
      working = await reviewing(principal, person, drafted.draft)
      working = await improving(principal, person, working, drafted.input)
      working = await save(working, { stage: 'ready', working: null })
      if (onReady && working.script && !draft.script) Promise.resolve().then(() => onReady(person.userId)).catch(() => {})
      return view(working)
    } catch (error) {
      // what went wrong is kept with the failure (failureDetails: codes, counts and what the compiler said; never the
      // agent's words or a key), so a failed build can be diagnosed from its draft (ptc2 2026-12-06)
      const details = failureDetails(error)
      const failure = { code: error?.code || 'failed', message: failureMessage(error), ...(details && { details }) }
      const fresh = await drafts.findOne({ _id: draft._id })
      // a failed review leaves a usable draft: it is ready, unreviewed
      if (fresh?.script) await drafts.updateOne({ _id: draft._id }, { $set: { stage: 'ready', working: null, failure, rev: (fresh.rev || 0) + 1 } })
      else {
        // nothing was drafted: the build, and a free try of a course from resources, are the person's again
        if (await giveBackFailed(principal, person, draft._id)) failure.message = `${failure.message} ${BUILD_WORDS.givenBack}`
        await drafts.updateOne({ _id: draft._id }, { $set: { stage: 'failed', working: null, failure, rev: (fresh?.rev || 0) + 1 } })
      }
      if (fresh?.script) return view(await drafts.findOne({ _id: draft._id }))
      // (the caller hears the same plain words the draft keeps, never the provider's own answer)
      throw error?.status ? (failure.message === error.message ? error : problem(error.status, error.code || 'agent_unavailable', failure.message, error.details ? { details: error.details } : undefined)) : problem(502, 'agent_unavailable', failure.message)
    }
  }

  async function research(principal, person, draft) {
    refuseStudent(person)
    if (draft.mode === 'resources') return researchResources(principal, person, draft)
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
    const researchOnce = async (retry, avoid = '') => {
      const answered = await charged(person, draft, () => search(researchRequest({ ...base, retry, avoid }), principal))
      const candidates = parseCandidates(answered?.text)
      attempts.push({ retry, ...(avoid && { avoid: true }), candidates: candidates.length, incomplete: Boolean(answered?.incomplete), chars: String(answered?.text ?? '').length, ...(answered?.usage && { usage: answered.usage }) })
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
    // at most two pages from any one site (capPerSite, the gate's per-site limit), so no site carries the course
    let capped = capPerSite(confirmedSources(checked))
    let sources = capped.sources
    // one more round, simpler, on the same spending limit, told what to leave alone (the sites already used as often
    // as they may be, the sites whose pages would not open, the pages that did not hold up: avoidText); only addresses
    // not checked already are checked, and what the checker confirms of them joins what it confirmed before
    const another = async () => {
      const again = await researchOnce(true, avoidText({ full: capped.full, dropped: checked.dropped })).catch((error) => {
        // the build's spending limit has nothing left for it: the build goes on with what it has, as it would have
        if (error?.status === 402) return null
        throw error
      })
      const seen = new Set(candidates.map(candidateUrl).filter(Boolean))
      const fresh = list(again?.candidates).filter((c) => !seen.has(candidateUrl(c)))
      if (!fresh.length) return
      const more = await verifier.verifySources(fresh)
      checked = { artifacts: [...list(checked.artifacts), ...list(more.artifacts)], quotes: [...list(checked.quotes), ...list(more.quotes)], videos: [...list(checked.videos), ...list(more.videos)], dropped: [...list(checked.dropped), ...list(more.dropped)] }
      candidates = [...candidates, ...fresh]
      capped = capPerSite(confirmedSources(checked))
      sources = capped.sources
    }
    const searched = answered?.webSearch !== false
    // too few held up (pages that would not open, a paywall, a check phrase the page does not hold, no date): asked
    // once more. Never when the model searched nothing (no_web_search).
    if (sources.artifacts.length < PUBLIC_BUILD_LIMITS.minArtifacts && !retried && searched) await another()
    // still short of what a course needs, or the per-site cap left it short of the build's aim: one last round, only
    // while the build keeps its reserve for drafting and the review (canResearchMore)
    const short = sources.artifacts.length < PUBLIC_BUILD_LIMITS.minArtifacts || (capped.capped.length > 0 && sources.artifacts.length < PUBLIC_BUILD_LIMITS.researchTarget)
    // (never after answers that held no candidate at all: a model that keeps stopping short is not asked a third time)
    if (short && searched && candidates.length > 0 && attempts.length < PUBLIC_BUILD_LIMITS.researchRounds && await canResearchMore(draft)) await another()
    // the per-site cap never turns a course that could build into few_sources: when the cap alone leaves too few, the
    // build goes on with every confirmed page, as it did before the cap (the gate's links item then names the site;
    // a course below the bar still builds, only listing is gated)
    if (sources.artifacts.length < PUBLIC_BUILD_LIMITS.minArtifacts) {
      const every = confirmedSources(checked)
      if (every.artifacts.length >= PUBLIC_BUILD_LIMITS.minArtifacts) sources = every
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
  async function drafting(principal, person, draft, { improve = null } = {}) {
    const { audience, minutes, angle } = draft.interview
    const asked = draftRequest({ topic: draft.topic, audience, minutes, angle, sources: draft.sources, sensitive: draft.policy.sensitive, improve })
    const empties = []
    const attempt = async (request) => {
      const since = now()
      const response = await ask(person, draft, request, principal)
      const input = toolFields(readToolInput(response, ['sections', 'overview']), ['overview', 'sections', 'finale'])
      const made = partsFromDraft(input, { sources: draft.sources, sensitive: draft.policy.sensitive })
      if (made.parts.some((p) => p.kind === 'section')) return { input, made }
      // mended before it is asked for again: the sections that came back whole, when there are as many as the length
      // needs (mendDraft), so one broken section or a cut-off end never costs a second full draft
      const mended = mendDraft(response, input, { need: lengthBudget(minutes)?.sections || PUBLIC_BUILD_LIMITS.sections[0] })
      if (mended) {
        const fixed = partsFromDraft(mended, { sources: draft.sources, sensitive: draft.policy.sensitive })
        if (fixed.parts.some((p) => p.kind === 'section')) {
          console.log(`[course-draft] mended draft=${draft._id} sections=${mended.sections.length} attempt=${empties.length + 1}`) // eslint-disable-line no-console
          return { input: mended, made: fixed }
        }
      }
      // an empty draft: what came back, in shape only (never the agent's words), on the draft and the call's record
      const shape = draftShapeOf(response, input)
      empties.push(shape)
      await rejected(principal, person, draft, 'empty_draft', { attempt: empties.length, ...shape }, since)
      return { input, made }
    }
    // a draft with no usable section (the model ran out of room thinking, answered without the tool, or wrote a
    // section list that does not read) is asked for once more, on the same spending limit, with a smaller budget: the
    // fewest sections the length allows and the person's material cut to its opening (DRAFT_LEAN); a second empty one
    // fails, with what each answer held kept on the draft (failure.details) and in the log
    let { input, made } = await attempt(asked)
    if (made.parts.filter((p) => p.kind === 'section').length < 1) ({ input, made } = await attempt(leanDraftRequest({ topic: draft.topic, audience, minutes, angle, sources: draft.sources, sensitive: draft.policy.sensitive, improve })))
    if (made.parts.filter((p) => p.kind === 'section').length < 1) throw problem(502, 'agent_unavailable', BUILD_WORDS.noDraft, { details: { stage: 'draft', empty: empties } })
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
    const trimmed = trimColumns(drawable, { sources: draft.sources, sensitive: draft.policy.sensitive, minutes, now: now().getTime() }).parts
    // a question asked without its moment in view loses the journey that hid it (frameQuestions)
    const framed = frameQuestions(trimmed, { sources: draft.sources, sensitive: draft.policy.sensitive, minutes, now: now().getTime() }).parts
    // and a question that asks what nothing before it taught gets it taught first, in an earlier exhibit (teachFirst)
    const { parts, taught } = teachFirst(framed, { sources: draft.sources, sensitive: draft.policy.sensitive, minutes, now: now().getTime() })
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
    if (!compiled.ok) {
      const problems = compileProblems(compiled.problems)
      await rejected(principal, person, draft, 'compile', { stage: 'compile', problems, sections: sections.filter((s) => s.kind === 'section').length, steps: final.script.steps.length })
      throw problem(502, 'agent_unavailable', BUILD_WORDS.noDraft, { details: { stage: 'compile', problems } })
    }
    const hosts = sourceHosts(draft.sources)
    // no tool renames the course, so what the agent names it must publish: a title that claims an authority
    // (official, accredited, Slatebox as the body behind it) falls back to the source's own title or the topic, else
    // it is rewritten without those words (courseTitle: never a failed build over a title), and a badge name that is
    // not the title or a short form of it (or names a brand) becomes the title (course-policy.mjs checkBadge, which
    // publish runs too, with the same basedOn)
    const basedOn = draft.mode === 'resources' ? list(draft.resources) : null
    const spine = list(draft.resources).find((r) => r.role === 'spine') || list(draft.resources)[0]
    // the agent's own title only: partsFromDraft fills a missing one with FALLBACK_TITLE, which would stand in for the
    // source's title and the topic (TEST 2026-12-06, a history.com post: "A short course" over a printing-press course)
    const title = courseTitle({ made: words(input?.title, SCRIPT_LIMITS.title), source: draft.mode === 'resources' ? spine?.title : '', topic: draft.topic, slatebox: slateboxUseOf(basedOn), hosts })
    let badgeName = scrubBareHosts(made.badgeName, hosts)
    if (!badgeNameFits(title, badgeName, basedOn)) badgeName = badgeFromTitle(title)
    // a fresh draft is unreviewed: a review of an earlier draft never stands for it
    const saved = await save(draft, { title, summary: scrubBareHosts(made.summary, hosts), badgeName, sections, script: final.script, path: final.path, droppedSteps: made.dropped.length, taughtFirst: taught, rubric: null, working: improve ? 'improve' : 'review' })
    return { draft: saved, input }
  }

  // A research round past the second: only while the build keeps researchReserve of its spending limit for the draft
  async function canResearchMore(draft) {
    const status = await caps.buildStatus({ build: draft.build }).catch(() => null)
    if (!status || status.left === 'none' || status.busy) return false
    if (draft.build?.buildMicros === null || draft.build?.buildMicros === undefined || status.leftMicros === null || status.leftMicros === undefined) return true
    return status.leftMicros >= Math.max(PUBLIC_BUILD_LIMITS.improveMinMicros, PUBLIC_BUILD_LIMITS.researchReserve * draft.build.buildMicros)
  }
  // A self-review round may run: the build keeps improveReserve of its spending limit (and improveMinMicros) after it
  async function canImprove(draft) {
    const status = await caps.buildStatus({ build: draft.build }).catch(() => null)
    if (!status || status.left === 'none' || status.busy) return false
    if (draft.build?.buildMicros === null || draft.build?.buildMicros === undefined || status.leftMicros === null || status.leftMicros === undefined) return true
    return status.leftMicros >= Math.max(PUBLIC_BUILD_LIMITS.improveMinMicros, PUBLIC_BUILD_LIMITS.improveReserve * draft.build.buildMicros)
  }
  const DRAFTED = ['title', 'summary', 'badgeName', 'sections', 'script', 'path', 'droppedSteps', 'taughtFirst', 'rubric']
  // The gate's own items a rewrite can fix (the course's shape, its interactions, its time), as the findings it hands
  // the agent: each failing one's label and what it says (course-quality.mjs courseQuality, as the builder serves it)
  const SHAPE_ITEMS = new Set(['steps', 'exhibits', 'sections', 'era_checks', 'engagement', 'finale', 'exhibit_sources', 'cites', 'time', 'interaction-variety', 'interaction-runs', 'column-share', 'interaction-fit'])
  const shapeItems = (draft) => {
    try {
      const { items } = courseQuality({ script: draft.script, minutes: draft.interview?.minutes, sensitive: draft.policy?.sensitive || [], producerKinds: BUILDER_KINDS, now: now().getTime() })
      return items.filter((item) => !item.pass && item.severity === 'error' && SHAPE_ITEMS.has(item.id))
    } catch {
      return []
    }
  }
  const gapsOf = (draft) => shapeItems(draft).map((item) => `${item.label}: not yet. ${item.detail || ''} ${item.fixHint || ''}`.replace(/\s+/g, ' ').trim())

  /**
   * The self-review: while the quality review scores the draft below the gate's bar, the agent writes the whole course
   * again from the same confirmed sources with that review's scores and findings in hand (one draft call), and the
   * rewrite is reviewed again (one review call). The better reviewed course stays (a tie keeps the rewrite); a rewrite
   * that fails or scores lower is dropped and the course before it stands. At most improveRounds rounds, each only
   * while the build keeps its reserve for the author, every call on the build's spending limit like the rest.
   */
  async function improving(principal, person, draft, input) {
    let best = draft
    let bestInput = input
    let bestGaps = gapsOf(best)
    for (let round = 1; round <= PUBLIC_BUILD_LIMITS.improveRounds; round += 1) {
      if (!best.rubric || (rubricPasses(best.rubric) && !bestGaps.length) || !plain(bestInput)) break
      if (!(await canImprove(best))) break
      const review = { scores: { ...best.rubric.scores }, mean: best.rubric.mean, findings: [...teachFirstFindings(best.rubric.findings).map((f) => ({ sectionId: f.sectionId, text: f.text })), ...bestGaps.map((text) => ({ sectionId: null, text }))] }
      const history = [...list(best.rubric.history), { scores: review.scores, mean: review.mean }]
      let tried = null
      let failed = null
      // a course whose shape passes and whose review alone holds it under the bar is polished (the sections the review
      // names written again, driven by its per-dimension feedback, the rest kept); a shape item failing still gets
      // the whole course written again, as the shape is the course's, not a section's
      // a course whose only shape gap is a section check the gate reads as missing or short (era_checks: often a
      // question the compiler could not draw, dropped) is mended the same way: those sections' checks written again,
      // with the review's feedback too; kept only when the course then fails fewer of the gate's items
      const failingIds = shapeItems(best).map((item) => item.id)
      const mend = failingIds.length && failingIds.every((id) => id === 'era_checks') ? shortCheckSections(best.script, best.sections) : []
      const by = mend.length ? 'mend' : !bestGaps.length && !rubricPasses(best.rubric) ? 'polish' : 'rewrite'
      try {
        if (by === 'polish' || by === 'mend') {
          const polished = await polishing(principal, person, best, by === 'mend' ? { mend, gaps: bestGaps.length } : {})
          if (polished) tried = { draft: polished.draft, input: bestInput }
          else failed = { code: 'polish_unchanged' }
        } else {
          const rewritten = await drafting(principal, person, best, { improve: { draft: bestInput, review } })
          const reviewed = await reviewing(principal, person, rewritten.draft)
          tried = { draft: reviewed, input: rewritten.input }
        }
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
        best = await save(current, { ...Object.fromEntries(DRAFTED.map((key) => [key, best[key] ?? null])), rubric: { ...best.rubric, history: [...list(best.rubric.history), ...(tried?.draft.rubric ? [{ scores: { ...tried.draft.rubric.scores }, mean: tried.draft.rubric.mean, kept: false, by }] : failed ? [{ failed, by }] : [])] } })
        if (!tried) break
      }
    }
    return best
  }

  /**
   * The polish: the sections the review names (polishPlan) written again one call each with the review's own
   * per-dimension feedback (the scores, the rubric's line for each dimension under POLISH_AIM, that section's findings
   * and the course-wide ones), each keeping its steps (polishKeep), every call on the build's spending limit and only
   * while the build keeps its reserve. The course is then shaped as a draft is (fitToLength, repairToCompile,
   * trimColumns) and compiled; a section whose rewrite still breaks a shape item or the compiler goes back to what
   * it was, so a better-reviewed polish is never thrown out over a shape it changed. One review of the result.
   * → { draft (reviewed), revised: [sectionId] } | null (nothing usable came back)
   */
  async function polishing(principal, person, best, { mend = [], gaps: startGaps = 0 } = {}) {
    const plan = mend.length ? mendPlan(best.rubric, best.sections, mend) : polishPlan(best.rubric, best.sections)
    const sensitive = best.policy?.sensitive || []
    const minutes = best.interview?.minutes
    const revised = new Map()
    for (const sectionId of plan.targets) {
      if (revised.size && !(await canImprove(best))) break
      const section = best.sections.find((s) => s.sectionId === sectionId)
      if (!section || section.versions.length >= PUBLIC_BUILD_LIMITS.versions) continue
      const base = section.versions[section.current]
      const shown = { sectionId, kind: section.kind, title: base.title, steps: base.steps.filter((s) => s.id !== 'overview-disclaimer').map((s) => sourceIdsOf(s, best.sources)) }
      const feedback = { scores: { ...best.rubric.scores }, mean: best.rubric.mean, below: plan.below, findings: plan.findings.get(sectionId) || [], course: plan.course }
      try {
        const keep = polishKeep(base.steps, { checkAtLeast: mend.includes(sectionId) ? PUBLIC_BUILD_LIMITS.eraQuestions[0] : 0 })
        const response = await ask(person, best, polishRequest({ section: shown, feedback, keep, sources: best.sources }), principal)
        revised.set(sectionId, revisedSteps(best, section, sectionId, base, readToolInput(response, ['steps', 'check', 'headline'])))
      } catch (error) {
        // the spending limit ran out: what came back so far is used; any other failure leaves that section as it was
        if (error?.status === 402) break
      }
    }
    if (!revised.size) return null
    const at = now().toISOString()
    const shaped = (ids) => {
      const sections = best.sections.map((s) => (ids.has(s.sectionId) ? { ...s, versions: [...s.versions, { ...revised.get(s.sectionId), by: 'polish', at }], current: s.versions.length } : s))
      const live = sections.filter((s) => s.status !== 'discarded')
      const parts = live.map(partOf)
      const fitted = fitToLength(parts, { minutes, trim: [...ids] })
      const drawable = repairToCompile(fitted.removed.length ? fitted.parts : parts, { sources: best.sources, sensitive }).parts
      const trimmed = trimColumns(drawable, { sources: best.sources, sensitive, minutes, now: now().getTime() }).parts
      const firstTaught = teachFirst(frameQuestions(trimmed, { sources: best.sources, sensitive, minutes, now: now().getTime() }).parts, { sources: best.sources, sensitive, minutes, now: now().getTime() })
      const stepsOf = new Map(firstTaught.parts.map((p) => [p.sectionId, p.steps]))
      // what the shaping changed is written back: on the polished version, or as a version of its own elsewhere
      const out = sections.map((s) => {
        const steps = stepsOf.get(s.sectionId)
        if (!steps || s.status === 'discarded' || JSON.stringify(steps) === JSON.stringify(s.versions[s.current].steps)) return s
        if (ids.has(s.sectionId)) return { ...s, versions: s.versions.map((v, i) => (i === s.current ? { ...v, steps } : v)) }
        return { ...s, versions: [...s.versions, { title: s.versions[s.current].title, steps, by: 'polish', at }], current: s.versions.length }
      })
      const final = scriptFrom(out.filter((s) => s.status !== 'discarded').map(partOf), { sources: best.sources, sensitive })
      if (!compileDraft(final.script, final.path, { courseId: previewId(best._id) }).ok) return null
      return { sections: out, script: final.script, path: final.path, taught: firstTaught.taught, gaps: gapsOf({ script: final.script, interview: best.interview, policy: best.policy }).length }
    }
    let ids = new Set(revised.keys())
    let tried = shaped(ids)
    // the polish runs only on a course whose shape passes: a section whose rewrite breaks it goes back, the one whose
    // return mends the most first, until nothing fails (or nothing polished is left)
    while (ids.size && (!tried || tried.gaps > 0) && !(startGaps && tried && tried.gaps < startGaps)) {
      let pick = null
      for (const id of ids) {
        const fewer = new Set([...ids].filter((x) => x !== id))
        const out = fewer.size ? shaped(fewer) : null
        const gaps = out ? out.gaps : Infinity
        if (!pick || gaps < pick.gaps) pick = { ids: fewer, out, gaps }
      }
      ids = pick.ids
      tried = pick.out
    }
    if (!ids.size || !tried) return null
    const saved = await save(best, { sections: tried.sections, script: tried.script, path: tried.path, taughtFirst: mergeTaught(best.taughtFirst, tried.taught), rubric: null, working: 'improve' })
    return { draft: await reviewing(principal, person, saved), revised: [...ids] }
  }

  async function reviewing(principal, person, draft) {
    // the course as the learner meets it, section questions, answers and reveals included (reviewScript)
    const response = await ask(person, draft, reviewRequest({ script: reviewScript(draft.script, draft.sources), sources: draft.sources, minutes: draft.interview.minutes, audience: draft.interview.audience }), principal)
    const answerOf = readToolInput(response, ['scores'])
    const scores = plain(answerOf.scores) ? Object.fromEntries(RUBRIC_KEYS.map((key) => [key, Math.max(1, Math.min(5, Math.round(Number(answerOf.scores[key]) || 1)))])) : null
    if (!scores) return draft
    const mean = Math.round((RUBRIC_KEYS.reduce((sum, key) => sum + scores[key], 0) / RUBRIC_KEYS.length) * 10) / 10
    const ids = new Set(draft.sections.map((s) => s.sectionId))
    // a finding that says to ask before teaching is dropped (the r6 TEST walk's "move the prediction before the launch
    // exhibit"): the rule is a guess comes right after the lesson that teaches its answer (teach-first-advice.mjs)
    const findings = teachFirstFindings(list(answerOf.findings).filter(plain).map((f) => ({ sectionId: ids.has(f.sectionId) ? f.sectionId : null, text: words(f.text, 300) })).filter((f) => f.text))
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
    let sections = draft.sections.map((s, i) => (i === index ? section : s))
    // a changed course is taught before it is tested again (teachFirst): what it adds is written into the sections'
    // versions in force, and said to the person (taughtFirst)
    let taughtNow = []
    if (stale) {
      const sensitive = draft.policy?.sensitive || []
      const fixed = teachFirst(sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive, minutes: draft.interview?.minutes ?? null, now: now().getTime() })
      const stepsOf = new Map(fixed.parts.map((p) => [p.sectionId, p.steps]))
      sections = sections.map((s) => {
        const steps = stepsOf.get(s.sectionId)
        if (!steps || s.status === 'discarded' || JSON.stringify(steps) === JSON.stringify(s.versions[s.current].steps)) return s
        return { ...s, versions: s.versions.map((v, i) => (i === s.current ? { ...v, steps } : v)) }
      })
      taughtNow = fixed.taught
    }
    const final = scriptFrom(sections.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const set = { sections, script: final.script, path: final.path, ...(taughtNow.length && { taughtFirst: mergeTaught(draft.taughtFirst, taughtNow) }) }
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
    return view(await revising(principal, person, draft, sectionId, message))
  }

  /**
   * Improve the course with the person (owner 2026-12-05: the quality bar never refuses; Slatebox makes the work better
   * in the conversation): the improvements coaching offered (all of them, or the ones named), each one revision of its
   * section that is kept at once, then one quality review of the whole course. Every call is on the build's spending
   * limit and its revisions, like a revise; a section whose revision fails is left as it was and said so. The score
   * the course had and has now come back in plain words (coaching), with the next improvements if it is still under.
   * The better course stays: when the changes leave it worse (more of the bar's items failing, or as many and a lower
   * review), the course goes back to how it was and improved says so (kept false), as the self-review does; the
   * person's yes is to a better course, not to any change. A TEST walk (2026-12-05) saw one round of three revisions
   * drop the review from 3.6 to 3.2: the review is noisy, and a worse round must not stand.
   * → the build (view) with improved: { applied: [{ id, sectionId, section }], skipped: [{ id, sectionId, reason }],
   *   kept, before: { meetsBar, summary }, after: { meetsBar, summary } }
   */
  async function improve(principal, { draftId, suggestions: ids = null } = {}) {
    const { draft, person } = await load(principal, draftId)
    if (draft.stage !== 'ready') throw problem(409, 'not_ready', BUILD_WORDS.notReady)
    const before = coachOf(draft)
    const offered = list(before?.suggestions)
    const wanted = Array.isArray(ids) && ids.length ? offered.filter((sug) => ids.includes(sug.id) || ids.includes(sug.sectionId)) : offered
    if (!wanted.length) throw problem(409, 'nothing_to_improve', offered.length ? 'Name the improvements by their ids (fix-1, fix-2...), or leave them out to make all of them.' : 'There is nothing specific left to improve here. Revise a section in your own words instead.')
    let current = draft
    const applied = []
    const skipped = []
    // room for one more call on the build's spending limit (null: not metered here, or its own key)
    const room = async (calls) => {
      const left = (await budgetOf(current))?.leftMicros
      return !Number.isFinite(left) || left >= calls * IMPROVE_CALL_MICROS
    }
    for (const sug of wanted) {
      // each revision keeps room for the review that follows it
      if (!(await room(2))) {
        skipped.push(...wanted.slice(wanted.indexOf(sug)).map((rest) => ({ id: rest.id, sectionId: rest.sectionId, reason: 'build_spent', message: 'There is not enough agent time left on this build for that change.' })))
        break
      }
      try {
        const pending = await revising(principal, person, current, sug.sectionId, sug.message)
        const { index, section } = sectionOf(pending, sug.sectionId)
        section.current = section.pending
        section.pending = null
        section.status = 'kept'
        current = await changed(pending, index, section, { stale: true })
        applied.push({ id: sug.id, sectionId: sug.sectionId, section: sug.section })
      } catch (error) {
        skipped.push({ id: sug.id, sectionId: sug.sectionId, reason: typeof error?.code === 'string' ? error.code : 'failed', ...(error?.message && { message: String(error.message).slice(0, 200) }) })
        current = (await drafts.findOne({ _id: draft._id })) || current
        // out of agent time or revisions: the rest would fail the same way
        if ([402, 429].includes(error?.status) || error?.code === 'too_many_versions') break
      }
    }
    let kept = true
    if (applied.length) {
      // the review runs only with room for it; else it stays stale and publish keeps the course link only for review
      if (await room(1)) current = await rescore(principal, person, current)
      // worse than before: more of the bar's error items failing, or as many and a lower review (a review that could not
      // run is not compared: the changes stand and publish reviews them)
      const failingOf = (row) => { const q = qualityOf(row); return q ? q.items.filter((i) => !i.pass && i.severity !== 'warn').length : Infinity }
      const scored = current.rubric && !current.rubric.stale && draft.rubric
      if (scored) {
        const was = failingOf(draft)
        const now = failingOf(current)
        if (now > was || (now === was && current.rubric.mean < draft.rubric.mean)) {
          kept = false
          const history = [...list(draft.rubric.history), { scores: { ...current.rubric.scores }, mean: current.rubric.mean, kept: false, by: 'improve' }]
          const tried = [...list(draft.coachTried), ...wanted.filter((sug) => applied.some((a) => a.id === sug.id)).map((sug) => sug.text)].slice(-30)
          current = await save(current, { sections: draft.sections, script: draft.script, path: draft.path, rubric: { ...draft.rubric, history }, coachTried: tried })
        }
      }
    }
    // what keeps the course from being shared and the agent tried but could not fix (the revision failed, or the
    // course still has it after the change): coaching offers the author a way to fix it by hand from now on
    const still = new Set(list(coachOf(current)?.suggestions).filter((sug) => sug.blocking).map((sug) => sug.text))
    const missed = wanted.filter((sug) => sug.blocking && (skipped.some((sk) => sk.id === sug.id && sk.reason !== 'build_spent') || (applied.some((a) => a.id === sug.id) && still.has(sug.text)))).map((sug) => sug.text)
    if (missed.length) current = await save(current, { coachFailed: [...new Set([...list(current.coachFailed), ...missed])].slice(-30) })
    const shown = await view(current)
    return { ...shown, improved: { applied, skipped, kept, before: { meetsBar: Boolean(before?.meetsBar), summary: before?.summary || '' }, after: { meetsBar: Boolean(shown.coaching?.meetsBar), summary: shown.coaching?.summary || '' } } }
  }

  // revise's work on a loaded draft: the section's new version waits as pending → the saved draft
  async function revising(principal, person, draft, sectionId, message) {
    const { index, section } = sectionOf(draft, sectionId)
    const wish = tidyWords(message, PUBLIC_BUILD_LIMITS.revise + 1)
    if (!wish) throw problem(400, 'invalid_request', BUILD_WORDS.revise)
    if (wish.length > PUBLIC_BUILD_LIMITS.revise) throw problem(400, 'invalid_request', `Say it in ${PUBLIC_BUILD_LIMITS.revise} characters or fewer.`)
    const seen = checkText(wish, { mode: 'message' })
    if (seen.verdict !== 'ok') throw problem(422, 'declined', seen.message || DECLINE_COPY.off_task)
    if (section.versions.length >= PUBLIC_BUILD_LIMITS.versions) throw problem(409, 'too_many_versions', 'This section has been revised as often as it can be. Keep or discard it.')
    await caps.takeRevision({ userId: person.userId, build: draft.build })
    try {
      return await revisedDraft(principal, person, draft, { index, section, sectionId, wish })
    } catch (error) {
      // no revision came of it: it is not one of the build's
      await caps.giveBackRevision?.({ build: draft.build }).catch(() => null)
      throw error
    }
  }

  async function revisedDraft(principal, person, draft, { index, section, sectionId, wish }) {
    const base = section.versions[section.pending ?? section.current]
    const shownSection = { sectionId, kind: section.kind, title: base.title, steps: base.steps.filter((s) => s.id !== 'overview-disclaimer').map((s) => sourceIdsOf(s, draft.sources)) }
    const response = await ask(person, draft, reviseRequest({ section: shownSection, message: wish, sources: draft.sources }), principal)
    let { title, steps } = revisedSteps(draft, section, sectionId, base, readToolInput(response, ['steps', 'check', 'headline']))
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
    return save(draft, { sections: draft.sections.map((s, i) => (i === index ? section : s)) })
  }

  /**
   * A section's steps from what revise_course_section answered (an author's revision or the polish): the finale's
   * headline and body, or the steps through partSteps with the section's check (the one before it when the answer
   * has none), policy-checked and cleaned. Throws as revise always has. → { title, steps }
   */
  function revisedSteps(draft, section, sectionId, base, input) {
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
    return { title, steps }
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
    problems.push(...uncitedQuestionProblems(script.steps))
    const compiled = compileDraft(script, path)
    if (!compiled.ok) problems.push(...compiled.problems.map((p) => ({ code: 'slates', ...(p.stepId && { stepId: p.stepId }), message: p.message })))
    const policy = checkText(`${visibleText(script.steps, script.eras)} ${draft.title || ''} ${draft.summary || ''} ${draft.badgeName || ''}`, { mode: 'content' })
    if (policy.verdict !== 'ok') problems.push({ code: 'policy', message: DECLINE_COPY.blocked })
    // the title and badge rules publish checks (the issuer is publish's: it names the author)
    for (const p of checkBadge({ title: draft.title, badgeName: draft.badgeName, issuer: 'the author', basedOn: draft.mode === 'resources' ? list(draft.resources) : null }).problems) if (p.field !== 'issuer') problems.push({ code: p.code, message: p.message })
    const { script: withoutQuestions, checks } = splitEraChecks(script)
    const { script: published, secrets } = splitScript(withoutQuestions)
    return {
      script, published, secrets, checks, path, compiled: compiled.compiled,
      eraCheckQuestions: Object.fromEntries(Object.entries(checks).map(([id, c]) => [id, c.questions.length])),
      title: draft.title, summary: draft.summary, badgeName: draft.badgeName, minutes: draft.interview?.minutes ?? null, audience: draft.interview?.audience ?? null,
      sensitive: [...(draft.policy?.sensitive || [])], rubric: draft.rubric || null, problems, policy: policy.verdict,
      // a course from the person's own resources credits them on the course page and the badge
      ...(draft.mode === 'resources' && { basedOn: basedOnOf(draft.resources, { credit: draft.attestation?.credit || '', own: draft.attestation?.own === true }), provided: list(draft.attestation?.resources).map((r) => ({ ...r })) }),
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
  async function component(principal, { draftId, sectionId, action, stepId = null, after = null, component: spec = null, citeIds = null } = {}) {
    const { draft } = await load(principal, draftId)
    const { index, section } = sectionOf(draft, sectionId)
    if (!COMPONENT_ACTIONS.includes(action)) throw problem(400, 'invalid_request', 'Say add, swap, remove, question or cite.', { details: { field: 'action' } })
    if (AUTHOR_FIX_ACTIONS.includes(action)) return view(await authorFix(draft, index, section, { action, stepId, spec, citeIds }))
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

  // ---- the author's own fix (fix/builder-coach-blocker) ---------------------------------------------------------------
  /**
   * The author's own fix for what keeps a course from being shared (coaching's manual), kept at once: question adds a
   * question to the section's knowledge check (made when it has none), read by the same code the agent's checks go
   * through and resting on a confirmed source; cite names the sources a step rests on (only sources the course shows,
   * the ones a cite may name). The policy on every word and a trial compile, like a component. No agent call and no
   * revision used; the quality review is marked stale (publish reviews it again) and the checklist is read again at
   * once, so a fixed course can be shared straight away. → the saved draft
   */
  async function authorFix(draft, index, section, { action, stepId, spec, citeIds }) {
    // a section left out is not changed by hand (that would bring it back unseen); a change waiting on it would, kept
    // later, silently replace the author's fix (keep takes the pending version, built before it)
    if (section.status === 'discarded') throw problem(409, 'section_left_out', 'This section is left out of the course. Bring it back first, then fix it.')
    if (section.pending !== null && section.pending !== undefined) throw problem(409, 'pending_change', 'A change to this section is waiting. Keep it or discard it first, then fix it yourself.')
    if (section.versions.length >= PUBLIC_BUILD_LIMITS.versions) throw problem(409, 'too_many_versions', 'This section has been changed as often as it can be. Keep or discard it.')
    const base = section.versions[section.current]
    const steps = structuredClone(base.steps)
    const artifacts = new Map(list(draft.sources?.artifacts).map((a) => [a.id, a]))
    const shown = shownSources(draft)
    const shownIds = new Set(shown.map((src) => src.id))
    const cite = (ids) => [...new Set(list(ids).filter((id) => shownIds.has(String(id))).map((id) => artifacts.get(String(id))?.url).filter(Boolean))].slice(0, 4)
    const needSource = (what) => problem(400, 'cites_required', `${what} names the source it rests on: pick one of the course's sources.`, { details: { field: 'citeIds', sources: shown.map((src) => ({ id: src.id, title: src.title })) } })
    let fixed = null
    if (action === 'question') {
      if (section.kind !== 'section') throw problem(409, 'no_knowledge_check', 'Only a section ends with a knowledge check: pick one of the course\'s sections.')
      const asked = plain(spec?.question) ? spec.question : plain(spec) && spec.prompt ? spec : null
      const raw = asked ? { ...asked, ...(!Array.isArray(asked.citeIds) && Array.isArray(spec?.citeIds ?? citeIds) && { citeIds: spec?.citeIds ?? citeIds }) } : null
      const made = raw ? questionOf(raw, cite, { group: true }) : null
      if (!made) throw problem(400, 'invalid_request', 'Give the question: what it asks, two to four answers and which one is right.', { details: { field: 'component' } })
      if (!made.cites.length) throw needSource('A question')
      let check = steps.find((st) => st.kind === 'eraCheck')
      if (stepId && check && check.id !== stepId) throw problem(404, 'not_found', 'Name this section\'s knowledge check.', { details: { field: 'stepId' } })
      if (!check) {
        check = { id: `${section.sectionId}c${section.versions.length}-check`, kind: 'eraCheck', era: section.sectionId, title: 'Check what you learned', pathStepId: `${section.sectionId}-check`, questions: [] }
        steps.push(check)
      }
      if (list(check.questions).length >= PUBLIC_BUILD_LIMITS.eraQuestions[1]) throw problem(409, 'check_full', `This knowledge check already holds ${PUBLIC_BUILD_LIMITS.eraQuestions[1]} questions.`)
      check.questions = [...list(check.questions), { ...made.question, cites: made.cites }]
      if (checkText(visibleText([{ kind: 'eraCheck', questions: [made.question] }]), { mode: 'content' }).verdict !== 'ok') throw problem(422, 'declined', DECLINE_COPY.blocked)
      fixed = check.id
    } else {
      const step = steps.find((st) => st.id === stepId)
      if (!step) throw problem(404, 'not_found', 'Name the step of this section to cite.', { details: { field: 'stepId' } })
      const urls = cite(citeIds ?? spec?.citeIds)
      if (!urls.length) throw needSource('The step')
      const known = new Set(shown.map((src) => urlKey(src.url)))
      if (step.kind === 'eraCheck') step.questions = list(step.questions).map((qn) => (list(qn.cites).some((url) => known.has(urlKey(url))) ? qn : { ...qn, cites: urls }))
      else step.cites = urls
      fixed = step.id
    }
    const trial = draft.sections.map((s, i) => (i === index ? { ...s, versions: [...s.versions, { title: base.title, steps }], current: s.versions.length } : s))
    const tried = scriptFrom(trial.filter((s) => s.status !== 'discarded').map(partOf), { sources: draft.sources, sensitive: draft.policy?.sensitive || [] })
    const compiled = compileDraft(tried.script, tried.path)
    if (!compiled.ok) throw problem(422, 'course_not_ready', `That change can't be drawn as the course's slates: ${compiled.problems.map((p) => p.message).join(' ').slice(0, 300)}`, { details: { problems: compiled.problems.slice(0, 12) } })
    section.versions.push({ title: base.title, steps, by: 'author', action, stepId: fixed, at: now().toISOString() })
    section.current = section.versions.length - 1
    section.status = 'kept'
    return changed(draft, index, section, { stale: true })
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
        // a review that cannot run (the build's agent time is spent, the agent is down) never blocks the publish (owner
        // 2026-12-05: the quality bar never refuses): the review stays stale and publish keeps the course link only, the
        // catalog waiting for a reviewer (public-publish.mjs), so nothing is ever listed on an older course's scores
        await reviewing(principal, person, draft).catch(() => null)
      }
    }
    const final = await finalScript(principal, { draftId })
    if (final.problems.length) {
      throw problem(422, 'quality_failed', `Not ready to publish yet: ${final.problems.slice(0, 6).map((p) => p.message).join('; ')}.`, { details: { problems: final.problems.slice(0, 20) } })
    }
    const entry = publishEntry(final)
    await drafts.updateOne({ _id: draftId }, { $set: { entry, minutes: final.minutes, ...(final.rubric && { rubric: final.rubric }), updatedAt: now() } })
    // publishing a course from resources keeps what it cites (its source pages) for as long as the course is there
    if (review && list(final.provided).length && resources?.store) {
      for (const { resourceId } of final.provided) {
        try { await resources.store.updateOne({ _id: resourceId, userId: current.userId }, { $unset: { expiresAt: '' }, $set: { cited: true } }) } catch { /* kept 30 days at least */ }
      }
    }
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
    // the engine's refusal to draw (its plan checks) in the person's words, as publish says it (public-publish.mjs)
    const made = await slatePreview.publish({ compiled: result.compiled, itemId, version, owner: { userId: person.userId }, name: `Preview: ${draft.title || draft.topic}`, readable: false, classCopy: draftMark(draft) })
      .catch((error) => {
        if (error?.status) throw error
        console.log(`[course-draw] preview refused: ${String(error?.message || error).slice(0, 300)}`) // eslint-disable-line no-console
        throw problem(422, 'course_not_drawable', 'Slatebox could not draw this preview as slates. Try again in a moment; if it happens again, revise or discard the section you changed last.')
      })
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

  // A draft an app started is that app's (tokenId) until somebody else works on it: the person in Slatebox, or another
  // app of theirs. From then on it goes by its own date, not when the first app is disconnected (connections/forget.mjs).
  const worked = (step) => async (principal, input = {}, ...rest) => {
    // before the step, which can take minutes: from the first word of theirs it is theirs
    if (typeof input?.draftId === 'string' && principal?.userId) {
      await drafts.updateOne({ _id: input.draftId, userId: principal.userId, tokenId: { $nin: [null, connectionOf(principal)] } }, { $unset: { tokenId: '' } })
    }
    return step(principal, input, ...rest)
  }

  return Object.freeze({ start, answer: worked(answer), talk: worked(talk), addResource, fromSlate, settled, revise: worked(revise), improve: worked(improve), keep: worked(keep), discard: worked(discard), component: worked(component), status, preview, previewSlates, finalScript, forPublish, view, tryAnswer })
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
  for (const key of ['kicker', 'headline', 'body', 'when', 'whatChanged', 'whyItMattered', 'keyFacts', 'summary', 'caption', 'prompt', 'options', 'labels', 'choices', 'answer', 'reveal', 'question']) if (step[key] !== undefined) out[key] = structuredClone(step[key])
  if (step.hero?.scene) out.scene = step.hero.scene
  if (step.kind === 'exhibit') out.artifactIds = ids(step.artifacts.map((a) => a.url))
  if (step.kind === 'artifact') out.artifactId = ids([step.artifact?.url])[0]
  if (step.kind === 'video') out.videoId = (list(sources?.videos).find((v) => urlKey(v.url) === urlKey(step.media?.url)) || {}).id
  if (step.quote) out.quoteId = (list(sources?.quotes).find((q) => q.text === step.quote.text) || {}).id
  if (step.cites) out.citeIds = ids(step.cites)
  if (ROUND2_DRAFTED.includes(step.kind)) Object.assign(out, round2Draft(step.kind, step), { teaches: step.teaches })
  const questionShown = (q) => (GROUP_QUESTION_TYPES[q.type] ? { type: q.type, prompt: q.prompt, ...round2Draft(GROUP_QUESTION_TYPES[q.type], q), ...(q.explain && { explain: q.explain }), ...(q.teaches && { teaches: q.teaches }), ...(q.taughtBy && { taughtBy: q.taughtBy }), ...(q.taughtAs && { taughtAs: q.taughtAs }) } : { ...q, cites: undefined })
  if (step.kind === 'eraCheck') return { kind: 'check-of-section', questions: (step.questions || []).map((q) => ({ ...questionShown(q), citeIds: ids(q.cites) })) }
  return out
}

export { STAGES as PUBLIC_BUILD_STAGES }
// courses from the person's own resources: the pure parts, for the request goldens and the tests
export { talkRequest, providedSources, resourceDefaults, readPlan, basedOnOf } from './resource-course.mjs'
