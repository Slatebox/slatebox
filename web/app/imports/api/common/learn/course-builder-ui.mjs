// The public course builder page (/courses/new, public courses u07): what it shows and which controls it offers,
// worked out from the build as the server reports it (courses.build.*: server/learn/public-builder.mjs). Pure, so the
// page, its tests and any other client say the same thing. Every control here works when it is shown, and is not
// shown when it can't (no dead controls): Keep, Discard and Revise follow the section's state, Revise and Fix this
// need agent time left, Publish waits for every checklist item.
import { COURSE_TOPICS, MAX_COURSE_TAGS, TAG_MAX_CHARS } from './course-topics.mjs'

export const TOPIC_MAX = 200
// what the message box takes when the person pastes their own text to make a course from
export const PASTE_MAX = 20000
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
  // where Publish would be while an item keeps it from publishing (r7 TEST walk 2026-12-14: Publish was simply not
  // there, so the author never heard why or that the draft was kept): what stops it, that the draft is saved, what next
  publishWait: (label, fixable) => `Not ready to publish yet. Still to do: ${String(label || '').replace(/[.\s]+$/, '')}. Your draft is saved. ${fixable ? 'Press Fix this under that item, or revise the section it names, then publish.' : 'Fix the item marked with a cross, then publish.'}`,
  // the quality bar governs only the public catalog (owner 2026-12-05): under it, the course still publishes link only
  checklistShare: 'You can publish it now and share it with your team by link; they can earn its badge. It is under the bar for the public catalog, so asking for the catalog sends it to review.',
  improve: (n) => (n === 1 ? 'Make this change' : 'Make these changes'),
  improving: 'Making the changes and reviewing the course again',
  notNow: 'Not now',
  publish: 'Publish',
  topicPlaceholder: 'What should the course teach? Or paste a link to your post',
  talkPlaceholder: 'Who is it for? How long? Or say "go now"',
  topicTooLong: 'Say the topic in 200 characters or fewer, or paste at least a few paragraphs of your own text to make a course from it.',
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

// ---- courses from your own resources (owner 2026-12-05: in conversation; "go now" builds at once) ---------------------

export const RESOURCE_WORDS = Object.freeze({
  opening: 'What should your course teach? Say it in plain words, like "how vaccines were invented". Or share your own posts, notes or slates (links, pasted text or a file) and I will turn them into a course.',
  attest: 'I wrote this or have the right to use it',
  attestHelp: 'Slatebox builds the course from what you shared and credits it on the course and the badge.',
  buildNow: 'Build now',
  talkFirst: 'Talk it through first',
  reading: (n) => `Reading ${n === 1 ? 'it' : `${n} resources`}…`,
  attach: 'Attach a file',
  addSlate: 'Add one of my slates',
  credit: 'Credit',
  unlisted: 'Unlisted (link only)',
  goNowHint: 'Say "go now" any time and I will build it straight away.',
  maxed: (n) => `A course takes up to ${n} resources.`,
  getPro: 'Get Slatebox Pro',
  yourPro: 'Your Pro',
  saveAccount: 'Save your account for one free try',
  freeTry: 'This is your free try of courses from your own posts.',
})

/**
 * "Go now": the person wants the course built straight away, skipping the questions. A plain phrase list, with
 * negations ("don't go yet", "not now") left alone, shared by the page and the server (which also asks the talk call
 * for paraphrases). Pure.
 */
export const GO_PHRASES = /\b(go now|go ahead|go for it|just build( it)?|build it( now)?|build now|make it now|do it( now)?|just do it|just make it|skip the questions|no questions|start building|ship it|let'?s go|go go)\b/i
const NOT_GO = /\b(don'?t|do not|not yet|wait|hold on|hold off|not now|no,? (don'?t|wait)|before you)\b/i
export function isGoNow(text) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!words || words.length > 600) return false
  if (NOT_GO.test(words)) return false
  return GO_PHRASES.test(words) || /^(go|yes,? go|go!+)$/i.test(words)
}

