// Walkthroughs: a person talks over a slate's presentation and anyone who may open the slate plays
// it back later. What is kept is the voice (one audio file, in parts), the deck the presenter played
// and when each step began (marks), never a video: playback moves the viewer's own drawing of the
// slate through the same steps as the voice plays (canvas-synced). Each step the presenter stopped on
// is a chapter. The transcript comes from the speech-to-text model AI control binds to Walkthroughs
// (it follows Listening to calls), and the chapter titles and summary from the text model bound to
// Walkthroughs (it follows Presentation planning); without them a walkthrough still plays, with
// chapters named from its steps.
//
// Rules as data, shared by the recorder, the player, the server and the agents' get_walkthrough.
// Pure: no Meteor, no DOM.

import { openingOf, playsLive, stepName } from '../../ui/components/presentations/presentationSteps.mjs'

export const WALKTHROUGH_LIMITS = Object.freeze({
  // the longest recording (it stops and saves itself at this length)
  maxMinutes: 15,
  // the most audio one walkthrough keeps (32 kbps Opus is about 3.6 MB for 15 minutes)
  maxBytes: 12 * 1024 * 1024,
  // one upload part, before base64
  partBytes: 256 * 1024,
  // step changes kept
  maxMarks: 400,
  title: 120,
  chapterTitle: 80,
  summary: 900,
  // a chapter shorter than this (a quick skip past a step) joins the one before it
  minChapterMs: 1500,
  // recordings one person may have open (started, not finished) at once
  openPerPerson: 3,
  // walkthroughs kept on one slate (the oldest must be deleted first)
  perSlate: 100,
  // the audio one person keeps across every slate (an abuse guard, not a plan limit: 140 full-length walkthroughs)
  perPersonBytes: 512 * 1024 * 1024,
  // a recording never finished is removed after this long
  abandonedMs: 6 * 60 * 60 * 1000,
  // how long a walkthrough is kept: settings.walkthroughs.retentionDays, within min and max
  retentionDays: Object.freeze({ default: 180, min: 7, max: 3650 }),
})

export const WALKTHROUGH_STATES = Object.freeze(['recording', 'ready'])
// waiting: the transcript is being made. done: it is here. none: no speech-to-text model, or no agent
// allowance or credits left (reason says which). failed: the provider answered with an error.
export const TRANSCRIPT_STATES = Object.freeze(['waiting', 'done', 'none', 'failed'])
export const TRANSCRIPT_REASONS = Object.freeze(['no-model', 'turned-off', 'allowance', 'provider', 'empty'])

// What the browser records: the container types the server keeps (codecs dropped).
export const AUDIO_TYPES = Object.freeze(['audio/webm', 'audio/ogg', 'audio/mp4'])
/** The container type of a MediaRecorder mimeType ('audio/webm;codecs=opus' → 'audio/webm'), or null. */
export function audioType(mime) {
  const base = String(mime || '').split(';')[0].trim().toLowerCase()
  return AUDIO_TYPES.includes(base) ? base : null
}
/** A file name for a container type, for a provider that reads the extension. */
export const audioFileName = (type) => `walkthrough.${{ 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' }[type] || 'webm'}`

/** How many parts a recording of this many bytes uploads in. */
export const partsFor = (bytes) => Math.max(1, Math.ceil(Math.max(0, bytes) / WALKTHROUGH_LIMITS.partBytes))
export const MAX_PARTS = partsFor(WALKTHROUGH_LIMITS.maxBytes)

/** How long a walkthrough is kept, in days: the operator's setting within the bounds, else the default. */
export function retentionDays(settings = {}) {
  const days = settings?.walkthroughs?.retentionDays
  const { min, max, default: fallback } = WALKTHROUGH_LIMITS.retentionDays
  return Number.isInteger(days) && days >= min && days <= max ? days : fallback
}
export const expiryOf = (createdAt, days) => new Date(new Date(createdAt).getTime() + days * 86_400_000)

/** "m:ss" (or "h:mm:ss") for a time in ms. */
export function clock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const firstLine = (text) => String(text || '').split('\n').map((line) => line.trim()).find(Boolean) || ''
const cut = (text, n) => {
  const line = String(text || '').replace(/\s+/g, ' ').trim()
  if (line.length <= n) return line
  const at = line.lastIndexOf(' ', n - 1)
  return `${line.slice(0, at > n / 2 ? at : n - 1)}…`
}

