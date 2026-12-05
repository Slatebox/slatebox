// The public course builder page (/courses/new, public courses u07): what it shows and which controls it offers,
// worked out from the build as the server reports it (courses.build.*: server/learn/public-builder.mjs). Pure, so the
// page, its tests and any other client say the same thing. Every control here works when it is shown, and is not
// shown when it can't (no dead controls): Keep, Discard and Revise follow the section's state, Revise and Fix this
// need agent time left, Publish waits for every checklist item.
import { COURSE_TOPICS, MAX_COURSE_TAGS, TAG_MAX_CHARS } from './course-topics.mjs'

export const TOPIC_MAX = 200
export const AUTHOR_MAX = 60
export const REVISE_MAX = 600

export const BUILDER_WORDS = Object.freeze({
  title: 'Build a course',
  opening: 'What should your course teach? Say it in plain words, like "how vaccines were invented". I will ask a few quick questions, research it on the web, and draft it as a slate you can play.',
  interview: 'Before I start, a few quick questions. Skip any of them.',
  audience: 'Who is it for?',
  minutes: 'How long?',
  angle: 'Any angle? (optional)',
  anglePlaceholder: 'For example: the women behind it',
  build: 'Build it',
  skip: 'Just build it',
  ready: 'Here is your course. Keep, discard or revise each part. Play it on the left as a learner would.',
  previewEmpty: 'Your course appears here as a slate you can play, with every poll, prediction and check on it.',
  play: 'Play the course',
  previewNote: 'This is the preview: your answers are checked here and saved nowhere.',
  previewPending: (title) => `Showing the change to "${title}". Keep it or discard it on the right.`,
  claimPreview: 'Learners claim the badge here once the course is published.',
  checklist: 'Ready to publish?',
  checklistOk: 'Every item passes. You can publish.',
  checklistWait: 'Publish opens once every item passes.',
  publish: 'Publish',
  topicPlaceholder: 'What should the course teach?',
  revisePlaceholder: (title) => `How should "${title}" change?`,
  held: 'The agent is working on your course.',
  pickRevise: 'Choose Revise this step on a part to change it, or start a new course.',
  newCourse: 'Start a new course',
  failedTryAgain: 'Try again',
})

export const WORKING_WORDS = Object.freeze({
  scope: 'Checking the topic',
  research: 'Researching the topic and checking each source',
  draft: 'Drafting the course from the sources it confirmed',
  review: 'Reviewing the course',
})

/** The topic a link brings (/courses/new?topic=...): one line of plain words, at most 200 characters. */
export function topicFromQuery(search) {
  let raw = ''
  try { raw = new URLSearchParams(search || '').get('topic') || '' } catch { raw = '' }
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX)
}

/** A build reopened from My courses (/courses/new?draft=<id>, Edit or Keep building): its id, or null. */
export function draftFromQuery(search) {
  let raw = ''
  try { raw = new URLSearchParams(search || '').get('draft') || '' } catch { raw = '' }
  return /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null
}

/** What the agent is doing, in words. */
export const workingWords = (working) => `${WORKING_WORDS[working] || 'Working on your course'}…`

const KIND_WORDS = Object.freeze({
  chapter: ['chapter', 'chapters'], exhibit: ['moment', 'moments'], artifact: ['paper', 'papers'], video: ['video', 'videos'],
  poll: ['poll', 'polls'], confidence: ['confidence check', 'confidence checks'], predict: ['prediction', 'predictions'],
  check: ['question', 'questions'], reflect: ['reflection', 'reflections'], finale: ['finale', 'finales'],
})

