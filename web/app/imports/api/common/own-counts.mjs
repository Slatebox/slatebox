// What a server counts for its own administrators beside the growth funnel (growth.mjs), on every server: videos made of
// presentations, copies opened of presentations somebody shared, Keep and Discard in Ask Slatebox, requests the agent refused or
// could not answer, and pages that broke. Totals by day: never who, which slate, a name, a word of it or an address.
// - Slatebox Cloud: the funnel's switch and rules (settings.growth.enabled; nothing with Do Not Track or Global Privacy Control,
//   from a crawler or a student account). A copy is counted under the source that first brought the person, and the account's own
//   funnel row says whether it ever kept, discarded, was refused or saw a page break, never how often or when.
// - A self-hosted server: the same rules and the same switch, the totals alone. They stay in its own database and go nowhere.
// Shown in Admin › Overview (server/growth/own-readout.mjs). Pure: scripts/own-counts.test.mjs.
import { CREDIT_REFUSALS } from './credit-refusals.mjs'
import { growthOn } from './growth-on.mjs'

export const VIDEO_STEPS = Object.freeze(['video-started', 'video-finished', 'video-failed'])
export const COPY_STEP = 'deck-copy'
/** What became of a change or a drawing the agent showed in Ask Slatebox. */
export const CHAT_STEPS = Object.freeze(['agent-kept', 'agent-discarded'])
export const REFUSED_STEP = 'agent-refused'
export const BROKE_STEP = 'page-broke'
export const OWN_STEPS = Object.freeze([...VIDEO_STEPS, COPY_STEP, ...CHAT_STEPS, REFUSED_STEP, BROKE_STEP])
/** The ones an account's row remembers as "ever" (Slatebox Cloud only). */
export const EVER_STEPS = Object.freeze([...CHAT_STEPS, REFUSED_STEP, BROKE_STEP])
export const VIDEO_SHAPES = Object.freeze(['wide', 'tall', 'square'])
/** [name, under this many seconds, words] */
export const VIDEO_LENGTHS = Object.freeze([['lt15s', 15, 'under 15 seconds'], ['lt30s', 30, '15 to 30 seconds'], ['lt60s', 60, '30 to 60 seconds'], ['lt2m', 120, '1 to 2 minutes'], ['2mplus', Infinity, '2 minutes or more']])
/** [name, under this many bytes, words] */
export const VIDEO_SIZES = Object.freeze([['lt10mb', 10e6, 'under 10 MB'], ['lt25mb', 25e6, '10 to 25 MB'], ['lt50mb', 50e6, '25 to 50 MB'], ['lt100mb', 100e6, '50 to 100 MB'], ['100mbplus', Infinity, '100 MB or more']])
/** Why no video came of it. stopped: the person stopped it. */
export const VIDEO_REASONS = Object.freeze({
  stopped: 'Stopped by the person', memory: 'Out of memory', encoder: 'The browser\'s video encoder', pictures: 'Pictures missing', sound: 'The sound',
  solid: 'A 3D shape could not be drawn', size: 'File too large', other: 'Something else',
})
/** Where the copy was opened from: the library, or the shared slate's own page. */
export const COPY_DOORS = Object.freeze(['library', 'link'])

/** Why Ask Slatebox made nothing, in the words the overview uses. */
export const REFUSED_REASONS = Object.freeze({
  limit: 'A limit or a balance used up', signin: 'Asked to sign in or save first', busy: 'Too many at once', off: 'Agent turned off here',
  noanswer: 'No usable answer came', changed: 'The slate had changed', unclear: 'Not understood', full: 'No room for another board',
  denied: 'Not allowed on this slate', file: 'A file could not be read', page: 'A fault on the page', other: 'Something else',
})
const REFUSED_CODES = Object.freeze({
  signin: ['sign-in', 'guest'], busy: ['busy', 'too-many-requests', 'too-many', 'crowded'], off: ['ai-unavailable', 'drafting-off', 'turned-off'],
  noanswer: ['reply-unavailable', 'draft-unavailable', 'plan_unusable', 'plan_incomplete', 'edit_unusable', 'edit_unfit'],
  changed: ['stale', 'gone', 'changed-since'], unclear: ['not-understood', 'invalid-turn', 'invalid-selection', 'invalid-brief', 'invalid-history'],
  full: ['opens-new'], denied: ['unavailable', 'denied'], file: ['file-gone', 'too-large'],
})
/** A page that broke: the whole page, a part beside the slate, or a fault nobody need have seen (page-errors.mjs how). */
export const BROKE_KINDS = Object.freeze({ page: 'The whole page', part: 'A part beside the slate', script: 'A fault behind the page', promise: 'A request behind the page' })

const classOf = (classes, value) => (Number.isFinite(value) && value >= 0 ? classes.find(([, under]) => value < under)[0] : null)
export const lengthClass = (seconds) => classOf(VIDEO_LENGTHS, seconds)
export const sizeClass = (bytes) => classOf(VIDEO_SIZES, bytes)

const SAID = { stopped: 'stopped', pictures: 'pictures', aac: 'sound', no_solid: 'solid', too_large: 'size' }
/** An error as one of VIDEO_REASONS. What it says never leaves the page. */
export function videoReason(error) {
  const name = String(error?.name || ''), said = String(error?.message || '')
  if (Object.hasOwn(SAID, said)) return SAID[said]
  if (name === 'QuotaExceededError' || /out of memory|allocation failed|array buffer allocation|invalid (typed )?array(buffer)? length/i.test(said)) return 'memory'
  if (['EncodingError', 'NotSupportedError', 'OperationError'].includes(name)) return 'encoder'
  return 'other'
}

/** A refused request as one of REFUSED_REASONS. Neither its words nor a code of its own leaves the page. */
export function refusedReason(error) {
  const code = error?.error ?? error?.code
  if (CREDIT_REFUSALS.includes(code) || error?.details?.pay) return code === 'guest' ? 'signin' : 'limit'
  const known = Object.keys(REFUSED_CODES).find((reason) => REFUSED_CODES[reason].includes(code))
  if (known) return known
  return ['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'ChunkLoadError'].includes(error?.name) ? 'page' : 'other'
}

const has = (classes, name) => classes.some(([one]) => one === name)
/** A step's kind as kept ('wide-lt30s', 'wide-lt30s-lt25mb', a reason, a door), or null: not counted. */
export function ownKind(step, kind) {
  if (CHAT_STEPS.includes(step)) return 'preview'
  if (typeof kind !== 'string') return null
  if (step === REFUSED_STEP) return Object.hasOwn(REFUSED_REASONS, kind) ? kind : null
  if (step === BROKE_STEP) return Object.hasOwn(BROKE_KINDS, kind) ? kind : null
  if (step === 'video-failed') return Object.hasOwn(VIDEO_REASONS, kind) ? kind : null
  if (step === COPY_STEP) return COPY_DOORS.includes(kind) ? kind : null
  if (!VIDEO_STEPS.includes(step)) return null
  const [shape, length, size, ...rest] = kind.split('-')
  if (rest.length || !VIDEO_SHAPES.includes(shape) || !has(VIDEO_LENGTHS, length)) return null
  return (step === 'video-finished' ? has(VIDEO_SIZES, size) : size === undefined) ? kind : null
}

/** Whether this server counts them: Cloud by the funnel's own switch; a self-hosted server unless settings.growth.enabled is false. A browser reads the server's answer (public.growth.own). */
export function ownCounted(settings) {
  if (growthOn(settings)) return true
  if (settings?.public?.env !== 'selfhost' || settings.growth?.enabled === false) return false
  return settings.public.growth?.own !== false
}