/** The https links in a message a person typed (at most `max`, trailing punctuation off). Pure. */
export function urlsIn(text, max = 5) {
  const out = []
  for (const m of String(text ?? '').matchAll(/https:\/\/[^\s<>"'()]+/gi)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '')
    if (!out.includes(url)) out.push(url)
    if (out.length >= max) break
  }
  return out
}

/** What a message shares: the links in it, a long paste (600 characters or more beside the links) as text, and the words left. */
export function sharedIn(text) {
  const raw = String(text ?? '')
  const urls = urlsIn(raw)
  const rest = urls.reduce((t, url) => t.split(url).join(' '), raw).replace(/\s+/g, ' ').trim()
  const paste = (urls.length ? rest : raw.trim()).length >= 600 ? raw.trim() : ''
  // (a course reads five things: the text is one of them)
  return { urls: paste ? urls.slice(0, 4) : urls, paste, words: paste ? '' : rest }
}

/** Whether a message asks for a course from resources at all ("turn my post into a course", a link, a paste). */
export const wantsResourceCourse = (text) => {
  const { urls, paste } = sharedIn(text)
  return urls.length > 0 || Boolean(paste)
}

/** A resource as its chip says it: "LLM evals in practice · Jane Doe · 3,100 words", or why it could not be read. */
export function resourceChip(resource) {
  if (!resource) return ''
  if (resource.readable === false) return resource.reason ? `${resource.label || 'That one'}: ${resource.message || 'could not be read.'}` : resource.message || ''
  const by = resource.author ? ` · ${resource.author}` : resource.site ? ` · ${resource.site}` : ''
  const n = Number(resource.words) || 0
  return `${resource.title || 'Your resource'}${by} · ${n.toLocaleString('en-US')} words`
}

/** A refusal that offers the upgrade (Cloud only: self-host never names a plan). → { text, getPro, yourPro?, saveAccount } | null */
export function upgradeCard(error) {
  const code = String(error?.error || error?.code || '')
  if (code !== 'course_resource_upgrade') return null
  const details = error?.details || {}
  const text = typeof error?.reason === 'string' && error.reason ? error.reason : String(error?.message || '')
  if (details.upgrade === false) return { text, getPro: false, saveAccount: false }
  if (details.paused === true) return { text, getPro: false, yourPro: true, saveAccount: false }
  return { text, getPro: true, saveAccount: details.tier === 'guest' }
}

/** The topic a link brings (/courses/new?topic=...): one line of plain words, at most 200 characters. */
export function topicFromQuery(search) {
  let raw = ''
  try { raw = new URLSearchParams(search || '').get('topic') || '' } catch { raw = '' }
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX)
}

/** The resources a link brings: /courses/new?from=<https url> (one) or ?resources=<id,id> (stored ones). */
export function resourcesFromQuery(search) {
  let params
  try { params = new URLSearchParams(search || '') } catch { return { from: '', ids: [] } }
  const from = urlsIn(params.get('from') || '', 1)[0] || ''
  const also = urlsIn(params.get('also') || '', 4)
  const ids = String(params.get('resources') || '').split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z0-9_-]{1,64}$/.test(s)).slice(0, 5)
  const slate = /^[A-Za-z0-9_-]{1,64}$/.test(params.get('slate') || '') ? params.get('slate') : ''
  return { from, ids, go: params.get('go') === '1', ...(also.length && { also }), ...(slate && { slate }) }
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
    id: item.id, label: item.label, pass: Boolean(item.pass), severity: item.severity || 'error', detail: item.said ?? item.detail ?? '', hint: item.pass ? '' : item.fixHint || '',
    fix: !item.pass && item.fix && (item.fix.action === 'keep' || canGenerate(budget)) ? { ...item.fix } : null,
  }))
  const blocking = items.filter((i) => !i.pass && i.severity === 'error')
  const meetsBar = Boolean(quality.ok) && blocking.length === 0
  // usable: it can be published (link only at least) though it is under the catalog's bar; an older server without it
  // says nothing, and publish opens only at the bar as before
  const usable = meetsBar || quality.usable === true
  // not publishable: the first item that keeps it so, said where Publish would be (the teach-first rule before others)
  const stops = blocking.find((i) => i.id === 'teach-before-test') || blocking[0] || null
  const wait = usable ? null : stops ? BUILDER_WORDS.publishWait(stops.label, Boolean(stops.fix)) : BUILDER_WORDS.checklistWait
  return { ok: usable, meetsBar, usable, items, failing: items.filter((i) => !i.pass).length, wait }
}