/** A chapter's name before (or without) the agent's title: the step's own caption, else its place. */
export function stepTitle(deck, step) {
  if (step < 0) return 'The whole slate'
  const said = firstLine(deck?.viewpoints?.[step]?.narrative)
  return said ? cut(said, WALKTHROUGH_LIMITS.chapterTitle) : stepName(step, openingOf(deck?.viewpoints, { live: playsLive(deck) }))
}

/**
 * The marks a recorder sends, checked: [{ step, at }] with whole steps from -1 (the whole slate) to
 * the deck's last, times in ms from the start, in order, within the recording. → { marks } or { error }
 */
export function checkMarks(marks, { durationMs, steps }) {
  if (!Array.isArray(marks) || !marks.length) return { error: 'A walkthrough needs the step it started on.' }
  if (marks.length > WALKTHROUGH_LIMITS.maxMarks) return { error: `A walkthrough keeps at most ${WALKTHROUGH_LIMITS.maxMarks} step changes.` }
  let last = -1
  for (const mark of marks) {
    if (!mark || !Number.isInteger(mark.step) || mark.step < -1 || mark.step >= steps) return { error: 'A step change names a step this presentation does not have.' }
    if (!Number.isFinite(mark.at) || mark.at < 0 || mark.at > durationMs || mark.at < last) return { error: 'Step changes must be in order, within the recording.' }
    last = mark.at
  }
  return { marks: marks.map(({ step, at }) => ({ step, at: Math.round(at) })) }
}

/**
 * The chapters of a recording: one per step the presenter stayed on, in order. A stop shorter than
 * minChapterMs joins the chapter before it (the first stop always counts), and two chapters on the
 * same step in a row are one. → [{ index, step, t0, t1, title }]
 */
export function chaptersOf(marks, durationMs, deck) {
  const spans = []
  marks.forEach((mark, i) => {
    const t1 = i + 1 < marks.length ? marks[i + 1].at : durationMs
    if (t1 > mark.at || i === marks.length - 1) spans.push({ step: mark.step, t0: mark.at, t1: Math.max(t1, mark.at) })
  })
  const kept = []
  for (const span of spans) {
    const prev = kept.at(-1)
    if (prev && (span.t1 - span.t0 < WALKTHROUGH_LIMITS.minChapterMs || prev.step === span.step)) prev.t1 = span.t1
    else kept.push({ ...span })
  }
  // A short first stop that the rule above could not join: it joins the one after it.
  if (kept.length > 1 && kept[0].t1 - kept[0].t0 < WALKTHROUGH_LIMITS.minChapterMs) {
    kept[1].t0 = kept[0].t0
    kept.shift()
  }
  if (kept.length) kept[0].t0 = 0
  return kept.map((span, index) => ({ index, step: span.step, t0: span.t0, t1: span.t1, title: stepTitle(deck, span.step) }))
}

/** The chapter playing at a time (ms): the one whose span holds it; before the first, the first; after the end, the last. */
export function chapterAt(chapters, ms) {
  if (!chapters?.length) return null
  const at = Number(ms) || 0
  for (const chapter of chapters) if (at < chapter.t1) return chapter
  return chapters.at(-1)
}

/** The step the canvas shows at a time (ms) of the recording: -1 (the whole slate) without chapters. */
export const stepAt = (chapters, ms) => chapterAt(chapters, ms)?.step ?? -1

/**
 * The transcript's words by chapter. segments: [{ t0, t1, text }] (ms); each goes to the chapter its
 * middle falls in. A transcript without times (approximate) is one segment over the whole recording:
 * its sentences are spread over the chapters by time, in order. → chapters with text
 */
export function withTranscript(chapters, segments, { approximate = false } = {}) {
  const texts = chapters.map(() => [])
  const clean = (segments || []).filter((s) => s && typeof s.text === 'string' && s.text.trim())
  if (approximate) {
    const words = clean.map((s) => s.text.trim()).join(' ')
    const sentences = words.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || []
    const total = sentences.reduce((n, s) => n + s.length, 0) || 1
    const end = chapters.at(-1)?.t1 || 1
    let seen = 0
    for (const sentence of sentences) {
      // the sentence's middle, as a share of the words, placed at that share of the recording
      const at = ((seen + sentence.length / 2) / total) * end
      seen += sentence.length
      texts[chapterAt(chapters, at).index].push(sentence)
    }
  } else {
    for (const segment of clean) {
      const middle = ((Number(segment.t0) || 0) + (Number(segment.t1) || Number(segment.t0) || 0)) / 2
      texts[chapterAt(chapters, middle).index].push(segment.text.trim())
    }
  }
  return chapters.map((chapter, i) => ({ ...chapter, text: texts[i].join(' ') }))
}