/** A section's steps in a few words: "1 chapter, 2 moments, 1 poll and a check of 3 questions". */
export function sectionSummary(section) {
  const counts = new Map()
  for (const step of section?.steps || []) if (KIND_WORDS[step.kind]) counts.set(step.kind, (counts.get(step.kind) || 0) + 1)
  const parts = [...counts].map(([kind, n]) => `${n} ${KIND_WORDS[kind][n === 1 ? 0 : 1]}`)
  if (section?.questions) parts.push(`a check of ${section.questions} question${section.questions === 1 ? '' : 's'}`)
  if (!parts.length) return 'Nothing in it yet.'
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Whether the agent can still write in this build (a revise, a Fix this). */
export const canGenerate = (budget) => Boolean(budget) && budget.canGenerate !== false && budget.revisionsLeft !== 0

/**
 * The buttons a suggested section offers, in order: a pending revision is kept or discarded (and can be shown in the
 * preview); otherwise a suggested section is kept or discarded, a kept one discarded, a left-out one brought back;
 * Revise needs agent time left and never shows on a left-out section.
 */
export function sectionActions(section, budget) {
  if (!section) return []
  if (section.pending) return ['keepChange', 'discardChange', 'showChange']
  const out = []
  if (section.status === 'discarded') return ['bringBack']
  if (section.status !== 'kept') out.push('keep')
  out.push('discard')
  if (canGenerate(budget)) out.push('revise')
  return out
}

export const ACTION_LABELS = Object.freeze({
  keep: 'Keep', discard: 'Discard', revise: 'Revise this step', bringBack: 'Keep', keepChange: 'Keep the change',
  discardChange: 'Discard the change', showChange: 'Show it on the slate',
})

export const STATUS_WORDS = Object.freeze({ proposed: 'Suggested', kept: 'Kept', discarded: 'Left out' })

/** What is left of the build's agent time, in plain words (the server's words), with whether the agent can write. */
export function budgetLine(budget) {
  if (!budget) return null
  const words = typeof budget.words === 'string' && budget.words ? budget.words : null
  if (budget.busy) return { text: words || 'Course building is busy today. You can still keep, discard and publish.', tone: 'warn' }
  if (!canGenerate(budget)) return { text: words || "This build's agent time is used up. You can still keep, discard and publish.", tone: 'warn' }
  return words ? { text: words, tone: 'info' } : null
}

/**
 * The checklist as the page shows it: every item, pass or not, and Fix this only where it works now (keeping a part
 * needs no agent time; a revise does).
 */
export function checklistView(quality, budget) {
  if (!quality?.items) return null
  const items = quality.items.map((item) => ({
    id: item.id, label: item.label, pass: Boolean(item.pass), severity: item.severity || 'error', detail: item.detail || '', hint: item.pass ? '' : item.fixHint || '',
    fix: !item.pass && item.fix && (item.fix.action === 'keep' || canGenerate(budget)) ? { ...item.fix } : null,
  }))
  const blocking = items.filter((i) => !i.pass && i.severity === 'error')
  return { ok: Boolean(quality.ok) && blocking.length === 0, items, failing: items.filter((i) => !i.pass).length }
}

/**
 * What the message box does now: start a course (no build, or one declined or failed before a draft), give an angle
 * (the interview), wait (the agent is working), revise the part picked with Revise this step, or nothing yet.
 */
export function composerMode(draft, target = null) {
  if (!draft || draft.stage === 'declined' || (draft.stage === 'failed' && !draft.sections?.length)) {
    return { mode: 'topic', placeholder: BUILDER_WORDS.topicPlaceholder, submitLabel: 'Send', maxLength: TOPIC_MAX }
  }
  if (draft.stage === 'interview') return { mode: 'angle', placeholder: BUILDER_WORDS.anglePlaceholder, submitLabel: BUILDER_WORDS.build, maxLength: 120 }
  if (draft.stage === 'working') return { mode: 'held', reason: BUILDER_WORDS.held }
  const section = target ? (draft.sections || []).find((s) => s.sectionId === target) : null
  if (section) return { mode: 'revise', sectionId: section.sectionId, placeholder: BUILDER_WORDS.revisePlaceholder(section.title), submitLabel: 'Revise', maxLength: REVISE_MAX }
  return { mode: 'idle', helper: BUILDER_WORDS.pickRevise }
}

/** The interview's picks as courses.build.answer takes them (unpicked chips are left to the agent's defaults). */
export function answerInput(draftId, { audience = null, minutes = null, angle = '' } = {}) {
  const words = String(angle || '').replace(/\s+/g, ' ').trim()
  return { draftId, ...(audience && { audience }), ...(minutes && { minutes }), ...(words && { angle: words }) }
}

/**
 * "Just build it" as courses.build.answer reads it: skip, with the audience and the length the person already picked
 * (a chip clicked before the button), so skipping never drops a choice they made; no angle.
 */
export function skipInput(draftId, { audience = null, minutes = null } = {}) {
  return { draftId, skip: true, ...(audience && { audience }), ...(minutes && { minutes }) }
}

/** The publish dialog's choices, checked before anything is sent. → { ok, input, errors: { field: message } } */
export function publishInput({ draftId, authorName = '', topic = '', tags = '', unlisted = false, guest = false }) {
  const errors = {}
  const name = String(authorName || '').replace(/\s+/g, ' ').trim()
  if (!name && guest) errors.authorName = 'Add the name people see as the author. No email needed.'
  if (name.length > AUTHOR_MAX) errors.authorName = `Your name is ${AUTHOR_MAX} characters or fewer.`
  if (!COURSE_TOPICS.some((t) => t.slug === topic)) errors.topic = 'Pick the topic it belongs to.'
  const list = (Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map((t) => String(t).replace(/\s+/g, ' ').trim().slice(0, TAG_MAX_CHARS)).filter(Boolean)
  const unique = [...new Set(list.map((t) => t.toLowerCase()))].slice(0, MAX_COURSE_TAGS)
  if (list.length > MAX_COURSE_TAGS) errors.tags = `Up to ${MAX_COURSE_TAGS} tags.`
  const input = { draftId, topic, ...(name && { authorName: name }), ...(unique.length && { tags: unique }), visibility: unlisted ? 'unlisted' : 'public' }
  return { ok: Object.keys(errors).length === 0, input, errors }
}

/** A refusal in the words the page shows: the server's own words for a busy day or a used-up limit, else plain words. */
export function refusalWords(error) {
  const code = String(error?.error || error?.code || '')
  const reason = typeof error?.reason === 'string' && error.reason ? error.reason : typeof error?.message === 'string' ? error.message : ''
  if (code === 'course_busy') return { text: reason || 'Course building is busy today. Try again tomorrow.', busy: true }
  if (code.startsWith('course_') || code === 'quality_failed' || code === 'sources_unconfirmed' || code === 'course_blocked' || code === 'invalid_request' || code === 'author_name' || code === 'badge_policy') return { text: reason || 'That did not go through. Try again.' }
  if (code === 'agent_unavailable') return { text: reason || 'The agent is not available just now. Try again in a moment.' }
  if (code === 'busy') return { text: reason || 'The agent is already working on this course. Wait a moment, then look again.' }
  if (code === 'not_found') return { text: reason || 'That course build is not here any more. Start a new one.' }
  return { text: reason && reason.length < 300 ? reason : 'That did not go through. Try again.' }
}

/** The parts revealed so far as the draft arrives: one more each beat, so suggestions come in one by one. */
export const revealed = (sections, shown) => (sections || []).slice(0, Math.max(0, shown))

export { COURSE_TOPICS }