/**
 * What Slatebox says about a built course in the conversation (courses.build.* coaching): its plain words, the
 * improvements it offers (each specific), and whether the Make these changes button shows (the agent can still write).
 * → { summary, suggestions: [{ id, text }], ask, canImprove, label } | null
 */
export function coachingView(coaching, budget) {
  if (!coaching?.summary) return null
  const suggestions = Array.isArray(coaching.suggestions) ? coaching.suggestions.map((s) => ({ id: s.id, text: s.text, ...(s.blocking && { blocking: true }), ...(manualFixView(s.manual) && { manual: manualFixView(s.manual) }) })) : []
  const canImprove = suggestions.length > 0 && canGenerate(budget)
  return { summary: coaching.summary, suggestions, ask: suggestions.length ? coaching.ask || '' : '', canImprove, label: BUILDER_WORDS.improve(suggestions.length), meetsBar: Boolean(coaching.meetsBar) }
}

/**
 * The author's own way through what keeps a course from being shared, once the agent tried and failed or can't try
 * (coaching's manual; fix/builder-coach-blocker): its plain words and the control that opens the exact step. Never
 * an id on screen: stepId and the sources' ids are only what the call sends. → { action, sectionId, stepId, text,
 * label, sources: [{ id, title }] } | null
 */
export const MANUAL_ACTIONS = Object.freeze(['question', 'cite', 'discard'])
export const MANUAL_FORM_WORDS = Object.freeze({
  question: 'Your question', right: 'The right answer', other: 'Another answer', otherOptional: 'Another answer (optional)',
  source: 'The source it comes from', save: 'Save and check again', cancel: 'Cancel',
  needQuestion: 'Write the question.', needAnswers: 'Give the right answer and at least one other, all different.', needSource: 'Pick the source it comes from.',
})
export function manualFixView(manual) {
  if (!manual || !MANUAL_ACTIONS.includes(manual.action) || !manual.sectionId || !manual.text) return null
  const sources = Array.isArray(manual.sources) ? manual.sources.filter((s) => s && s.id).map((s) => ({ id: String(s.id), title: String(s.title || 'A source') })) : []
  // a question or a cite rests on a source the course shows: with none to pick, the form could never save
  if (manual.action !== 'discard' && !sources.length) return null
  return { action: manual.action, sectionId: manual.sectionId, ...(manual.stepId && { stepId: manual.stepId }), text: manual.text, label: manual.label || 'Fix this myself', sources }
}

/**
 * The call the author's own fix sends (courses.build.component), from what they typed: a question for the section's
 * knowledge check (the right answer placed among the others, not always first), or the source a step rests on.
 * → { input } | { error } (plain words) | null for leave it out (that is courses.build.discard)
 */
