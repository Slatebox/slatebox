// Course scripts (Slatebox Learn v2): what the guided course player plays, one step at a time. Pure: no Meteor, no
// database; the engine's media reader is the one place a video address is read. The course page, the player, the
// server's enrollments and the node tests read this file. The content units write a script; the player plays it.
//
// Taking a course is a guided presentation, never a free-form canvas: the learner clicks Next through the overview's
// chapters, each moment's exhibit, the papers and videos, and the questions mixed in between. The course's slates are
// read-only to a learner (drawn, never saved). Their answers live in their own records (learnResponses, learnProgress).
//
// A script, as the library keeps it in a course version (content.script; the answers sit in the course pack's
// secrets, never in the version):
//
//   { v: 1, courseId, eras: [Era], type: { display, text, mono }, steps: [Step] }
//   Era    { id, title, span, palette: { bg, bg2, ink, accent, accent2, muted } }   (#rrggbb each; AA contrast: ink and
//          muted on bg and bg2 at 4.5:1, accent on bg at 3:1 for large display type)
//   Step   { id, kind, era, title, pathStepId?, credits?: [Credit], ...the kind's own fields }
//
//   chapter     { pathStepId (a present or read step), kicker, headline, body?, hero?: { scene, alt }, slateRef? }
//               An overview chapter. Reaching the last chapter of a present step counts as its deck's last slide.
//   exhibit     { pathStepId (a read step), when, hero: { scene, alt } , artifacts: [Artifact] (1 to 8), quote?: Quote,
//               whatChanged, whyItMattered, labels?: { changed?, why? }, beforeAfter?: { before, after }, slateRef? }
//               A moment. Open MOMENT_READ_SECONDS on the server's clock counts as reading its path step.
//               code?: { file, url (https: the file as published), from (its first line number), lines: [line] (1 to
//               CODE_LIMITS.lines, each as written in the file: no line is retyped), highlight?: [line numbers to light],
//               caption?, copyright (the copyright line as the license states it), license (e.g. MIT) }: a code card on
//               the moment, set in the course's mono face with numbered and highlighted lines. With camera: 2 it is the
//               moment's specimen, the place the camera pushes into. Only code whose license allows adapting it.
//   artifact    { artifact: Artifact, reader: 'side', summary? }          a paper or page, read in the side reader
//   video       { media: { url, title, publisher, credit }, caption? }  YouTube or Vimeo from the original publisher,
//               played in the provider's privacy player only once the learner presses play
//   poll        { interactionId, prompt, options: [2 to 6] }             ungraded
//   confidence  { interactionId, prompt, scale: 5, labels: [low, high] }
//   predict     { interactionId, prompt, choices: [2 to 4], answer, reveal, cites? }   answer and reveal go to the secrets
//   check       { interactionId, question: { type: single|truefalse|multi, prompt, choices?, answer, explain? }, cites? }
//               one question; answer and explain go to the secrets
//               cites: [artifact url] (1 to 4), the artifacts of this script the question rests on. Optional here; a
//               public course must cite on every predict and check (validateScript's requireCites).
//   reflect     { interactionId, prompt, maxChars (<= 1200, default 600) }   private: the course's owner sees a count only
//   eraCheck    { pathStepId (a check step) }                            the step's whole knowledge check, graded on the
//               server against the course pack's keys; passing counts toward the certificate
//   exercise    { pathStepId (an exercise step) }                        the group exercise (participants work in their
//               own session space, never on the course's slates)
//   finale      { headline, body? }
//
// Round 2 (interactions that teach better than a column; each is a real smart component of the engine catalog). The
// secret fields go to the secrets (splitScript), never into the published script:
//   timeline    { interactionId, prompt, unit: year|month|day, range: [start, end], chips: [{ id, label, at (secret),
//               factId? }] (1 to 12), rows?: [{ id, label }], anchors?: [{ label, at }], tolerance?: { full, half } }
//               a month is 'YYYY-MM', a day 'YYYY-MM-DD'; every chip has its at (a truth to reveal) or none does
//   estimate    { interactionId, prompt, scale: linear|log, range: [min, max], unit?, format?, mode: point|range,
//               answer (secret), tolerance? (secret), anchors?: [{ label, at }], reveal? (secret), factId? }
//   spectrum    { interactionId, prompt, labels: [left, right], pairsWith?: an earlier spectrum's interactionId }
//   rank        { interactionId, prompt, items: [2 to 8], top?, direction? (what comes first, in the question's words),
//               answer? (secret: every item, first to last) }
//   tree        { interactionId, prompt, root, parents: [{ id, label, under?, place? }], cards: [{ id, label,
//               under (secret) }] }  a parent to place keeps its under in the secrets too
//   pipeline    { interactionId, prompt, slots: [{ id, label?, caption? (secret) }], pieces: [{ id, label,
//               slot (secret): a slot's id, or null for a decoy }], loop? }
// A practice question in a lesson (a check, or a timeline, estimate, ranking, tree or flow on its own: PRACTICE_HINT_KINDS)
// may carry hint: a short nudge (HINT_CHARS or fewer, never the answer), its first hint after a wrong try (assessment.mjs
// practiceHint: then the stop that taught it, then which pieces are right). An eraCheck is the badge's own check: no hints.
// Any step but the finale may carry quick: true, marking it for the course's quick run (course-quick.mjs: the opening,
// 3 or 4 core exhibits and 2 badge checks, 12 stops or fewer with the finale, played on the same slate).
// Every interactive step may say what it teaches (teaches: one of TEACHES) and cite its artifacts (cites: a public
// course must cite on every step that holds a truth). A reflect may carry toRetro: true (its owner may take it into the
// retro). chain, riskmap, spot, dial and scenario are designed and switched off (PLANNED_KINDS): a script naming one is
// refused with a clear message until their smart components land.
//
// An eraCheck may hold its own questions (questions: [Question]; else its path step's questions are played). A question
// is a classic one ({ type: single|truefalse|multi|order|match, ... }, quiz.mjs) or a round 2 one, written as that
// kind's step without its interactionId: { type: place (a timeline) | estimate | rank | tree | slot (a pipeline), ... }.
// A check with any round 2 question (or layout: 'group') is a check group: one board per question, sharing its
// checkStepId; the pass mark is a percentage of the group's summed points. A check of classic questions alone stays one
// board, as it always was.
//
//   Artifact { type: paper|announcement|code|model|dataset|record|law|talk|article|page, title, authors? | org?,
//              date (YYYY, YYYY-MM or YYYY-MM-DD), venue?, url (https), check, verifiedAt? }
//              check: a phrase the page must contain (scripts/learn-course-sources.mjs fetches it again)
//   Quote    { text (25 words or fewer, without quotation marks: the player adds them), by, source (https), check }
//   Credit   { what, who, license, url }
//
// Camera journeys (course-journey.mjs; owner 2026-12-05: a course is a guided journey across one slate, never a deck of
// single-station cuts). A script with `camera: 2` is laid out to travel across (the course map, a rail of moments per
// era, a paper specimen per moment) and its tour gets beats. Then any step may carry
//   journey  { before?: [move] (at most 3), after?: [move] (at most 2, played once the question is answered), skip?: true }
//            a move is a preset name (overview, enter-era, walk, inspect, connect, compare, question-in-context,
//            reveal-in-context) or { move: overview|zoom|pan|push|pull|hold, target, reason: context|compare|follow|
//            detail|connect|arrive, focus?, duration? } aimed at a named region: course, spine, era, rail, pin, moment,
//            specimen, quote, beforeAfter, cluster, station, era:<id>, moment:<id>, pin:<id>, thread:<id>, pins:<id>,<id>
//   buildsOn (exhibit) [exhibitId | { id, label? (4 words or fewer) }] (at most 3): drawn as threads between the moments
// Without a journey the defaults (defaultJourney) use the canvas; a target the slate lacks is refused when compiled.
//
// Interactive steps (poll, confidence, predict, check, reflect, eraCheck) never block Next: a learner may skip one.
// Only eraCheck counts toward completion (its path step's pass mark and the certificate rule, as before).
import { parseMediaUrl } from 'slateboxjs/operations'
import { journeyProblems } from './course-journey.mjs'

export const SCRIPT_VERSION = 1
/** Round 2's interactions (each a smart component of the engine catalog under the same name). */
export const ROUND2_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
export const SCRIPT_KINDS = Object.freeze(['chapter', 'exhibit', 'artifact', 'video', 'poll', 'confidence', 'predict', 'check', 'reflect', 'eraCheck', 'exercise', 'finale', ...ROUND2_KINDS])
/** The steps a learner answers (each with an interactionId, except eraCheck which answers by its path step). */
export const INTERACTIVE_KINDS = Object.freeze(['poll', 'confidence', 'predict', 'check', 'reflect', 'eraCheck', ...ROUND2_KINDS])
/** The answer kinds every course could always play (the classic column boards and the reflection). */
export const CLASSIC_ANSWER_KINDS = Object.freeze(['poll', 'confidence', 'predict', 'check', 'reflect'])
export const ANSWER_KINDS = Object.freeze([...CLASSIC_ANSWER_KINDS, ...ROUND2_KINDS])
/** The kinds drawn on a line (the engine's axis board). */
export const AXIS_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum'])
/**
 * Wave B: designed (course-interactions-r2 design, sections 2.7 to 2.11) and switched off until their smart components
 * land in the engine. A script naming one is refused with this sentence, never played as something else.
 */
