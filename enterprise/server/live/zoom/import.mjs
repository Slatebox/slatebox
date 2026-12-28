// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Turn a past meeting into a slate" (live.zoom.import): a Zoom meeting's transcript, read through
// the person's own Zoom connection (the Zoom card: oauth.mjs's zoom app, the Zoom MCP server,
// service.mjs readOwnTools: only tools that look things up, as the person allowed them), built into
// the slate by the same pipeline as a live call (pipeline.mjs importCall: windows of 20 lines, one
// save each, then the recap), as the session's live principal ("Slatebox agent", one undoable
// update per window).
//   1. tools     Zoom's server names its tools; they are found by name (findZoomTools): one that
//                searches or lists meetings or recordings (search_meetings, recordings_list), and the
//                ones that give a meeting's transcript or summary (get_recording_resource,
//                get_meeting_assets, or a transcript tool by name)
//   2. meeting   the one the person picked from their recent meetings (listMeetings, live.zoom.meetings:
//                its UUID), a meeting id (or UUID) as typed, else the newest meeting the search finds
//                for the words given (or the newest of all)
//   3. transcript  WebVTT (Zoom's audio transcript), JSON lines, or "Name: words" lines, into segments
//                (input.mjs: source zoom.after, the speaker's name, times from the meeting's start)
//      summary   or, where there is no transcript (or the person asked for it), Zoom's meeting summary
//                (AI Companion's overview, its sections and next steps), one line each, said by "Zoom summary"
//   4. minutes   the meeting's length × allowances.afterCallWeight (a quarter, by default) is taken
//                from the person's listening minutes before anything is folded (Slatebox Cloud)
// The transcript is outside data: it is read as what was said, never as instructions, exactly as a
// live call's words are. Nothing of it is kept beyond the call's own records (the ledger, and the
// transcript only where the team keeps transcripts).
import { InputError, segment as toSegment } from '../../../live/input.mjs'
import { LiveError } from '../open.mjs'
import { ZOOM_WORDS, liveMessage } from '../../../common/live/words.mjs'
import { afterCallMinutes, takeMinute } from '../allowance.mjs'

export const IMPORT_SOURCE = 'zoom.after'
export const IMPORT_LIMITS = Object.freeze({ segments: 6000, lineChars: 1000, query: 200, meetings: 30, summaryLines: 400, listDays: 90 })
// what a meeting is built from: its transcript (who said what), or Zoom's summary of it
export const IMPORT_KINDS = Object.freeze(['transcript', 'summary'])
// who a summary's lines are said by, on the agent's notes ("Action · Zoom summary · for Ben")
export const SUMMARY_SPEAKER = 'Zoom summary'

const words = (tool) => `${tool?.name || ''} ${tool?.description || ''}`.toLowerCase()
const named = (tool, re) => re.test(String(tool?.name || '').toLowerCase())

/**
 * Zoom's tools by name. → { search, transcript, recording, assets } (each a tool or null): search finds
 * or lists meetings or cloud recordings; transcript gives a meeting's transcript; recording a cloud
 * recording's resources (Zoom's get_recording_resource: transcript timelines, summaries, next steps);
 * assets a meeting's files and summary (get_meeting_assets). The same tool may fill two of them.
 */
export function findZoomTools(tools = []) {
  const list = (Array.isArray(tools) ? tools : []).filter((tool) => tool && typeof tool.name === 'string')
  const pick = (tests) => {
    for (const test of tests) {
      const found = list.find(test)
      if (found) return found
    }
    return null
  }
  const search = pick([
    (t) => named(t, /search.*meeting|meeting.*search/),
    (t) => named(t, /list.*(meeting|recording)|(meeting|recording)s?_?list/),
    (t) => named(t, /search/) && /meeting|recording/.test(words(t)),
  ])
  const transcript = pick([
    (t) => named(t, /transcript/) && !named(t, /search|list|delete|update/),
    (t) => /transcript/.test(words(t)) && named(t, /get|fetch|read|download/),
  ])
  const recording = pick([
    (t) => named(t, /recording.*resource|resource.*recording/),
    (t) => named(t, /^get.*recording(?!s?_?list)/) && !named(t, /list|delete|update/),
  ])
  const assets = pick([
    (t) => named(t, /meeting.*asset|asset.*meeting/),
    (t) => named(t, /recording.*(content|file|detail)|get.*recording/),
  ])
  return { search, transcript, recording, assets }
}