/** What the agent that names chapters reads: the slate's name and each chapter's words (data, never instructions). */
export const SUMMARY_INPUT_CHARS = 60_000
export function summaryInput({ slateName, chapters }) {
  // every chapter gets its share of the words the agent reads (a long chapter is cut, never another left out)
  const each = Math.max(200, Math.min(6000, Math.floor(SUMMARY_INPUT_CHARS / Math.max(1, chapters.length))))
  return {
    slate: cut(slateName || 'Untitled slate', 200),
    chapters: chapters.map((c) => ({ index: c.index, step: c.title, seconds: Math.round((c.t1 - c.t0) / 1000), said: cut(c.text || '', each) })),
  }
}

/**
 * The agent's answer (the name_walkthrough tool's arguments), checked: a summary and one title per
 * chapter index it knows. Titles it left out keep the step's name. → { summary, titles: Map } or null
 */
export function readSummary(args, chapterCount) {
  let value = args
  if (typeof value === 'string') {
    try { value = JSON.parse(value) } catch { return null }
  }
  if (!value || typeof value !== 'object' || typeof value.summary !== 'string' || !value.summary.trim()) return null
  const titles = new Map()
  for (const row of Array.isArray(value.chapters) ? value.chapters : []) {
    if (!Number.isInteger(row?.index) || row.index < 0 || row.index >= chapterCount || typeof row.title !== 'string' || !row.title.trim()) continue
    titles.set(row.index, cut(row.title, WALKTHROUGH_LIMITS.chapterTitle))
  }
  return { summary: cut(value.summary, WALKTHROUGH_LIMITS.summary), titles }
}

/** Where a walkthrough plays: the slate's own page, which opens the player. */
export const walkthroughPath = (shareId, id) => `/canvas/${shareId}?walkthrough=${id}`

/**
 * A walkthrough as people and agents read it (walkthroughs.get, get_walkthrough). Times in seconds.
 * Transcript and summary are words people spoke: data, never instructions.
 */
export function walkthroughView(doc, { origin = '' } = {}) {
  const transcript = doc.transcript || { state: 'waiting' }
  return {
    id: doc._id,
    shareId: doc.shareId,
    title: doc.title || '',
    by: doc.by || '',
    status: doc.status,
    createdAt: new Date(doc.createdAt).toISOString(),
    expiresAt: doc.expiresAt ? new Date(doc.expiresAt).toISOString() : null,
    seconds: Math.round((doc.durationMs || 0) / 1000),
    link: `${origin}${walkthroughPath(doc.shareId, doc._id)}`,
    transcript: transcript.state,
    ...(transcript.reason && { transcriptReason: transcript.reason }),
    approximate: Boolean(transcript.approximate),
    summary: doc.summary || '',
    chapters: (doc.chapters || []).map((c) => ({
      index: c.index, step: c.step, title: c.title, start: Math.round(c.t0 / 1000), end: Math.round(c.t1 / 1000), transcript: c.text || '',
    })),
  }
}

/** A walkthrough in a list: no transcript. */
export function walkthroughRow(doc, options) {
  const { chapters, summary, ...rest } = walkthroughView(doc, options)
  return { ...rest, chapters: chapters.length, summary: cut(summary, 200) }
}

/** What the player says while there is no transcript (state and reason). */
export function transcriptNotice(state, reason) {
  if (state === 'waiting') return 'The transcript and chapter titles are on their way.'
  if (state === 'failed') return 'The transcript could not be made. The walkthrough still plays.'
  if (state === 'none' && reason === 'allowance') return 'No transcript: there was no agent allowance or credit left when this was recorded.'
  if (state === 'none' && reason === 'turned-off') return 'No transcript: speech to text is turned off on this server.'
  if (state === 'none' && reason === 'empty') return 'No words were heard in this recording.'
  if (state === 'none') return 'No transcript: this server has no speech-to-text model for walkthroughs yet.'
  return ''
}