export function manualFixInput(manual, form = {}) {
  if (!manual || manual.action === 'discard') return null
  const sourceId = String(form.sourceId || '')
  if (!manual.sources?.some((s) => s.id === sourceId)) return { error: MANUAL_FORM_WORDS.needSource }
  const base = { sectionId: manual.sectionId, action: manual.action, ...(manual.stepId && { stepId: manual.stepId }) }
  if (manual.action === 'cite') return { input: { ...base, citeIds: [sourceId] } }
  const prompt = String(form.prompt || '').trim()
  if (!prompt) return { error: MANUAL_FORM_WORDS.needQuestion }
  const right = String(form.right || '').trim()
  const others = (Array.isArray(form.others) ? form.others : []).map((o) => String(o || '').trim()).filter(Boolean)
  const all = [right, ...others]
  if (!right || !others.length || new Set(all.map((a) => a.toLowerCase())).size !== all.length) return { error: MANUAL_FORM_WORDS.needAnswers }
  const at = prompt.length % all.length
  const choices = [...others.slice(0, at), right, ...others.slice(at)]
  return { input: { ...base, component: { kind: 'check', question: { type: 'single', prompt, choices, answer: right, citeIds: [sourceId] } } } }
}

/** What the published turn says: the server's words about the catalog (listing), else the visibility as before. */
export function publishedWords(published) {
  if (published?.listing?.words) return published.listing.words
  return published?.visibility === 'unlisted' ? 'Published. Only people with the link can find it.' : 'Published. Anyone can find it in the course catalog and play it.'
}

/**
 * What the message box does now: start a course (no build, or one declined or failed before a draft), give an angle
 * (the interview), wait (the agent is working), revise the part picked with Revise this step, or nothing yet.
 */
export function composerMode(draft, target = null) {
  if (!draft || draft.stage === 'declined' || (draft.stage === 'failed' && !draft.sections?.length && draft.from !== 'resources')) {
    // a topic, or the person's own material: links to their posts, or text pasted in (a course from resources)
    return { mode: 'topic', placeholder: BUILDER_WORDS.topicPlaceholder, submitLabel: 'Send', maxLength: PASTE_MAX }
  }
  // a course from resources talks it through: free text goes to the talk, "go now" builds
  if (draft.stage === 'interview' && draft.from === 'resources') return { mode: 'talk', placeholder: BUILDER_WORDS.talkPlaceholder, submitLabel: 'Send', maxLength: 600 }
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

/**
 * What the publish dialog says about where the course goes, before it is published (a TEST walk, 2026-12-06: the dialog
 * said "Your course is public" for a course from someone's post, then the answer said it was in review).
 *   belowBar     the builder's checklist: under the bar for the public catalog
 *   creditCheck  the builder's view of a course from resources (server creditsOutlook): null, 'always' (a post names no
 *                author), 'posts' (a post's author: listed at once only for an account verified as that author) or
 *                'names' (credit names: listed at once only under the name given)
 *   guest        a guest account is verified as no one, so a post's author always goes to review
 * → { state: 'public' | 'below' | 'review' | 'maybe', text }
 */
export const PUBLISH_LISTING_WORDS = Object.freeze({
  public: 'Your course is public: anyone can find it, play it and earn its badge.',
  below: 'Anyone with the link can play it and earn its badge, so you can share it with your team now. It is under the bar for the public catalog: unless you keep it to the link, it goes to review for the catalog.',
  review: 'It will be in review for the public catalog: a reviewer confirms who it credits before the catalog lists it. Anyone with the link can already open it, play it and earn its badge.',
  posts: 'It goes to review for the public catalog unless your account is verified as the author it credits (your sign-in name, or an email address at the post\'s site) and you publish under that name. Anyone with the link can already open it, play it and earn its badge.',
  names: 'It goes to review for the public catalog unless you publish under the name you credited. Anyone with the link can already open it, play it and earn its badge.',
})
export function publishListing({ belowBar = false, creditCheck = null, guest = false } = {}) {
  if (belowBar) return { state: 'below', text: PUBLISH_LISTING_WORDS.below }
  if (creditCheck === 'always' || (creditCheck === 'posts' && guest)) return { state: 'review', text: PUBLISH_LISTING_WORDS.review }
  if (creditCheck === 'posts') return { state: 'maybe', text: PUBLISH_LISTING_WORDS.posts }
  if (creditCheck === 'names') return { state: 'maybe', text: PUBLISH_LISTING_WORDS.names }
  return { state: 'public', text: PUBLISH_LISTING_WORDS.public }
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