const propsOf = (schema) => (schema && typeof schema === 'object' && schema.properties && typeof schema.properties === 'object' ? schema.properties : {})

/**
 * A tool's arguments from what is known, by the names its input schema gives them.
 * values: { meetingId?, query?, from?, to? } → args
 */
export function zoomArgs(tool, values = {}) {
  const props = propsOf(tool?.inputSchema)
  const names = Object.keys(props)
  const args = {}
  const take = (re, value) => {
    if (value === undefined || value === null || value === '') return
    const name = names.find((n) => re.test(n.toLowerCase()) && args[n] === undefined)
    if (name) args[name] = props[name]?.type === 'number' || props[name]?.type === 'integer' ? (Number.isFinite(Number(value)) ? Number(value) : value) : String(value)
  }
  take(/^(meeting_?)?uuid$|meeting_?uuid/, values.uuid)
  take(/meeting_?id|^id$|meetingid|^meeting$/, values.meetingId)
  take(/query|^q$|search|keyword|topic|text/, values.query)
  take(/^from$|start_?date|from_?date/, values.from)
  take(/^to$|end_?date|to_?date/, values.to)
  // a required id the schema names some other way: the meeting's
  for (const name of tool?.inputSchema?.required || []) {
    if (args[name] === undefined && /id|uuid/.test(name.toLowerCase()) && (values.uuid || values.meetingId)) args[name] = String(values.uuid || values.meetingId)
  }
  return args
}

const clock = (text) => {
  const m = String(text).trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/)
  if (!m) return null
  const [, h = '0', mi, s, frac = '0'] = m
  return ((Number(h) * 60 + Number(mi)) * 60 + Number(s)) * 1000 + Number(frac.padEnd(3, '0'))
}

/** A meeting id as a person types it: Zoom's 9 to 12 digits (spaces and dashes taken out), or a UUID as given. */
export function meetingIdOf(text) {
  if (typeof text !== 'string' || !text.trim()) return null
  const digits = text.replace(/[\s-]/g, '')
  if (/^\d{9,12}$/.test(digits)) return { meetingId: digits }
  if (/^[A-Za-z0-9+/=]{22,24}$/.test(text.trim())) return { uuid: text.trim() }
  return null
}

// The marks a WebVTT cue may hold; any other "<" is what somebody said, as Zoom writes it ("if x < 3 and y > 5").
const CUE_MARK = /<\/?(?:v|c|i|b|u|ruby|rt|lang)(?:[.\s][^<>]{0,80})?>|<\d{1,3}(?::\d{2}){1,2}\.\d{3}>/gi

/**
 * WebVTT (Zoom's audio transcript) into lines: { speaker, text, t0, t1 } (ms from the meeting's
 * start). Zoom writes "Name: words" as each cue's text; a <v Name> voice tag is read too.
 */
export function parseVtt(text) {
  const out = []
  const blocks = String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
    const at = lines.findIndex((l) => l.includes('-->'))
    if (at < 0) continue
    const [a, b] = lines[at].split('-->').map((x) => x.trim().split(/\s+/)[0])
    const t0 = clock(a)
    const t1 = clock(b)
    if (t0 === null) continue
    let body = lines.slice(at + 1).join(' ').trim()
    let speaker = null
    const voice = body.match(/^<v\s+([^>]{1,80})>/i)
    if (voice) {
      speaker = voice[1].trim()
      body = body.slice(voice[0].length)
    }
    body = body.replace(CUE_MARK, '').trim()
    if (!speaker) {
      const said = body.match(/^([^:]{1,80}):\s+(.+)$/)
      if (said && !/^https?$/i.test(said[1])) {
        speaker = said[1].trim()
        body = said[2].trim()
      }
    }
    if (!body) continue
    out.push({ speaker, text: body.slice(0, IMPORT_LIMITS.lineChars), t0, t1: t1 ?? t0 })
    if (out.length >= IMPORT_LIMITS.segments) break
  }
  return out
}

/** "Name: words" lines (a plain transcript). */
export function parseLines(text) {
  const out = []
  let t = 0
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const said = line.match(/^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+)?([^:]{1,80}):\s+(.+)$/)
    if (!said) continue
    const at = said[1] ? clock(said[1].split(':').length === 2 ? `0:${said[1]}` : said[1]) : null
    if (at !== null) t = at
    out.push({ speaker: said[2].trim(), text: said[3].trim().slice(0, IMPORT_LIMITS.lineChars), t0: t, t1: t })
    if (out.length >= IMPORT_LIMITS.segments) break
  }
  return out
}