export const PLANNED_KINDS = Object.freeze({ chain: 'connect cause and effect', riskmap: 'place on a 2 by 2', spot: 'find it in the picture', dial: 'drag and watch', scenario: 'choose your path' })
/** The practice questions that may carry a hint (a nudge after a wrong try), and how long it may be. */
export const PRACTICE_HINT_KINDS = Object.freeze(['check', 'timeline', 'estimate', 'rank', 'tree', 'pipeline'])
export const HINT_CHARS = 160
/** What an interactive step teaches: the concept the interaction is chosen from (course-quality.mjs FIT reads it). */
export const TEACHES = Object.freeze(['when', 'how-much', 'stance', 'priority', 'is-a', 'flow', 'leads-to', 'two-factors', 'spot', 'depends', 'decide', 'recall', 'reflect'])
/** A check group's round 2 question types, and the step kind each one is built as. */
export const GROUP_TYPES = Object.freeze({ place: 'timeline', estimate: 'estimate', rank: 'rank', tree: 'tree', slot: 'pipeline' })
/** Wave B's question types: declared by the engine's answer contract and refused there until their boards land. */
export const PLANNED_QUESTION_TYPES = Object.freeze({ connect: 'chain', quadrant: 'riskmap', spot: 'spot', band: 'dial', route: 'scenario' })
/** A check's classic question types (quiz.mjs buildQuizBoard). */
export const CLASSIC_TYPES = Object.freeze(['single', 'truefalse', 'multi', 'order', 'match'])
export const AXIS_UNITS = Object.freeze(['year', 'month', 'day', 'number', 'percent'])
export const AXIS_FORMATS = Object.freeze(['percent', 'count', 'money', 'plain'])
export const ROUND2_LIMITS = Object.freeze({ chips: 12, anchors: 6, rows: 6, rowLabel: 40, label: 80, caption: 160, rankItems: 8, treeParents: 8, treeCards: 12, slots: 6, pieces: 10, groupQuestions: 12 })
export const ARTIFACT_TYPES = Object.freeze(['paper', 'announcement', 'code', 'model', 'dataset', 'record', 'law', 'talk', 'article', 'page'])
export const QUESTION_TYPES = Object.freeze(['single', 'truefalse', 'multi'])
/** Videos come from these hosts only (a subset of the engine's MEDIA_PROVIDERS: official channels post here). */
export const SCRIPT_VIDEO_PROVIDERS = Object.freeze(['youtube', 'vimeo'])
/** The faces the app serves itself (web/app/public/fonts/fonts.css): no font CDN. */
export const SELF_HOSTED_FONTS = Object.freeze(['Fraunces', 'Lora', 'Inter', 'IBM Plex Mono', 'Space Grotesk', 'Anton', 'Abril Fatface', 'Manrope', 'PT Sans'])
/** A code card: at most 16 lines of up to 110 characters, so it reads at the size the camera pushes in to. */
export const CODE_LIMITS = Object.freeze({ lines: 16, lineChars: 110, file: 120, caption: 300, copyright: 160, license: 40 })
export const SCRIPT_LIMITS = Object.freeze({ steps: 200, title: 140, text: 700, prompt: 300, option: 90, options: 6, choices: 4, artifacts: 8, quoteWords: 25, reflectChars: 1200, credits: 12 })
/** The most key facts an exhibit's own script may give its room (course-teach.mjs keyFactsByExhibit). */
export const KEY_FACTS_MAX = 6
/** The most artifacts one predict or check may cite. */
export const CITE_LIMIT = 4
export const BODY_CONTRAST = 4.5
export const DISPLAY_CONTRAST = 3
/** Which kind of path step each script kind stands for (deriveProgress keeps working on the path). */
export const PATH_KIND_FOR = Object.freeze({ chapter: ['present', 'read'], exhibit: ['read'], eraCheck: ['check'], exercise: ['exercise'] })
/** The artifact type's icon in the kit (kit/icons.mjs, Noun Project, public domain with credit). */
export const ARTIFACT_ICONS = Object.freeze({ paper: 'document', announcement: 'megaphone', code: 'code', model: 'sparkle', dataset: 'database', record: 'trophy', law: 'gavel', talk: 'presentation', article: 'book', page: 'globe' })
export const ARTIFACT_WORDS = Object.freeze({ paper: 'Paper', announcement: 'Announcement', code: 'Code', model: 'Model release', dataset: 'Dataset', record: 'Record', law: 'Law', talk: 'Talk', article: 'Article', page: 'Page' })
export const DEFAULT_TYPE = Object.freeze({ display: 'Fraunces', text: 'Lora', mono: 'IBM Plex Mono' })

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const HEX = /^#[0-9a-fA-F]{6}$/
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const https = (value) => {
  try { return new URL(String(value)).protocol === 'https:' } catch { return false }
}
export const wordCount = (value) => (text(value).match(/\S+/g) || []).length

// ---- contrast ----------------------------------------------------------------------------------------------------