// JSON transcript items ({ speaker | speaker_name | user_name, text | content, start_time | ts })
function linesOfJson(data) {
  const seen = new Set()
  const found = []
  const visit = (value, depth) => {
    if (!value || depth > 5 || found.length >= IMPORT_LIMITS.segments || seen.has(value)) return
    if (typeof value === 'string') return
    seen.add(value)
    if (Array.isArray(value)) {
      const items = value.filter((v) => v && typeof v === 'object' && typeof (v.text ?? v.content) === 'string')
      if (items.length >= Math.max(1, value.length / 2)) {
        for (const item of items) {
          const speaker = item.speaker ?? item.speaker_name ?? item.user_name ?? item.name ?? null
          const start = item.start_time ?? item.start ?? item.ts ?? item.timestamp ?? null
          const t0 = typeof start === 'number' ? (start > 1e6 ? 0 : Math.round(start * (start < 1e5 ? 1000 : 1))) : clock(String(start || '')) ?? 0
          found.push({ speaker: typeof speaker === 'string' ? speaker.slice(0, 80) : null, text: String(item.text ?? item.content).slice(0, IMPORT_LIMITS.lineChars), t0, t1: t0 })
        }
        return
      }
      for (const v of value) visit(v, depth + 1)
      return
    }
    for (const v of Object.values(value)) visit(v, depth + 1)
  }
  visit(data, 0)
  return found
}

// a VTT or transcript string inside a JSON answer
function textIn(data) {
  if (!data || typeof data !== 'object') return null
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && (/vtt|transcript/i.test(key) || /^WEBVTT/.test(value)) && value.includes('\n')) return value
    if (value && typeof value === 'object') {
      const inner = textIn(value)
      if (inner) return inner
    }
  }
  return null
}

/** A tool's answer ({ text, data }) as transcript lines, in order. */
export function transcriptLines(answer) {
  const text = String(answer?.text || '')
  const embedded = textIn(answer?.data)
  for (const candidate of [embedded, text]) {
    if (candidate && /-->/.test(candidate)) {
      const lines = parseVtt(candidate)
      if (lines.length) return lines
    }
  }
  const fromJson = linesOfJson(answer?.data)
  if (fromJson.length) return fromJson.sort((a, b) => a.t0 - b.t0)
  // a JSON answer's own text is that JSON, never "Name: words" lines
  if (!embedded && answer?.data && typeof answer.data === 'object' && /^\s*[[{]/.test(text)) return []
  return parseLines(embedded || text)
}

// a summary's markdown or prose, one line a bullet or sentence group (headings and blank lines dropped)
function summaryTextLines(text) {
  const out = []
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/^\s{0,8}(?:[-*•]|\d{1,3}[.)])\s+/, '').replace(/\*\*|__|`/g, '').trim()
    if (!line || /^#{1,6}\s/.test(raw.trim()) || /^[-=_*]{3,}$/.test(line)) continue
    out.push(line.slice(0, IMPORT_LIMITS.lineChars))
  }
  return out
}

const SUMMARY_KEY = /summary|overview|next_?steps|action_?items/i

/**
 * Zoom's meeting summary in an answer (its summary_overview, summary_details [{ label, summary }],
 * next_steps, summary_content markdown, or the same under other names) as lines said by SUMMARY_SPEAKER,
 * in the order Zoom gives them: { speaker, text, t0, t1 }. Nothing when the answer has no summary.
 */
export function summaryLines(answer) {
  const texts = []
  const seen = new Set()
  const add = (text, prefix = '') => {
    for (const line of summaryTextLines(text)) {
      const said = prefix && !line.toLowerCase().startsWith(prefix.toLowerCase()) ? `${prefix}: ${line}` : line
      const key = said.toLowerCase()
      if (seen.has(key) || texts.length >= IMPORT_LIMITS.summaryLines) continue
      seen.add(key)
      texts.push(said)
    }
  }
  const visit = (value, key, depth) => {
    if (value === null || value === undefined || depth > 6 || texts.length >= IMPORT_LIMITS.summaryLines) return
    const summaryish = SUMMARY_KEY.test(key || '')
    const steps = /next_?steps|action_?items/i.test(key || '')
    if (typeof value === 'string') {
      if (summaryish && !/_?(id|url|time|title|date|type|status)$/i.test(key || '') && value.trim()) add(value, steps ? 'Next step' : '')
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') {
          if (summaryish) add(item, steps ? 'Next step' : '')
        } else if (item && typeof item === 'object' && summaryish) {
          // { label, summary } sections, and { text } or { content } next steps
          const label = typeof (item.label ?? item.title ?? item.name) === 'string' ? String(item.label ?? item.title ?? item.name).trim() : ''
          const body = item.summary ?? item.text ?? item.content ?? item.description
          if (typeof body === 'string') add(body, steps ? 'Next step' : label)
          else visit(item, key, depth + 1)
        } else visit(item, key, depth + 1)
      }
      return
    }
    if (typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, k, depth + 1)
  }
  visit(answer?.data, '', 0)
  // a plain-text answer that says it is a summary
  if (!texts.length && !(answer?.data && typeof answer.data === 'object') && /summary/i.test(String(answer?.text || '').slice(0, 400))) add(answer.text)
  return texts.map((text, i) => ({ speaker: SUMMARY_SPEAKER, text, t0: i * 1000, t1: i * 1000 }))
}

/** A search's answer as meetings: [{ uuid, meetingId, topic, startTime }], newest first. */
export function meetingsOf(answer) {
  const out = []
  const seen = new Set()
  const visit = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > 5 || out.length >= IMPORT_LIMITS.meetings) return
    if (Array.isArray(value)) {
      for (const v of value) visit(v, depth + 1)
      return
    }
    const uuid = typeof value.uuid === 'string' ? value.uuid : typeof value.meeting_uuid === 'string' ? value.meeting_uuid : null
    const id = value.meeting_id ?? value.meetingId ?? (value.uuid || value.topic ? value.id : undefined)
    if ((uuid || id !== undefined) && (value.topic || value.start_time || value.startTime)) {
      const key = uuid || String(id)
      if (!seen.has(key)) {
        seen.add(key)
        out.push({
          uuid, meetingId: id !== undefined && id !== null ? String(id) : null, topic: typeof value.topic === 'string' ? value.topic.slice(0, 120) : null,
          startTime: typeof (value.start_time ?? value.startTime) === 'string' ? (value.start_time ?? value.startTime) : null,
          minutes: Number.isFinite(Number(value.duration)) ? Number(value.duration) : null,
        })
      }
      return
    }
    for (const v of Object.values(value)) visit(v, depth + 1)
  }
  visit(answer?.data, 0)
  return out.sort((a, b) => String(b.startTime || '').localeCompare(String(a.startTime || '')))
}

/** Transcript lines into the pipeline's segments (source zoom.after). */
export function segmentsOf(lines, sessionId) {
  const out = []
  for (const line of lines) {
    try {
      out.push(toSegment({ sessionId, source: IMPORT_SOURCE, speakerLabel: line.speaker || null, text: line.text, final: true, t0: Math.max(0, line.t0 || 0), t1: Math.max(line.t0 || 0, line.t1 || 0) }))
    } catch (error) {
      if (!(error instanceof InputError)) throw error
    }
  }
  return out
}

/** The meeting's length in minutes: its own, else its last line's time. */
export const meetingMinutes = (meeting, lines) => {
  if (Number.isFinite(meeting?.minutes) && meeting.minutes > 0) return Math.ceil(meeting.minutes)
  const last = lines.reduce((max, line) => Math.max(max, line.t1 || line.t0 || 0), 0)
  return Math.max(1, Math.ceil(last / 60_000))
}

/**
 * The person's recent meetings, for them to pick one (live.zoom.meetings): the search (or recording
 * list) tool for the last IMPORT_LIMITS.listDays days, or for the words given.
 * → { meetings: [{ uuid, meetingId, topic, startTime, minutes }] } | { problem: 'no-tools' | 'no-meeting' }
 */
export async function listMeetings({ tools, call }, { query = null, now = Date.now() } = {}) {
  const found = findZoomTools(tools)
  if (!found.search) return { problem: 'no-tools' }
  const words = typeof query === 'string' ? query.trim().slice(0, IMPORT_LIMITS.query) : ''
  const from = new Date(now - IMPORT_LIMITS.listDays * 86_400_000).toISOString()
  const to = new Date(now).toISOString()
  const answer = await call(found.search.name, zoomArgs(found.search, { query: words || undefined, from, to }))
  if (answer.isError) return { problem: 'no-meeting' }
  const lower = words.toLowerCase()
  const meetings = meetingsOf(answer)
  // the search's own order where words were given; only those whose title has them, when any does
  const matching = lower ? meetings.filter((m) => String(m.topic || '').toLowerCase().includes(lower)) : []
  return { meetings: (matching.length ? matching : meetings).slice(0, IMPORT_LIMITS.meetings) }
}

/**
 * Reads one meeting with the person's Zoom tools (readOwnTools's run): its transcript, or Zoom's
 * summary of it (prefer: 'transcript', the default, falls back to the summary; 'summary' to the
 * transcript). Each tool is called once at most.
 * input: { uuid?, meetingId?, query?, prefer? }.
 * → { meeting, lines, from: 'transcript' | 'summary' } | { problem: 'no-tools' | 'no-meeting' | 'no-transcript' }
 */
export async function readMeeting({ tools, call }, { uuid = null, meetingId = null, query = null, prefer = 'transcript' } = {}) {
  const found = findZoomTools(tools)
  const readers = [...new Set([found.transcript, found.recording, found.assets].filter(Boolean))]
  if (!readers.length) return { problem: 'no-tools' }
  let meeting = typeof uuid === 'string' && uuid.trim() ? { uuid: uuid.trim() } : meetingIdOf(meetingId || '') || meetingIdOf(query || '')
  if (meeting) meeting = { uuid: meeting.uuid ?? null, meetingId: meeting.meetingId ?? null, topic: null, startTime: null, minutes: null }
  else {
    if (!found.search) return { problem: 'no-tools' }
    const words = typeof query === 'string' ? query.trim().slice(0, IMPORT_LIMITS.query) : ''
    const answer = await call(found.search.name, zoomArgs(found.search, { query: words || undefined }))
    if (answer.isError) return { problem: 'no-meeting' }
    const meetings = meetingsOf(answer)
    const lower = words.toLowerCase()
    meeting = (lower ? meetings.find((m) => String(m.topic || '').toLowerCase().includes(lower)) : null) || meetings[0] || null
    if (!meeting) return { problem: 'no-meeting' }
  }
  const values = { uuid: meeting.uuid, meetingId: meeting.meetingId || meeting.uuid }
  const answers = new Map()
  const read = async (tool) => {
    if (!answers.has(tool.name)) {
      const answer = await call(tool.name, zoomArgs(tool, values))
      answers.set(tool.name, answer?.isError ? null : answer)
    }
    return answers.get(tool.name)
  }
  const kinds = prefer === 'summary' ? ['summary', 'transcript'] : ['transcript', 'summary']
  const linesOf = (kind, answer) => (!answer ? [] : kind === 'summary' ? summaryLines(answer) : transcriptLines(answer))
  // the summary is in a meeting's assets first; a transcript in its own tool or the recording first
  const order = (kind) => (kind === 'summary' ? [found.assets, found.recording, found.transcript] : [found.transcript, found.recording, found.assets]).filter(Boolean)
  // what the preferred kind's tools gave first; the other kind only from tools already called, then the rest
  for (const tool of order(kinds[0])) {
    const lines = linesOf(kinds[0], await read(tool))
    if (lines.length) return { meeting, lines, from: kinds[0] }
  }
  for (const tool of order(kinds[1])) {
    const lines = linesOf(kinds[1], await read(tool))
    if (lines.length) return { meeting, lines, from: kinds[1] }
  }
  return { problem: 'no-transcript', meeting }
}


// what readOwnTools's refusals and readMeeting's problems are told as
const IMPORT_REFUSALS = Object.freeze({
  not_connected: ['not-connected', ZOOM_WORDS.importNotConnected, 409],
  needs_sign_in: ['not-connected', ZOOM_WORDS.importNotConnected, 409],
  tools_changed: ['not-connected', ZOOM_WORDS.importNotConnected, 409],
  not_allowed: ['no-tools', ZOOM_WORDS.importNoTools, 409],
  'no-tools': ['no-tools', ZOOM_WORDS.importNoTools, 409],
  'no-meeting': ['no-meeting', ZOOM_WORDS.importNoMeeting, 404],
  'no-transcript': ['no-transcript', ZOOM_WORDS.importNoTranscript, 404],
})
const refusal = (code) => {
  const [c, message, status] = IMPORT_REFUSALS[code] || ['unavailable', ZOOM_WORDS.importFailed, 502]
  return new LiveError(c, message, status)
}

/**
 * live.zoom.import's service.
 * deps: {
 *   config(), cloud
 *   vet(principal, { slateId | shareId, listen: false }) → open.mjs vet's (the plan, switches, edit rights, the minutes' allowance)
 *   readOwnTools(principal, { ref, run }) → service.mjs readOwnTools (the person's Zoom connection), or null where integrations are off
 *   pipeline       pipeline.mjs (importCall)
 *   sessions       store.mjs sessionRecord; io the usage counters; links streams.mjs createZoomLinks
 *   retentionFor?({ user, org, slate }) → days; transcriptFor?(args) → transcripts.mjs writer | null
 *   hasRef?(userId, ref) → whether their Zoom card is connected (service.mjs hasRef)
 *   forget?(sessionId)  a call kept with no transcript (retention 0): its ledger goes as the import ends
 *                       (retention.mjs forgetCall), as a live call's does
 *   statusOf?(principal) → live.status's answer (the plan, its upgrade gate), for importReady
 *   audit?, newId(), now()
 * }
 * → { importMeeting(principal, { uuid?, meetingId?, query?, prefer?, slateId? | shareId? }), meetings(principal, { query? }), importReady(principal) }
 */
// who brought the meeting in, as the activity log names them: the person, or their agent's token
const actorOf = (principal) => (principal.kind === 'agent'
  ? { kind: 'agent', userId: principal.userId, ...(principal.tokenId && { tokenId: principal.tokenId }), ...(principal.tokenName && { tokenName: principal.tokenName }) }
  : { kind: 'person', userId: principal.userId })

export function createZoomImport(deps) {
  const { config, cloud = false, vet, readOwnTools, pipeline, sessions, io, links, retentionFor = null, transcriptFor = null, hasRef = null, forget = null, statusOf = null, audit = null, newId, now = Date.now } = deps

  async function importMeeting(principal, { uuid = null, meetingId = null, query = null, prefer = 'transcript', slateId = null, shareId = null } = {}) {
    const cfg = config()
    if (!cfg.zoom.import) throw new LiveError('import-off', ZOOM_WORDS.importOff, 409)
    const vetted = await vet(principal, { slateId, shareId, listen: false })
    if (typeof readOwnTools !== 'function') throw refusal('not_connected')
    let read
    try {
      read = await readOwnTools(principal, { ref: 'zoom', run: (tools) => readMeeting(tools, { uuid, meetingId, query, prefer: IMPORT_KINDS.includes(prefer) ? prefer : 'transcript' }) })
    } catch (error) {
      if (error instanceof LiveError) throw error
      throw refusal(error?.code)
    }
    if (read?.account?.uid) await Promise.resolve(links.link(read.account.uid, principal.userId, read.account.aid ?? null)).catch(() => {})
    const got = read?.result
    if (!got || got.problem) throw refusal(got?.problem)
    const minutes = meetingMinutes(got.meeting, got.lines)
    // the meeting's minutes, weighted, from the person's listening minutes (Slatebox Cloud), given
    // back when nothing came of them
    const weighted = afterCallMinutes(minutes, cfg)
    let charged = 0
    if (vetted.allowance?.metered) {
      const taken = await takeMinute(io, { key: vetted.allowance.key, cap: vetted.allowance.cap, personKey: vetted.allowance.personKey, minutes: weighted, now: now() })
      if (!taken.ok) throw new LiveError(taken.code, liveMessage(taken.code, { cloud, plan: vetted.plan }) || ZOOM_WORDS.importFailed, 403)
      charged = Math.max(0, Math.round(Number(weighted) * 1000))
    }
    const refund = async () => {
      if (!charged) return
      const milli = charged
      charged = 0
      await io.add(vetted.allowance.key, { milli: -milli }, now())
      if (vetted.allowance.personKey) await io.add(vetted.allowance.personKey, { pooledMilli: -milli }, now())
    }
    const id = newId()
    const run = newId()
    const slate = vetted.slate
    const orgId = slate.orgId ?? vetted.user?.orgId ?? null
    const startedAt = new Date(now())
    // the transcript, only where the team keeps transcripts
    let days = 0
    let out
    try {
      await sessions.start({
        _id: id, run, userId: principal.userId, slateId: slate._id, shareId: slate.shareId ?? null, orgId, source: IMPORT_SOURCE,
        plan: vetted.plan ?? null, provider: 'zoom', model: null, startedAt, lastTickAt: startedAt, resumed: false, paused: false,
      })
      const segments = segmentsOf(got.lines, id)
      days = retentionFor ? Number(await retentionFor({ user: vetted.user, org: vetted.org, slate })) : 0
      const writer = transcriptFor && Number.isInteger(days) && days > 0 ? transcriptFor({ sessionId: id, slateId: slate._id, orgId, retentionDays: days, runId: run }) : null
      if (writer) for (const seg of segments) await writer.add(seg).catch(() => false)
      await Promise.resolve(audit?.sessionStarted?.({ slate: { _id: slate.shareId ?? slate._id, name: slate.name }, orgId, source: IMPORT_SOURCE, provider: 'zoom', actor: actorOf(principal) })).catch(() => {})
      out = await pipeline.importCall({ session: { id, starterId: principal.userId, slateId: slate._id, shareId: slate.shareId ?? null, orgId }, segments })
    } finally {
      // nothing saved (it failed, found nothing, agents are paused, the slate went): the minutes come back
      if (!out?.ok) await refund().catch(() => {})
      await sessions.end(id, run, { state: 'ended', endedAt: new Date(now()), reason: 'ended', windows: out?.windows ?? 0 }, { minutes }).catch(() => {})
      await Promise.resolve(audit?.sessionEnded?.({ slate: { _id: slate.shareId ?? slate._id, name: slate.name }, orgId, source: IMPORT_SOURCE, provider: 'zoom', minutes, windows: out?.windows ?? 0, actor: actorOf(principal) })).catch(() => {})
      // kept with no transcript: nothing of what was said outlives the import (the receipts' undo stays)
      if (!(Number.isInteger(days) && days > 0) && forget) await Promise.resolve(forget(id)).catch(() => {})
    }
    const topic = got.meeting?.topic || null
    const from = got.from === 'summary' ? 'summary' : 'transcript'
    return {
      ok: Boolean(out?.ok), sessionId: id, updates: out?.updates ?? 0, recap: Boolean(out?.recap), topic, minutes, shareId: slate.shareId ?? null, from,
      ...(out?.code && { code: out.code }),
      message: out?.updates ? ZOOM_WORDS.importDone(out.updates, topic, from) : out?.code === 'agents_paused' ? 'Agents are paused on this slate. Resume agents, then try again.' : ZOOM_WORDS.importNothing,
    }
  }

  /**
   * The person's recent Zoom meetings (or those matching words of their titles), for them to pick
   * one: read through their own Zoom connection, nothing kept. → { meetings: [{ uuid, meetingId,
   * topic, startTime, minutes }] }
   */
  async function meetings(principal, { query = null } = {}) {
    if (!config().zoom.import) throw new LiveError('import-off', ZOOM_WORDS.importOff, 409)
    if (!principal?.userId || !['person', 'agent'].includes(principal.kind)) throw new LiveError('sign-in', 'Sign in to pick a Zoom meeting.', 401)
    if (typeof readOwnTools !== 'function') throw refusal('not_connected')
    let read
    try {
      read = await readOwnTools(principal, { ref: 'zoom', run: (tools) => listMeetings(tools, { query, now: now() }) })
    } catch (error) {
      if (error instanceof LiveError) throw error
      throw refusal(error?.code)
    }
    const got = read?.result
    if (!got || got.problem) throw refusal(got?.problem)
    return { meetings: got.meetings }
  }

  /**
   * Whether the import is on here, the person's Zoom card is connected, and their plan and switches
   * let them use it (available; else live.status's code, message and upgrade gate, so the page shows
   * the upgrade notice up front instead of a form that is refused). The import needs no speech-to-text
   * provider, so that one refusal does not count here.
   */
  async function importReady(principal) {
    const on = Boolean(config().zoom.import)
    const connected = on && typeof hasRef === 'function' ? Boolean(await Promise.resolve(hasRef(principal.userId, 'zoom')).catch(() => false)) : false
    if (!on || typeof statusOf !== 'function') return { on, connected, available: on }
    const status = await Promise.resolve(statusOf(principal)).catch(() => null)
    if (!status || status.available || status.code === 'no-provider') return { on, connected, available: true }
    return {
      on, connected, available: false, code: status.code, message: status.message ?? null, plan: status.plan ?? null,
      ...(status.lapsed && { lapsed: true }), ...(status.gate && { gate: status.gate }),
    }
  }

  return { importMeeting, meetings, importReady }
}