const channel = (c) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}
/** WCAG contrast ratio of two #rrggbb colors (1 to 21). */
export function contrastRatio(a, b) {
  if (!HEX.test(String(a)) || !HEX.test(String(b))) return 1
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// ---- the art-directed palettes -----------------------------------------------------------------------------------

/**
 * The palettes the AI course's eras wear (a content unit may choose its own; every one passes AA): a warm black for the
 * opening and closing, deep navy and aqua for deep learning, aubergine and coral for transformers, ink and lime for
 * agents. Exported so a course without its own palette has a look.
 */
export const ERA_PALETTES = Object.freeze({
  opening: Object.freeze({ bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', accent2: '#f08a5d', muted: '#cbbca5' }),
  deep: Object.freeze({ bg: '#0a1b28', bg2: '#123a4c', ink: '#f3efe6', accent: '#5fd3c6', accent2: '#f2b84b', muted: '#b4c8d1' }),
  transformer: Object.freeze({ bg: '#1d0e2c', bg2: '#3a1650', ink: '#fbf3ea', accent: '#ff9f6b', accent2: '#c9a8ff', muted: '#d6c3e0' }),
  agents: Object.freeze({ bg: '#0b0e0c', bg2: '#1a2a1f', ink: '#f4f6ef', accent: '#c6f36b', accent2: '#7fd6ff', muted: '#bccabb' }),
})
const PALETTE_ORDER = ['deep', 'transformer', 'agents']

/** The kit's hero-scene tokens (kit/tokens.mjs) painted from an era's palette: a scene wears the era. */
export function sceneTokens(palette) {
  const p = palette || ERA_PALETTES.opening
  return {
    'sky-1': p.bg, 'sky-2': p.bg2, 'sky-3': p.accent2, sun: p.accent, glow: p.accent2, far: p.bg2, near: p.bg,
    'accent-1': p.accent2, 'accent-2': p.accent, 'accent-3': p.muted, paper: p.ink, screen: p.bg, ink: p.bg,
  }
}

/** The CSS custom properties a step's frame wears. */
export function paletteVars(palette) {
  const p = palette || ERA_PALETTES.opening
  return { '--sb-bg': p.bg, '--sb-bg2': p.bg2, '--sb-ink': p.ink, '--sb-accent': p.accent, '--sb-accent2': p.accent2, '--sb-muted': p.muted }
}

// ---- validation --------------------------------------------------------------------------------------------------

/**
 * Every problem a script has, at once. `course` is the course record (its path) the script plays: every pathStepId
 * must name a step of the right kind, and every required read, present and check step must be played somewhere, so
 * finishing the script can finish the course. requireCites (the public gate): every predict and check cites the
 * artifacts it rests on. A cite always names an artifact of this script. → { ok, problems: [{ code, stepId?, message }] }
 */
export function validateScript(script, course = null, { requireCites = false } = {}) {
  const problems = []
  const bad = (code, message, stepId) => problems.push({ code, message, ...(stepId && { stepId }) })
  if (!plain(script)) return { ok: false, problems: [{ code: 'not_a_script', message: 'A course script is an object with eras and steps.' }] }
  if (script.v !== SCRIPT_VERSION) bad('version', `A course script is version ${SCRIPT_VERSION}.`)
  const eras = Array.isArray(script.eras) ? script.eras : []
  if (!eras.length) bad('no_eras', 'A course script has at least one era.')
  const eraIds = new Set()
  for (const era of eras) {
    if (!plain(era) || !SLUG.test(String(era.id || ''))) { bad('era_id', 'Each era has an id: a short slug.'); continue }
    if (eraIds.has(era.id)) bad('era_twice', `Two eras are called ${era.id}.`)
    eraIds.add(era.id)
    if (!text(era.title)) bad('era_title', `Era ${era.id} has a title.`)
    const p = era.palette
    const keys = ['bg', 'bg2', 'ink', 'accent', 'accent2', 'muted']
    if (!plain(p) || keys.some((key) => !HEX.test(String(p[key] || '')))) { bad('palette', `Era ${era.id}'s palette names ${keys.join(', ')} as #rrggbb.`); continue }
    for (const [fg, bg, min] of [['ink', 'bg', BODY_CONTRAST], ['ink', 'bg2', BODY_CONTRAST], ['muted', 'bg', BODY_CONTRAST], ['muted', 'bg2', BODY_CONTRAST], ['accent', 'bg', DISPLAY_CONTRAST], ['accent2', 'bg', DISPLAY_CONTRAST]]) {
      const ratio = contrastRatio(p[fg], p[bg])
      if (ratio < min) bad('contrast', `Era ${era.id}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, under ${min}:1.`)
    }
  }
  const type = plain(script.type) ? script.type : {}
  for (const role of ['display', 'text']) if (type[role] !== undefined && !SELF_HOSTED_FONTS.includes(type[role])) bad('font', `The ${role} face ${type[role]} is not one the app serves itself (${SELF_HOSTED_FONTS.join(', ')}).`)
  const steps = Array.isArray(script.steps) ? script.steps : []
  if (!steps.length) bad('no_steps', 'A course script has steps.')
  if (steps.length > SCRIPT_LIMITS.steps) bad('too_many_steps', `A course script has at most ${SCRIPT_LIMITS.steps} steps.`)
  const pathById = new Map((course?.path || []).map((step) => [step.stepId, step]))
  const ids = new Set()
  const interactions = new Set()
  const played = new Set()
  for (const [i, step] of steps.entries()) {
    const where = plain(step) && SLUG.test(String(step.id || '')) ? step.id : `step ${i + 1}`
    if (!plain(step) || !SLUG.test(String(step.id || ''))) { bad('step_id', `Step ${i + 1} has an id: a short slug.`); continue }
    if (ids.has(step.id)) bad('step_twice', `Two steps are called ${step.id}.`, step.id)
    ids.add(step.id)
    if (Object.hasOwn(PLANNED_KINDS, String(step.kind))) {
      bad('kind_off', `${where}: ${step.kind} (${PLANNED_KINDS[step.kind]}) is planned and not switched on yet. Use one of: ${ROUND2_KINDS.join(', ')}, or a classic kind.`, step.id)
      continue
    }
    if (!SCRIPT_KINDS.includes(step.kind)) { bad('kind', `${where} is one of: ${SCRIPT_KINDS.join(', ')}.`, step.id); continue }
    if (!eraIds.has(step.era)) bad('era', `${where} names an era the script does not have (${step.era}).`, step.id)
    if (!text(step.title) || text(step.title).length > SCRIPT_LIMITS.title) bad('title', `${where} has a title of 1 to ${SCRIPT_LIMITS.title} characters.`, step.id)
    const kinds = PATH_KIND_FOR[step.kind]
    if (kinds && !step.pathStepId) bad('path_step', `${where} (${step.kind}) names the path step it stands for (pathStepId).`, step.id)
    if (step.pathStepId !== undefined && step.pathStepId !== null) {
      const own = pathById.get(step.pathStepId)
      if (course && !own) bad('path_step', `${where} stands for ${step.pathStepId}, which is not a step of the course.`, step.id)
      else if (own && kinds && !kinds.includes(own.kind)) bad('path_kind', `${where} (${step.kind}) stands for a ${own.kind} step; it plays ${kinds.join(' or ')} steps.`, step.id)
      if (own) played.add(own.stepId)
    }
    if (step.slateRef !== undefined && course && !pathById.has(step.slateRef)) bad('slate_ref', `${where} shows the slate of ${step.slateRef}, which is not a step of the course.`, step.id)
    if (ANSWER_KINDS.includes(step.kind)) {
      if (!SLUG.test(String(step.interactionId || ''))) bad('interaction', `${where} has an interactionId: a short slug.`, step.id)
      else if (interactions.has(step.interactionId)) bad('interaction_twice', `Two steps answer as ${step.interactionId}.`, step.id)
      else interactions.add(step.interactionId)
    }
    if (step.teaches !== undefined && (!INTERACTIVE_KINDS.includes(step.kind) || !TEACHES.includes(step.teaches))) bad('teaches', `${where}: teaches names what an interactive step teaches, one of: ${TEACHES.join(', ')}.`, step.id)
    if (step.hint !== undefined && (!PRACTICE_HINT_KINDS.includes(step.kind) || typeof step.hint !== 'string' || !step.hint.trim() || step.hint.length > HINT_CHARS)) {
      bad('hint', step.kind === 'eraCheck'
        ? `${where}: a badge check (eraCheck) gives no hints; hints belong on the practice questions before it.`
        : `${where}: a hint is a short nudge of ${HINT_CHARS} characters or fewer, on a practice question (${PRACTICE_HINT_KINDS.join(', ')}).`, step.id)
    }
    // the quick run (course-quick.mjs): quick: true marks a step of it; the finale ends every run and is never marked
    if (step.quick !== undefined && (step.quick !== true || step.kind === 'finale')) bad('quick', `${where}: quick is true on a step of the quick run (the finale ends every run unmarked), or left out.`, step.id)
    kindProblems(step, where, bad)
    for (const credit of step.credits || []) {
      if (!plain(credit) || !text(credit.what) || !text(credit.who) || !text(credit.license) || !https(credit.url)) bad('credit', `${where}: each credit names what, who, license and an https url.`, step.id)
    }
  }
  // a spectrum's pair is an earlier spectrum of this script (its shift arrow starts at the learner's own earlier answer)
  const spectrums = []
  for (const step of steps) {
    if (!plain(step) || step.kind !== 'spectrum') continue
    if (step.pairsWith !== undefined && !spectrums.includes(step.pairsWith)) bad('pairs_with', `${step.id}: pairsWith names an earlier spectrum's interactionId (${step.pairsWith} is not one).`, step.id)
    spectrums.push(step.interactionId)
  }
  const cited = new Set(artifactUrls({ steps }))
  for (const step of steps) {
    if (!plain(step) || !(['predict', 'check'].includes(step.kind) || (ROUND2_KINDS.includes(step.kind) && holdsTruth(step)))) continue
    const where = SLUG.test(String(step.id || '')) ? step.id : 'a step'
    if (step.cites === undefined) {
      if (requireCites) bad('cites_required', `${where}: a public course's ${step.kind} cites the artifacts it rests on (cites).`, step.id)
      continue
    }
    if (!Array.isArray(step.cites) || !step.cites.length || step.cites.length > CITE_LIMIT || step.cites.some((url) => !https(url))) bad('cites', `${where}: cites lists 1 to ${CITE_LIMIT} https artifact addresses.`, step.id)
    else for (const url of step.cites) if (!cited.has(urlKey(url))) bad('cite_unknown', `${where} cites ${url}, which is not an artifact of this course.`, step.id)
  }
  // camera journeys: the script's camera, each step's journey, each exhibit's buildsOn (course-journey.mjs)
  journeyProblems(script, bad)
  for (const own of course?.path || []) {
    if (own.required === false || !['read', 'present', 'check'].includes(own.kind)) continue
    if (!played.has(own.stepId)) bad('path_unplayed', `The course's step ${own.stepId} (${own.kind}) is not played by any step of the script, so the course could never be finished in the player.`, own.stepId)
  }
  return { ok: problems.length === 0, problems }
}

/**
 * Whether a step holds a truth the server keeps (and so must cite its sources on a public course): a predict or check,
 * a timeline whose chips have their dates, an estimate, a ranking with its answer, a tree, a pipeline. A spectrum (and a
 * ranking of opinion) holds none.
 */
export function holdsTruth(step) {
  switch (step?.kind) {
    case 'predict': case 'check': case 'estimate': case 'tree': case 'pipeline': return true
    case 'timeline': return Array.isArray(step.chips) && step.chips.length > 0 && step.chips.every((chip) => chip?.at !== undefined)
    case 'rank': return step.answer !== undefined
    default: return false
  }
}

/**
 * A value on a line, as the engine's axis keeps it: a year as itself, a month ('YYYY-MM') as whole months from year 0
 * (2019-02 is 2019 * 12 + 1), a day ('YYYY-MM-DD') as whole days from 1970-01-01, any other unit as the number given.
 * NaN when it is not one.
 */
export function axisValue(unit, value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  const s = String(value ?? '')
  const month = /^(\d{4})-(\d{2})$/.exec(s)
  if (unit === 'month' && month && +month[2] >= 1 && +month[2] <= 12) return +month[1] * 12 + (+month[2] - 1)
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (unit === 'day' && day) {
    const at = Date.UTC(+day[1], +day[2] - 1, +day[3])
    // a date that does not exist (2021-02-30) rolls over: refused
    if (new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(at) === s) return Math.round(at / 86400000)
  }
  return NaN
}

function artifactProblems(artifact, where, bad, stepId) {
  if (!plain(artifact)) { bad('artifact', `${where}: an artifact is an object.`, stepId); return }
  if (!ARTIFACT_TYPES.includes(artifact.type)) bad('artifact_type', `${where}: an artifact is one of ${ARTIFACT_TYPES.join(', ')}.`, stepId)
  if (!text(artifact.title)) bad('artifact_title', `${where}: an artifact has a title.`, stepId)
  if (!text(artifact.authors) && !text(artifact.org)) bad('artifact_by', `${where}: "${text(artifact.title)}" names its authors or its org.`, stepId)
  if (!DATE.test(String(artifact.date || ''))) bad('artifact_date', `${where}: "${text(artifact.title)}" has a date (YYYY, YYYY-MM or YYYY-MM-DD).`, stepId)
  if (!https(artifact.url)) bad('artifact_url', `${where}: "${text(artifact.title)}" links to its https page.`, stepId)
  if (!text(artifact.check)) bad('artifact_check', `${where}: "${text(artifact.title)}" has a check phrase from its page.`, stepId)
}

/** A code card's problems (an exhibit's code): its file, address, numbered lines, lit lines and license. */
function codeProblems(code, where, bad, stepId) {
  if (!plain(code)) { bad('code', `${where}: a code card is an object.`, stepId); return }
  if (!text(code.file) || text(code.file).length > CODE_LIMITS.file) bad('code', `${where}: a code card names its file (up to ${CODE_LIMITS.file} characters).`, stepId)
  if (!https(code.url)) bad('code', `${where}: a code card links to the file as published (https).`, stepId)
  if (!Number.isInteger(code.from) || code.from < 1) bad('code', `${where}: a code card says the line number it starts at.`, stepId)
  const lines = code.lines
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > CODE_LIMITS.lines || lines.some((line) => typeof line !== 'string' || line.length > CODE_LIMITS.lineChars || /[\n\r]/.test(line))) {
    bad('code_lines', `${where}: a code card holds 1 to ${CODE_LIMITS.lines} lines of up to ${CODE_LIMITS.lineChars} characters each.`, stepId)
    return
  }
  const last = code.from + lines.length - 1
  if (code.highlight !== undefined && (!Array.isArray(code.highlight) || code.highlight.some((n) => !Number.isInteger(n) || n < code.from || n > last))) bad('code_lines', `${where}: a code card lights only its own lines (${code.from} to ${last}).`, stepId)
  if (code.caption !== undefined && (!text(code.caption) || text(code.caption).length > CODE_LIMITS.caption)) bad('code', `${where}: a code card's caption has 1 to ${CODE_LIMITS.caption} characters.`, stepId)
  if (!text(code.copyright) || text(code.copyright).length > CODE_LIMITS.copyright || !text(code.license) || text(code.license).length > CODE_LIMITS.license) bad('code_license', `${where}: a code card carries its copyright line and license.`, stepId)
}

function kindProblems(step, where, bad) {
  const id = step.id
  const need = (value, max, what) => {
    if (!text(value) || text(value).length > max) bad('words', `${where}: ${what} has 1 to ${max} characters.`, id)
  }
  const list = (value, min, max, what) => {
    if (!Array.isArray(value) || value.length < min || value.length > max || value.some((item) => !text(item) || text(item).length > SCRIPT_LIMITS.option)) {
      bad('options', `${where}: ${what} lists ${min} to ${max} items of up to ${SCRIPT_LIMITS.option} characters.`, id)
      return false
    }
    if (new Set(value.map((item) => text(item).toLowerCase())).size !== value.length) bad('options', `${where}: ${what} names each item once.`, id)
    return true
  }
  const answerIn = (choices, answer) => (typeof answer === 'number' ? Number.isInteger(answer) && answer >= 0 && answer < choices.length : choices.some((c) => text(c).toLowerCase() === text(answer).toLowerCase()))
  switch (step.kind) {
    case 'chapter':
      need(step.headline, SCRIPT_LIMITS.title, 'the headline')
      if (step.kicker !== undefined) need(step.kicker, 80, 'the kicker')
      if (step.body !== undefined) need(step.body, SCRIPT_LIMITS.text, 'the body')
      if (step.hero !== undefined && (!plain(step.hero) || !text(step.hero.alt) || (!text(step.hero.scene) && !text(step.hero.image)))) bad('hero', `${where}: a chapter's hero is a kit scene or an image of our own, with alt text.`, id)
      break
    case 'exhibit': {
      if (!plain(step.hero) || !text(step.hero.alt) || (!text(step.hero.scene) && !text(step.hero.image))) bad('hero', `${where}: an exhibit has a hero (a kit scene or an image of our own) with alt text.`, id)
      if (step.hero?.image && !https(step.hero.image) && !String(step.hero.image).startsWith('/')) bad('hero', `${where}: a hero image is our own (a path on the app, or https in our image store).`, id)
      if (!Array.isArray(step.artifacts) || step.artifacts.length < 1 || step.artifacts.length > SCRIPT_LIMITS.artifacts) bad('artifacts', `${where}: an exhibit cites 1 to ${SCRIPT_LIMITS.artifacts} artifacts.`, id)
      for (const artifact of step.artifacts || []) artifactProblems(artifact, where, bad, id)
      need(step.whatChanged, SCRIPT_LIMITS.text, 'what changed')
      need(step.whyItMattered, SCRIPT_LIMITS.text, 'why it mattered')
      if (step.labels !== undefined && (!plain(step.labels) || Object.entries(step.labels).some(([k, v]) => !['changed', 'why'].includes(k) || !text(v) || text(v).length > 40))) bad('labels', `${where}: labels name the two notes (changed, why), each 40 characters or fewer.`, id)
      if (step.quote !== undefined) {
        const q = step.quote
        if (!plain(q) || !text(q.text) || !text(q.by) || !https(q.source) || !text(q.check)) bad('quote', `${where}: a quote has its text, who said it, its https source and a check phrase.`, id)
        else {
          if (wordCount(q.text) > SCRIPT_LIMITS.quoteWords) bad('quote_long', `${where}: a quote is ${SCRIPT_LIMITS.quoteWords} words or fewer (this one is ${wordCount(q.text)}).`, id)
          if (/^["“'‘]|["”'’]$/.test(text(q.text))) bad('quote_marks', `${where}: write the quote without its quotation marks; the player adds them.`, id)
        }
      }
      if (step.code !== undefined) codeProblems(step.code, where, bad, id)
      if (step.beforeAfter !== undefined && (!plain(step.beforeAfter) || !text(step.beforeAfter.before) || !text(step.beforeAfter.after))) bad('before_after', `${where}: before → after names both.`, id)
      // the key facts its room draws (course-teach.mjs): what a later question asks, said here first
      if (step.keyFacts !== undefined && (!Array.isArray(step.keyFacts) || step.keyFacts.length > KEY_FACTS_MAX || step.keyFacts.some((f) => !text(f) || text(f).length > SCRIPT_LIMITS.text))) bad('key_facts', `${where}: key facts are 1 to ${KEY_FACTS_MAX} short sentences, each ${SCRIPT_LIMITS.text} characters or fewer.`, id)
      break
    }
    case 'artifact':
      artifactProblems(step.artifact, where, bad, id)
      if (step.reader !== undefined && step.reader !== 'side') bad('reader', `${where}: an artifact opens in the side reader (reader: 'side').`, id)
      break
    case 'video': {
      const media = step.media
      const parsed = plain(media) ? parseMediaUrl(media.url) : null
      if (!parsed || !SCRIPT_VIDEO_PROVIDERS.includes(parsed.provider)) bad('video', `${where}: a video is a YouTube or Vimeo address from its original publisher.`, id)
      if (!plain(media) || !text(media.title) || !text(media.publisher) || !text(media.credit)) bad('video_credit', `${where}: a video names its title, publisher and credit.`, id)
      break
    }
    case 'poll':
      need(step.prompt, SCRIPT_LIMITS.prompt, 'the prompt')
      list(step.options, 2, SCRIPT_LIMITS.options, 'the poll')
      break
    case 'confidence':
      need(step.prompt, SCRIPT_LIMITS.prompt, 'the prompt')
      if (step.scale !== undefined && (!Number.isInteger(step.scale) || step.scale < 3 || step.scale > 7)) bad('scale', `${where}: a confidence scale has 3 to 7 points.`, id)
      if (!Array.isArray(step.labels) || step.labels.length !== 2 || step.labels.some((l) => !text(l))) bad('labels', `${where}: a confidence scale names its low and high ends.`, id)
      break
    case 'predict':
      need(step.prompt, SCRIPT_LIMITS.prompt, 'the prompt')
      if (list(step.choices, 2, SCRIPT_LIMITS.choices, 'the choices') && !answerIn(step.choices, step.answer)) bad('answer', `${where}: the answer is one of its choices.`, id)
      need(step.reveal, SCRIPT_LIMITS.text, 'the reveal')
      break
    case 'check': {
      const q = step.question
      if (!plain(q) || !QUESTION_TYPES.includes(q.type)) { bad('question', `${where}: a check asks one question: single, truefalse or multi.`, id); break }
      need(q.prompt, SCRIPT_LIMITS.prompt, 'the question')
      if (q.type === 'truefalse') { if (typeof q.answer !== 'boolean') bad('answer', `${where}: a true or false question's answer is true or false.`, id) } else if (list(q.choices, 2, SCRIPT_LIMITS.choices, 'the choices')) {
        const answers = q.type === 'multi' ? q.answer : [q.answer]
        if (!Array.isArray(answers) || !answers.length || answers.some((a) => !answerIn(q.choices, a))) bad('answer', `${where}: the answer names its choices.`, id)
      }
      if (q.explain !== undefined) need(q.explain, SCRIPT_LIMITS.prompt, 'the explanation')
      break
    }
    case 'reflect':
      need(step.prompt, SCRIPT_LIMITS.prompt, 'the prompt')
      if (step.maxChars !== undefined && (!Number.isInteger(step.maxChars) || step.maxChars < 40 || step.maxChars > SCRIPT_LIMITS.reflectChars)) bad('max_chars', `${where}: maxChars is from 40 to ${SCRIPT_LIMITS.reflectChars}.`, id)
      if (step.toRetro !== undefined && typeof step.toRetro !== 'boolean') bad('to_retro', `${where}: toRetro is true or false.`, id)
      break
    case 'timeline': case 'estimate': case 'spectrum': case 'rank': case 'tree': case 'pipeline':
      round2Problems(step, where, (code, message) => bad(code, message, id))
      break
    case 'eraCheck':
      if (step.layout !== undefined && !['group', 'board'].includes(step.layout)) bad('layout', `${where}: an era check's layout is group (a board per question) or board.`, id)
      if (step.questions !== undefined) {
        if (!Array.isArray(step.questions) || step.questions.length < 1 || step.questions.length > ROUND2_LIMITS.groupQuestions) { bad('questions', `${where}: an era check holds 1 to ${ROUND2_LIMITS.groupQuestions} questions.`, id); break }
        step.questions.forEach((q, i) => groupQuestionProblems(q, `${where} question ${i + 1}`, (code, message) => bad(code, message, id)))
        if (step.layout === 'board' && step.questions.some((q) => Object.hasOwn(GROUP_TYPES, String(q?.type)))) bad('layout', `${where}: a ${ROUND2_KINDS.join(', ')} question needs a board of its own, so this check is a group.`, id)
      }
      break
    case 'finale':
      need(step.headline, SCRIPT_LIMITS.title, 'the headline')
      break
    default:
      break
  }
}

// ---- round 2: the interactions that teach better than a column ----------------------------------------------------

const slugs = (list) => {
  const ids = list.map((item) => item?.id)
  return ids.every((sid) => SLUG.test(String(sid || ''))) && new Set(ids).size === ids.length
}
const label = (value, max = ROUND2_LIMITS.label) => Boolean(text(value)) && text(value).length <= max
const fine = (value) => typeof value === 'number' && Number.isFinite(value)

/**
 * A check group's question: a round 2 one is checked as its kind's step (a question of a group is graded, so it must
 * hold its truth); a wave B one is refused; any other is a classic question, which its own builder checks when the
 * check is built (quiz.mjs buildQuizBoard), as a path check's questions always were.
 */
export function groupQuestionProblems(q, where, bad) {
  if (!plain(q)) return
  if (Object.hasOwn(PLANNED_QUESTION_TYPES, String(q.type))) {
    const kind = PLANNED_QUESTION_TYPES[q.type]
    bad('kind_off', `${where}: a ${q.type} question (${kind}: ${PLANNED_KINDS[kind]}) is planned and not switched on yet.`)
    return
  }
  const kind = GROUP_TYPES[q.type]
  if (!kind) return
  const step = { ...q, kind }
  round2Problems(step, where, bad)
  if (!holdsTruth(step)) bad('question_key', `${where}: a question of a check is graded, so it holds its answer (${kind === 'timeline' ? 'every chip its at' : 'its answer'}).`)
}

/** A round 2 step's own fields (the shapes in the file's head). */
export function round2Problems(step, where, bad) {
  const prompt = () => { if (!label(step.prompt, SCRIPT_LIMITS.prompt)) bad('words', `${where}: the prompt has 1 to ${SCRIPT_LIMITS.prompt} characters.`) }
  const tolerance = (t, kinds) => {
    if (t === undefined) return
    if (!plain(t) || !fine(t.full) || !fine(t.half) || t.full < 0 || t.half < t.full || (kinds && !['ratio', 'abs'].includes(t.kind))) {
      bad('tolerance', `${where}: a tolerance names its full and half marks (half at least full, neither below 0)${kinds ? ' and its kind: ratio or abs' : ''}.`)
    }
  }
  const line = (unit, range, scale = 'linear') => {
    if (!Array.isArray(range) || range.length !== 2) { bad('range', `${where}: the range is [start, end].`); return null }
    const [min, max] = range.map((v) => axisValue(unit, v))
    if (!fine(min) || !fine(max) || min >= max) { bad('range', `${where}: the range runs from its start to a later end${unit === 'month' ? ' (months as YYYY-MM)' : unit === 'day' ? ' (days as YYYY-MM-DD)' : ''}.`); return null }
    if (scale === 'log' && min <= 0) { bad('range', `${where}: a log line starts above 0.`); return null }
    return { min, max, on: (v) => fine(v) && v >= min && v <= max }
  }
  const anchors = (list, unit, axis) => {
    if (list === undefined) return
    if (!Array.isArray(list) || list.length > ROUND2_LIMITS.anchors || list.some((a) => !plain(a) || !label(a.label, ROUND2_LIMITS.rowLabel) || (axis && !axis.on(axisValue(unit, a.at))))) {
      bad('anchors', `${where}: up to ${ROUND2_LIMITS.anchors} anchors, each a label of up to ${ROUND2_LIMITS.rowLabel} characters at a value on the line.`)
    }
  }
  switch (step.kind) {
    case 'timeline': {
      prompt()
      const unit = step.unit ?? 'year'
      if (!['year', 'month', 'day'].includes(unit)) { bad('unit', `${where}: a timeline is in years, months or days.`); break }
      const axis = line(unit, step.range)
      const chips = step.chips
      if (!Array.isArray(chips) || chips.length < 1 || chips.length > ROUND2_LIMITS.chips || !slugs(chips) || chips.some((c) => !label(c.label))) {
        bad('chips', `${where}: a timeline places 1 to ${ROUND2_LIMITS.chips} chips, each with its own id and a label of up to ${ROUND2_LIMITS.label} characters.`)
        break
      }
      const dated = chips.filter((c) => c.at !== undefined)
      if (dated.length && dated.length !== chips.length) bad('chips', `${where}: every chip has its true date (at), or none does.`)
      if (axis) for (const c of dated) if (!axis.on(axisValue(unit, c.at))) bad('chip_at', `${where}: ${text(c.label)} is dated off the line.`)
      if (step.rows !== undefined && (!Array.isArray(step.rows) || step.rows.length < 1 || step.rows.length > ROUND2_LIMITS.rows || !slugs(step.rows) || step.rows.some((r) => !label(r.label, ROUND2_LIMITS.rowLabel)))) {
        bad('rows', `${where}: 1 to ${ROUND2_LIMITS.rows} rows, each with its own id and a label of up to ${ROUND2_LIMITS.rowLabel} characters.`)
      }
      anchors(step.anchors, unit, axis)
      tolerance(step.tolerance, false)
      break
    }
    case 'estimate': {
      prompt()
      const scale = step.scale ?? 'linear'
      if (!['linear', 'log'].includes(scale)) bad('scale', `${where}: an estimate's scale is linear or log.`)
      const unit = step.unit ?? 'number'
      if (!AXIS_UNITS.includes(unit)) bad('unit', `${where}: an estimate's unit is one of: ${AXIS_UNITS.join(', ')}.`)
      if (step.format !== undefined && !AXIS_FORMATS.includes(step.format)) bad('format', `${where}: an estimate's format is one of: ${AXIS_FORMATS.join(', ')}.`)
      if (step.mode !== undefined && !['point', 'range'].includes(step.mode)) bad('mode', `${where}: an estimate takes a point or a range.`)
      const axis = line(unit, step.range, scale)
      // the truth sits inside the line, never at either end (a guess pinned to an end would score for free)
      if (axis && (!fine(step.answer) || step.answer <= axis.min || step.answer >= axis.max)) bad('answer', `${where}: the answer is a number inside the range, not at either end.`)
      tolerance(step.tolerance, true)
      anchors(step.anchors, unit, axis)
      if (step.reveal !== undefined && !label(step.reveal, SCRIPT_LIMITS.text)) bad('words', `${where}: the reveal has 1 to ${SCRIPT_LIMITS.text} characters.`)
      break
    }
    case 'spectrum':
      prompt()
      if (!Array.isArray(step.labels) || step.labels.length !== 2 || step.labels.some((l) => !label(l, ROUND2_LIMITS.rowLabel))) bad('labels', `${where}: a spectrum names its two ends, up to ${ROUND2_LIMITS.rowLabel} characters each.`)
      if (step.pairsWith !== undefined && !SLUG.test(String(step.pairsWith))) bad('pairs_with', `${where}: pairsWith names an earlier spectrum's interactionId.`)
      break
    case 'rank': {
      prompt()
      const items = step.items
      if (!Array.isArray(items) || items.length < 2 || items.length > ROUND2_LIMITS.rankItems || items.some((item) => !label(item)) || new Set(items.map((item) => text(item).toLowerCase())).size !== items.length) {
        bad('items', `${where}: a ranking has 2 to ${ROUND2_LIMITS.rankItems} items, each named once, up to ${ROUND2_LIMITS.label} characters.`)
        break
      }
      const graded = step.answer !== undefined
      if (step.top !== undefined && (!Number.isInteger(step.top) || step.top < (graded ? 2 : 1) || step.top > items.length)) bad('top', `${where}: a top n counts ${graded ? 2 : 1} to ${items.length} places.`)
      if (step.direction !== undefined && !label(step.direction, ROUND2_LIMITS.rowLabel)) bad('direction', `${where}: a ranking's direction says what comes first in up to ${ROUND2_LIMITS.rowLabel} characters ("highest risk first").`)
      if (graded) {
        const order = Array.isArray(step.answer) ? step.answer.map((a) => indexIn(items, a)) : []
        if (order.length !== items.length || order.some((i) => i < 0) || new Set(order).size !== items.length) bad('answer', `${where}: the answer lists every item once, first to last.`)
      }
      break
    }
    case 'tree': {
      prompt()
      if (!label(step.root)) bad('root', `${where}: a tree names its root, up to ${ROUND2_LIMITS.label} characters.`)
      const parents = step.parents, cards = step.cards
      if (!Array.isArray(parents) || parents.length < 1 || parents.length > ROUND2_LIMITS.treeParents || !slugs(parents) || parents.some((p) => !label(p.label) || (p.place !== undefined && typeof p.place !== 'boolean'))) {
        bad('parents', `${where}: a tree has 1 to ${ROUND2_LIMITS.treeParents} parents, each with its own id and a label.`)
        break
      }
      if (!Array.isArray(cards) || cards.length < 2 || cards.length > ROUND2_LIMITS.treeCards || !slugs(cards) || cards.some((c) => !label(c.label))) {
        bad('cards', `${where}: a tree places 2 to ${ROUND2_LIMITS.treeCards} cards, each with its own id and a label.`)
        break
      }
      const names = [step.root, ...parents.map((p) => p.label), ...cards.map((c) => c.label)].map((n) => text(n).toLowerCase())
      if (new Set(names).size !== names.length) bad('tree_names', `${where}: each name on a tree is its own.`)
      const ids = [...parents, ...cards].map((n) => n.id)
      if (new Set(ids).size !== ids.length || ids.includes('root')) bad('tree_ids', `${where}: parents and cards each have their own id (root names the root).`)
      const given = new Set(parents.filter((p) => !p.place).map((p) => p.id))
      for (const p of parents) {
        const under = p.under ?? 'root'
        if (!p.place && under !== 'root') bad('tree_under', `${where}: ${text(p.label)} is given, so it sits under the root (say place: true to have it placed).`)
        if (p.place && under !== 'root' && !given.has(under)) bad('tree_under', `${where}: ${text(p.label)} sits under the root or a given parent.`)
      }
      const parentIds = new Set(['root', ...parents.map((p) => p.id)])
      for (const c of cards) if (!parentIds.has(c.under)) bad('tree_under', `${where}: ${text(c.label)} sits under the root or one of the parents (under names its id).`)
      break
    }
    case 'pipeline': {
      prompt()
      const slots = step.slots, pieces = step.pieces
      if (!Array.isArray(slots) || slots.length < 2 || slots.length > ROUND2_LIMITS.slots || !slugs(slots) || slots.some((sl) => (sl.label !== undefined && !label(sl.label)) || (sl.caption !== undefined && !label(sl.caption, ROUND2_LIMITS.caption)))) {
        bad('slots', `${where}: a pipeline has 2 to ${ROUND2_LIMITS.slots} slots, each with its own id (a label up to ${ROUND2_LIMITS.label} and a caption up to ${ROUND2_LIMITS.caption} characters).`)
        break
      }
      if (!Array.isArray(pieces) || pieces.length < slots.length || pieces.length > ROUND2_LIMITS.pieces || !slugs(pieces) || pieces.some((pc) => !label(pc.label))) {
        bad('pieces', `${where}: a pipeline has a piece for each slot, up to ${ROUND2_LIMITS.pieces} with its decoys, each with its own id and a label.`)
        break
      }
      if (new Set(pieces.map((pc) => text(pc.label).toLowerCase())).size !== pieces.length) bad('pieces', `${where}: each piece is named once.`)
      for (const sl of slots) if (pieces.filter((pc) => pc.slot === sl.id).length !== 1) bad('slot_piece', `${where}: slot ${sl.id} takes exactly one piece.`)
      for (const pc of pieces) if (pc.slot !== null && !slots.some((sl) => sl.id === pc.slot)) bad('slot_piece', `${where}: ${text(pc.label)} names a slot of this pipeline, or null for a decoy.`)
      if (step.loop !== undefined && typeof step.loop !== 'boolean') bad('loop', `${where}: loop is true or false.`)
      break
    }
    default:
      break
  }
}

// ---- only verified sources -----------------------------------------------------------------------------------------

/** An address as the checks compare it (the URL parser's own spelling), or '' when it is not an https address. */
export function urlKey(value) {
  try {
    const url = new URL(String(value).trim())
    return url.protocol === 'https:' ? url.href : ''
  } catch { return '' }
}

/** Every artifact address a script cites (exhibits' artifacts and artifact steps), in their compared spelling. */
export function artifactUrls(script) {
  return (script?.steps || []).flatMap((step) => (step?.kind === 'exhibit' ? step.artifacts || [] : step?.kind === 'artifact' && step.artifact ? [step.artifact] : []))
    .map((artifact) => urlKey(artifact?.url)).filter(Boolean)
}

const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s<>"'()]+/gi
// A path on the app itself (never //host or /\host, which a browser reads as another site).
const OWN_PATH = /^\/(?![/\\])/
const URL_FIELDS = new Set(['url', 'source', 'image', 'cites'])

/**
 * The script with every address that is not a verified artifact taken out (the public builder runs it on a draft
 * before anything reaches the author; nothing unverified reaches a course). verified: the addresses source-verify
 * confirmed (strings, or { url }). An exhibit's unverified artifacts go (the exhibit goes if none is left); an
 * artifact or video step on an unverified address goes; a quote from an unverified source goes; cites keep only
 * verified addresses (the field goes when none is left); a credit linking elsewhere goes; a hero image not our own
 * (a path on the app) goes, its scene stays; an address written into any text is cut out. Nothing is changed in place.
 * → { script, dropped: [{ stepId, what, url? }] }
 */
export function cleanScript(script, verified = []) {
  const ok = new Set([...verified].map((v) => urlKey(typeof v === 'string' ? v : v?.url)).filter(Boolean))
  const dropped = []
  const keeps = (url) => ok.has(urlKey(url))
  const scrub = (value, stepId) => {
    if (typeof value === 'string') {
      let cut = false
      const out = value.replace(URL_IN_TEXT, (found) => {
        const bare = found.replace(/[.,;:!?]+$/, '')
        if (keeps(bare)) return found
        cut = true
        dropped.push({ stepId, what: 'address in text', url: bare })
        return found.slice(bare.length)
      })
      return cut ? out.replace(/[ \t]{2,}/g, ' ').replace(/(?<!\s)\s+([.,;:!?])/g, '$1').trim() : value
    }
    if (Array.isArray(value)) return value.map((item) => scrub(item, stepId))
    if (plain(value)) {
      const out = {}
      for (const [key, item] of Object.entries(value)) {
        if (!URL_FIELDS.has(key)) { out[key] = scrub(item, stepId); continue }
        // an address field anywhere (a field the kinds above don't name, an extra key on a card): kept only when verified
        const fine = (url) => typeof url === 'string' && (keeps(url) || (key === 'image' && OWN_PATH.test(url)))
        if (typeof item === 'string') {
          if (fine(item)) out[key] = item
          else dropped.push({ stepId, what: 'address field', url: item })
        } else if (Array.isArray(item) && item.every((url) => typeof url === 'string')) {
          const kept = item.filter(fine)
          for (const url of item) if (!fine(url)) dropped.push({ stepId, what: 'address field', url })
          if (kept.length) out[key] = kept
        } else out[key] = scrub(item, stepId)
      }
      return out
    }
    return value
  }
  const steps = []
  for (const raw of script?.steps || []) {
    if (!plain(raw)) continue
    let step = structuredClone(raw)
    const id = step.id
    if (step.kind === 'exhibit') {
      const kept = (step.artifacts || []).filter((artifact) => {
        if (keeps(artifact?.url)) return true
        dropped.push({ stepId: id, what: 'artifact', url: artifact?.url })
        return false
      })
      if (!kept.length) { dropped.push({ stepId: id, what: 'step' }); continue }
      step.artifacts = kept
      if (step.quote && !keeps(step.quote.source)) { dropped.push({ stepId: id, what: 'quote', url: step.quote.source }); delete step.quote }
    }
    if (step.kind === 'artifact' && !keeps(step.artifact?.url)) { dropped.push({ stepId: id, what: 'step', url: step.artifact?.url }); continue }
    if (step.kind === 'video' && !keeps(step.media?.url)) { dropped.push({ stepId: id, what: 'step', url: step.media?.url }); continue }
    if (Array.isArray(step.cites)) {
      const kept = step.cites.filter((url) => keeps(url))
      for (const url of step.cites) if (!keeps(url)) dropped.push({ stepId: id, what: 'cite', url })
      if (kept.length) step.cites = kept
      else delete step.cites
    }
    if (Array.isArray(step.credits)) {
      step.credits = step.credits.filter((credit) => {
        if (keeps(credit?.url)) return true
        dropped.push({ stepId: id, what: 'credit', url: credit?.url })
        return false
      })
      if (!step.credits.length) delete step.credits
    }
    if (step.hero?.image && !OWN_PATH.test(String(step.hero.image))) {
      dropped.push({ stepId: id, what: 'hero image', url: step.hero.image })
      const { image: _gone, ...hero } = step.hero
      if (text(hero.scene)) step.hero = hero
      else delete step.hero
    }
    step = scrub(step, id)
    steps.push(step)
  }
  const { steps: _steps, ...rest } = plain(script) ? script : {}
  return { script: { ...scrub(rest, null), steps }, dropped }
}

// ---- the answers kept apart --------------------------------------------------------------------------------------

const indexIn = (choices, answer) => (typeof answer === 'number' ? answer : choices.findIndex((c) => text(c).toLowerCase() === text(answer).toLowerCase()))
/** A check question's choices as the learner sees them (True and False for a truefalse question). */
export const questionChoices = (question) => (question?.type === 'truefalse' ? ['True', 'False'] : [...(question?.choices || [])])

/**
 * A round 2 step without its truths, and the secret it holds (null when it holds none). Exported for the check groups
 * and the course pack. → { step, secret }
 */
export function splitRound2(step) {
  switch (step.kind) {
    case 'timeline': {
      if (!holdsTruth(step)) return { step, secret: null }
      const unit = step.unit ?? 'year'
      const { tolerance, ...rest } = step
      return {
        step: { ...rest, chips: step.chips.map(({ at: _at, ...chip }) => chip) },
        secret: { kind: 'timeline', at: Object.fromEntries(step.chips.map((chip) => [chip.id, axisValue(unit, chip.at)])), ...(tolerance && { tolerance: { ...tolerance } }) },
      }
    }
    case 'estimate': {
      const { answer, tolerance, reveal, ...rest } = step
      return { step: rest, secret: { kind: 'estimate', answer, ...(tolerance && { tolerance: { ...tolerance } }), ...(reveal !== undefined && { reveal: text(reveal) }) } }
    }
    case 'rank': {
      if (step.answer === undefined) return { step, secret: null }
      const { answer, ...rest } = step
      return { step: rest, secret: { kind: 'rank', answer: answer.map((a) => indexIn(step.items, a)) } }
    }
    case 'tree': {
      const under = {}
      const parents = step.parents.map((p) => {
        if (!p.place) return p
        const { under: u = 'root', ...rest } = p
        under[p.id] = u
        return rest
      })
      const cards = step.cards.map(({ under: u, ...card }) => { under[card.id] = u; return card })
      return { step: { ...step, parents, cards }, secret: { kind: 'tree', under } }
    }
    case 'pipeline': {
      const captions = Object.fromEntries(step.slots.filter((sl) => sl.caption !== undefined).map((sl) => [sl.id, text(sl.caption)]))
      return {
        step: { ...step, slots: step.slots.map(({ caption: _c, ...sl }) => sl), pieces: step.pieces.map(({ slot: _s, ...pc }) => pc) },
        secret: { kind: 'pipeline', slot: Object.fromEntries(step.pieces.map((pc) => [pc.id, pc.slot])), ...(Object.keys(captions).length && { captions }) },
      }
    }
    default:
      return { step, secret: null }
  }
}

/**
 * A ranking's card ids, item by item (the board's ids and the answers' order both use them): a readable slug of each
 * item's words (never its place), made unique in the items' order.
 */
export function rankItemIds(items) {
  const taken = new Set()
  return (items || []).map((item) => {
    const base = text(item).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item'
    let id = /^[a-z0-9]/.test(base) ? base : `item-${base}`
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
    taken.add(id)
    return id
  })
}

/** The key a check group's questions are kept under in a script's secrets (no interactionId of its own). */
export const groupSecretKey = (stepId) => `check:${stepId}`

/**
 * The script as the library publishes it (no answer, no reveal, no explanation, no check phrase) and what the server
 * keeps apart:
 * { script, secrets: { [interactionId]: { kind, answer (index, or sorted indexes for multi), reveal?, explain? } } }.
 * Round 2 steps keep their truths there too (splitRound2), and an era check's own questions go whole to
 * secrets['check:<stepId>'] (the published step keeps only how many it has). Nothing is changed in place.
 */
export function splitScript(script) {
  const secrets = {}
  // a check phrase is for scripts/learn-course-sources.mjs (which reads the entry), never for the page
  const uncheck = ({ check: _c, ...rest }) => rest
  const steps = (script?.steps || []).map((raw) => {
    const step = raw.kind === 'exhibit' ? { ...raw, artifacts: (raw.artifacts || []).map(uncheck), ...(raw.quote && { quote: uncheck(raw.quote) }) }
      : raw.kind === 'artifact' && raw.artifact ? { ...raw, artifact: uncheck(raw.artifact) } : raw
    if (step.kind === 'predict') {
      const { answer, reveal, ...rest } = step
      secrets[step.interactionId] = { kind: 'predict', answer: indexIn(step.choices, answer), reveal: text(reveal) }
      return rest
    }
    if (step.kind === 'check') {
      // what taught it (taughtAs, taughtBy: the teach-before-test gate's) stays with the course's maker too
      const { answer, explain, taughtAs: _taughtAs, taughtBy: _taughtBy, ...question } = step.question
      const choices = questionChoices(step.question)
      const key = step.question.type === 'truefalse' ? (answer ? 0 : 1)
        : step.question.type === 'multi' ? [...new Set(answer.map((a) => indexIn(choices, a)))].sort((a, b) => a - b)
          : indexIn(choices, answer)
      secrets[step.interactionId] = { kind: 'check', type: step.question.type, answer: key, ...(explain !== undefined && { explain: text(explain) }) }
      return { ...step, question }
    }
    if (ROUND2_KINDS.includes(step.kind)) {
      const split = splitRound2(step)
      if (split.secret) secrets[step.interactionId] = split.secret
      return split.step
    }
    if (step.kind === 'eraCheck' && Array.isArray(step.questions)) {
      const { questions, ...rest } = step
      secrets[groupSecretKey(step.id)] = { kind: 'eraCheck', questions: structuredClone(questions) }
      return { ...rest, questionCount: questions.length }
    }
    return step
  })
  return { script: { ...script, steps }, secrets }
}

/**
 * Grade one answer against its kept secret. → { correct, reveal?, explain? }. A predict or check answer is a choice's
 * index (a multi check: a list of indexes, any order).
 */
export function gradeAnswer(secret, answer) {
  if (!secret) return { correct: null }
  if (secret.kind === 'predict') return { correct: answer === secret.answer, reveal: secret.reveal || '' }
  const correct = Array.isArray(secret.answer)
    ? Array.isArray(answer) && JSON.stringify([...new Set(answer)].sort((a, b) => a - b)) === JSON.stringify(secret.answer)
    : answer === secret.answer
  return { correct, ...(secret.explain && { explain: secret.explain }) }
}

/**
 * Read a learner's answer to a step as the server keeps it, or throw. → the clean answer.
 *   poll: an option's index; confidence: 1 to scale; predict: a choice's index; check: an index (multi: indexes);
 *   reflect: their words (control characters out, cut to maxChars).
 */
export function readAnswer(step, answer) {
  const fail = (message) => Object.assign(new Error(message), { status: 400, code: 'invalid_request' })
  const index = (n) => {
    if (!Number.isInteger(answer) || answer < 0 || answer >= n) throw fail('Pick one of the choices.')
    return answer
  }
  switch (step?.kind) {
    case 'poll': return index(step.options.length)
    case 'predict': return index(step.choices.length)
    case 'confidence': {
      const scale = step.scale || 5
      if (!Number.isInteger(answer) || answer < 1 || answer > scale) throw fail(`Pick a point from 1 to ${scale}.`)
      return answer
    }
    case 'check': {
      const n = questionChoices(step.question).length
      if (step.question.type === 'multi') {
        if (!Array.isArray(answer) || !answer.length || answer.some((a) => !Number.isInteger(a) || a < 0 || a >= n)) throw fail('Pick at least one of the choices.')
        return [...new Set(answer)].sort((a, b) => a - b)
      }
      return index(n)
    }
    case 'reflect': {
      // eslint-disable-next-line no-control-regex
      const words = typeof answer === 'string' ? answer.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim() : ''
      if (!words) throw fail('Write a few words, or skip this one.')
      return words.slice(0, step.maxChars || 600)
    }
    default: throw fail('This step takes no answer.')
  }
}

// ---- a script from a course --------------------------------------------------------------------------------------

const SCENE_HINTS = [
  [/law|act|rule|regulat|policy|govern/i, 'civic-building'],
  [/protein|fold|science|nobel|medicin|lab/i, 'science-lab'],
  [/found|lab |company|starts/i, 'city-skyline'],
  [/agent|protocol|tool|code/i, 'data-cloud'],
  [/chat|everyone|people|team|retro/i, 'team-meeting'],
  [/go |game|wins|beats|contest|challenge|jeopardy/i, 'growth-summit'],
  [/paper|learn|language|read|text/i, 'learning'],
]
const CHAPTER_HEROES = [
  { scene: 'growth-summit', alt: 'A path climbing toward a summit' },
  { scene: 'learning', alt: 'Books stacked under a lamp' },
  { scene: 'data-cloud', alt: 'Servers linked to a cloud' },
]
const sceneFor = (words) => SCENE_HINTS.find(([pattern]) => pattern.test(words))?.[1] || 'road-ahead'
const ARTIFACT_HOSTS = [[/arxiv\.org/, 'paper'], [/nobelprize\.org/, 'record'], [/wikipedia\.org/, 'article'], [/\.gov|gov\.uk/, 'page']]
const artifactType = (url) => ARTIFACT_HOSTS.find(([pattern]) => pattern.test(url))?.[1] || 'page'
const orgOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'source' }
}
const yearOf = (when, fallback = '') => (DATE.test(String(when || '')) ? String(when) : (String(when || '').match(/\d{4}/)?.[0] || fallback))
const titleFromUrl = (url) => {
  try {
    const at = new URL(url)
    if (/arxiv\.org/.test(at.hostname)) return 'arXiv:' + at.pathname.split('/').pop()
    const last = decodeURIComponent(at.pathname.split('/').filter(Boolean).pop() || at.hostname)
    return last.replace(/_/g, ' ').replace(/\.html?$/, '').slice(0, 120)
  } catch { return 'Source' }
}

/**
 * A playable script from a course as the library seeds one (an entry of library-courses) or as a library version holds
 * one ({ course, steps } content). The player's default when a course brings no script of its own: each overview era
 * a chapter, each lesson an exhibit with its facts as cited artifacts, each check its era check, each exercise, and a
 * finale. A content unit replaces it with an authored script (entry.script).
 */
export function scriptFromCourse(input) {
  const steps = normalizedSteps(input)
  const course = input.course || {}
  const present = steps.find((step) => step.kind === 'present')
  const erasIn = present?.eras?.length ? present.eras : null
  const eras = [{ id: 'opening', title: course.title || 'The course', span: '', palette: ERA_PALETTES.opening }]
  if (erasIn) erasIn.forEach((era, i) => eras.push({ id: era.id, title: era.title || era.heading || era.id, span: era.span || '', palette: ERA_PALETTES[PALETTE_ORDER[i % PALETTE_ORDER.length]] }))
  else eras.push({ id: 'course', title: course.title || 'The course', span: '', palette: ERA_PALETTES.deep })
  const eraOf = (step) => (erasIn ? (eras.some((era) => era.id === step.era) ? step.era : eras[eras.length - 1].id) : 'course')
  const out = []
  const firstLesson = steps.find((step) => step.kind === 'read')
  out.push({
    id: 'open', kind: 'chapter', era: 'opening', title: course.title || 'Welcome', pathStepId: present?.stepId || firstLesson?.stepId,
    kicker: 'A Slatebox course', headline: course.title || 'Welcome', body: present?.intro || course.summary || '', ...(present && { slateRef: present.stepId }),
    hero: { scene: 'road-ahead', alt: 'A road running toward a bright horizon' },
  })
  const exhibit = (step) => ({
    id: 'x-' + step.stepId, kind: 'exhibit', era: eraOf(step), title: step.title, pathStepId: step.stepId, slateRef: step.stepId, when: yearOf(step.when),
    hero: { scene: sceneFor(`${step.title} ${step.short || ''}`), alt: `An illustration for ${step.title}` },
    artifacts: (step.facts || []).slice(0, SCRIPT_LIMITS.artifacts).map((fact) => ({
      type: artifactType(fact.source), title: titleFromUrl(fact.source), org: orgOf(fact.source), date: yearOf(step.when, '2026'),
      url: fact.source, check: fact.check || fact.text.slice(0, 60), summary: fact.text,
    })),
    whatChanged: step.short || (step.notes || [])[0] || (step.facts || [])[0]?.text || step.title,
    whyItMattered: String((step.after || [])[0] || (step.notes || []).slice(-1)[0] || (step.facts || []).slice(-1)[0]?.text || step.title).replace(/^Why it matters:\s*/i, ''),
  })
  const groups = erasIn ? erasIn.map((era) => era.id) : ['course']
  for (const eraId of groups) {
    const era = eras.find((e) => e.id === eraId)
    if (erasIn) out.push({ id: 'ch-' + eraId, kind: 'chapter', era: eraId, title: era.title, pathStepId: present.stepId, slateRef: present.stepId, kicker: era.span || era.title, headline: era.title, hero: CHAPTER_HEROES[groups.indexOf(eraId) % CHAPTER_HEROES.length] })
    for (const step of steps) {
      if (step.kind === 'present' || eraOf(step) !== eraId) continue
      if (step.kind === 'read' && step.facts?.length) out.push(exhibit(step))
      else if (step.kind === 'read') out.push({ id: 'x-' + step.stepId, kind: 'chapter', era: eraOf(step), title: step.title, pathStepId: step.stepId, slateRef: step.stepId, kicker: 'Lesson', headline: step.title, body: (step.notes || []).join(' ').slice(0, SCRIPT_LIMITS.text) || step.title })
      else if (step.kind === 'check') out.push({ id: 'ec-' + step.stepId, kind: 'eraCheck', era: eraOf(step), title: step.title, pathStepId: step.stepId })
      else if (step.kind === 'exercise') out.push({ id: 'ex-' + step.stepId, kind: 'exercise', era: eraOf(step), title: step.title, pathStepId: step.stepId })
    }
  }
  if (present) out.push({ id: 'close', kind: 'chapter', era: 'opening', title: 'Still being written', pathStepId: present.stepId, slateRef: present.stepId, kicker: 'Coda', headline: present.closing ? 'The story continues' : 'Well done', body: present.closing || '' })
  out.push({ id: 'finale', kind: 'finale', era: 'opening', title: 'Finished', headline: course.badge?.name ? `You walked the whole of ${course.title}` : 'You finished the course', body: course.badge?.criteria || '' })
  return { v: SCRIPT_VERSION, courseId: input.slug || input.courseId || '', eras, type: { ...DEFAULT_TYPE }, steps: out }
}

// The steps of an entry (library-courses) or of library content ({ course: { path }, steps: { [stepId]: own } }), as
// one list: { stepId, kind, title, parentStepId?, era?, when?, short?, notes?, facts?, after?, intro?, closing?, eras? }.
function normalizedSteps(input) {
  if (Array.isArray(input?.steps)) return input.steps
  const own = input?.steps || {}
  return (input?.course?.path || []).map((step) => ({ ...step, ...(own[step.stepId]?.when && { when: own[step.stepId].when }), facts: own[step.stepId]?.facts || [] }))
}

// ---- the course page's model ------------------------------------------------------------------------------------------

/** Where a learner picks up: their last step if the script still has it, else the first. */
export function resumeIndex(script, at) {
  const i = (script?.steps || []).findIndex((step) => step.id === at)
  return i >= 0 ? i : 0
}

/** "Step 7 of 48". */
export const stepPlaceText = (index, count) => `Step ${index + 1} of ${count}`

/** What the course page counts, from the script: "19 moments · 31 papers · 12 videos" (never typed by hand). */
export function scriptCounts(script) {
  const steps = script?.steps || []
  const artifacts = steps.flatMap((step) => (step.kind === 'exhibit' ? step.artifacts || [] : step.kind === 'artifact' ? [step.artifact] : []))
  const unique = (list) => new Set(list.map((a) => a.url)).size
  return {
    moments: steps.filter((step) => step.kind === 'exhibit').length,
    artifacts: unique(artifacts),
    papers: unique(artifacts.filter((a) => a.type === 'paper')),
    videos: steps.filter((step) => step.kind === 'video').length,
    questions: steps.filter((step) => INTERACTIVE_KINDS.includes(step.kind)).length,
  }
}

const median = (list) => {
  if (!list.length) return null
  const sorted = [...list].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

const middle = (list) => {
  if (!list.length) return null
  const sorted = [...list].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
const meanPercent = (rows) => {
  const scores = rows.map((r) => r.score).filter((n) => Number.isFinite(n))
  return scores.length ? Math.round((scores.reduce((sum, n) => sum + n, 0) / scores.length) * 100) : null
}
// what a round 2 answer (a QuizResponse) says, as numbers: a value (or a range's middle) per card, an order, parents
const valuesOf = (answer) => {
  if (answer?.t === 'values') return answer.at || {}
  if (answer?.t === 'ranges') return Object.fromEntries(Object.entries(answer.at || {}).map(([id, [lo, hi]]) => [id, (lo + hi) / 2]))
  return {}
}
/** Ten bins across a line, counting the values that fall in each (the top end falls in the last). */
const bins = (values, min, max, n = 10) => {
  const out = Array.from({ length: n }, () => 0)
  for (const v of values) if (Number.isFinite(v) && v >= min && v <= max) out[Math.min(n - 1, Math.floor(((v - min) / (max - min)) * n))]++
  return out
}

/**
 * A round 2 step's row: aggregates only, never who. aggregate is what the server's learn.tally gives for the
 * component ({ as: 'distribution', bins, n, median } or { as: 'rank', points, n }); without it, the same numbers are
 * worked out from the rows.
 */
function round2Row(step, mine, aggregate) {
  const row = {}
  if (step.kind === 'spectrum' || step.kind === 'estimate') {
    const card = step.kind === 'spectrum' ? 'me' : 'guess'
    const values = mine.map((r) => valuesOf(r.answer)[card]).filter((v) => Number.isFinite(v))
    const [min, max] = step.kind === 'spectrum' ? [0, 100] : (step.range || []).map((v) => axisValue(step.unit ?? 'number', v))
    if (aggregate?.as === 'distribution') Object.assign(row, { bins: [...(aggregate.bins || [])], median: aggregate.median ?? null })
    else Object.assign(row, { bins: Number.isFinite(min) && Number.isFinite(max) && (step.kind === 'spectrum' || step.scale !== 'log') ? bins(values, min, max) : null, median: middle(values) })
  }
  if (step.kind === 'estimate' || step.kind === 'timeline' || step.kind === 'tree' || step.kind === 'pipeline' || (step.kind === 'rank' && mine.some((r) => r.correct !== undefined && r.correct !== null))) {
    row.correct = mine.filter((r) => r.correct === true).length
    row.meanPercent = meanPercent(mine)
  }
  if (step.kind === 'rank') {
    const ids = rankItemIds(step.items)
    const points = Object.fromEntries(ids.map((id) => [id, 0]))
    if (aggregate?.as === 'rank') Object.assign(points, aggregate.points || {})
    else {
      // Borda: an item ranked first of n earns n - 1, the last 0; an item left out earns nothing
      for (const r of mine) {
        const order = Array.isArray(r.answer?.order) ? r.answer.order.filter((id) => ids.includes(id)) : []
        order.forEach((id, i) => { points[id] += ids.length - 1 - i })
      }
    }
    const byId = new Map(ids.map((id, i) => [id, step.items[i]]))
    row.points = points
    row.classOrder = [...ids].sort((a, b) => points[b] - points[a] || ids.indexOf(a) - ids.indexOf(b)).map((id) => byId.get(id))
  }
  return row
}

/**
 * The course owner's results, from every learner's enrollment and answers: per step how many reached it and the median
 * time on it, and per question the totals (poll and confidence counts, how many were right). A reflection is never
 * shown: only how many wrote one. responses: [{ learner, interactionId, stepId, kind, answer, correct, score?,
 * msOnStep }]. enrollments: [{ learner, times: { [stepId]: ms }, seen: [stepId] }]. Round 2 steps get their own
 * summaries: a spectrum's or an estimate's spread (ten bins and the median), how many timelines, estimates, trees and
 * pipelines were right with their mean score, and a ranking's class order (Borda). aggregates: { [interactionId]: the
 * server's learn.tally aggregate } when the server has one (it wins over what the rows say).
 */
export function resultsSummary(script, enrollments = [], responses = [], aggregates = {}) {
  return (script?.steps || []).map((step) => {
    const reached = enrollments.filter((e) => (e.seen || []).includes(step.id) || e.times?.[step.id] !== undefined).length
    const times = enrollments.map((e) => e.times?.[step.id]).filter((ms) => Number.isFinite(ms) && ms > 0)
    const row = { stepId: step.id, kind: step.kind, title: step.title, reached, medianMs: median(times) }
    if (!ANSWER_KINDS.includes(step.kind) && step.kind !== 'eraCheck') return row
    const mine = responses.filter((r) => (step.kind === 'eraCheck' ? r.stepId === step.id : r.interactionId === step.interactionId))
    row.answered = mine.length
    if (step.kind === 'poll') row.counts = step.options.map((_, i) => mine.filter((r) => r.answer === i).length)
    if (step.kind === 'confidence') {
      row.counts = Array.from({ length: step.scale || 5 }, (_, i) => mine.filter((r) => r.answer === i + 1).length)
      row.mean = mine.length ? Math.round((mine.reduce((sum, r) => sum + r.answer, 0) / mine.length) * 10) / 10 : null
    }
    if (step.kind === 'predict' || step.kind === 'check') {
      row.correct = mine.filter((r) => r.correct === true).length
      const choices = step.kind === 'predict' ? step.choices : questionChoices(step.question)
      row.counts = choices.map((_, i) => mine.filter((r) => (Array.isArray(r.answer) ? r.answer.includes(i) : r.answer === i)).length)
    }
    if (ROUND2_KINDS.includes(step.kind)) Object.assign(row, round2Row(step, mine, aggregates?.[step.interactionId]))
    if (step.kind === 'eraCheck') {
      row.passed = mine.filter((r) => r.correct === true).length
      row.meanPercent = mine.length ? Math.round(mine.reduce((sum, r) => sum + (r.percent || 0), 0) / mine.length) : null
    }
    return row
  })
}
