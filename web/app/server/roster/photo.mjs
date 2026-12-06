// A picture of a roster (a printed class list, a gradebook page, a whiteboard) read into a draft
// class: the agent answers with one forced read_roster call (surface vision.roster, request and
// meter feature roster-picture; its model is whatever Admin › AI control binds, never named here).
// The answer is checked, never trusted: at most 60 names, each a name. The picture is read once
// and never stored; only first names and last initials are kept. Nothing is saved until the
// teacher reviews the draft and confirms it. Pure apart from promptText.
import { promptText } from '../ai-control/prompts/index.mjs'
import { textOf, toolCallOf } from '../ai-control/fixtures/answer.mjs'
import { ROSTER_LIMITS, RosterError, cleanName, initialOf, titleOf } from './model.mjs'
import { problem } from '../actions/errors.mjs'

export const PHOTO_FEATURE = 'roster-picture'
export const PHOTO_SURFACE = 'vision.roster'

export const READ_ROSTER_TOOL = Object.freeze({
  name: 'read_roster',
  parameters: {
    type: 'object',
    properties: {
      className: { type: 'string', description: 'The class name the picture shows, if any.' },
      period: { type: 'string', description: 'The period or section the picture shows, if any.' },
      people: {
        type: 'array',
        maxItems: ROSTER_LIMITS.namesPerPhoto,
        items: {
          type: 'object',
          properties: { first: { type: 'string' }, last: { type: 'string' } },
          required: ['first'],
        },
      },
    },
    required: ['people'],
  },
})
export const readRosterTool = () => ({ ...READ_ROSTER_TOOL, description: promptText('tool.read_roster') })

const PNG = (b) => b.length >= 8 && b.readUInt32BE(0) === 0x89504e47
const JPEG = (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
const WEBP = (b) => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
const HEIC = (b) => b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp'

/** The picture's type, or a refusal. */
export function photoType(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new RosterError(400, 'roster_photo_empty', 'The picture is empty.')
  if (bytes.length > ROSTER_LIMITS.photoBytes) throw new RosterError(400, 'roster_photo_too_large', 'The picture is larger than 5 MB.')
  if (PNG(bytes)) return 'image/png'
  if (JPEG(bytes)) return 'image/jpeg'
  if (WEBP(bytes)) return 'image/webp'
  if (HEIC(bytes)) throw new RosterError(400, 'roster_photo_type', 'Save the picture as a JPEG or PNG, then try again.')
  throw new RosterError(400, 'roster_photo_type', 'Upload a picture (JPEG, PNG or WebP).')
}

/** The one request: the instructions, then the picture. */
export function photoRequest(bytes, mediaType = photoType(bytes)) {
  return {
    system: promptText('vision.roster.system', { maxNames: ROSTER_LIMITS.namesPerPhoto }),
    prompts: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: bytes.toString('base64') } },
      { type: 'text', text: promptText('vision.roster.picture') },
    ] }],
    functions: [readRosterTool()],
    function_call: { name: READ_ROSTER_TOOL.name },
    sdkChat: true,
    allowPlainText: true,
    maxTokens: 4000,
  }
}

/** The read_roster input from the agent's answer: a tool call, or JSON in its text. */
export function photoAnswer(response) {
  const json = response?.json
  const content = Array.isArray(json?.content) ? json.content : []
  for (let candidate of [toolCallOf(response)?.arguments, content.find((part) => part?.type === 'tool_use')?.input, json?.arguments, json, textOf(response)]) {
    if (typeof candidate === 'string') {
      const start = candidate.indexOf('{')
      const end = candidate.lastIndexOf('}')
      if (start < 0 || end <= start) continue
      try {
        candidate = JSON.parse(candidate.slice(start, end + 1))
      } catch {
        continue
      }
    }
    if (candidate && typeof candidate === 'object' && Array.isArray(candidate.people)) return candidate
  }
  return null
}

/**
 * Names, checked: each a name (letters and the marks names use, at most 40 characters), repeats
 * dropped, at most 60; only the first name and last initial kept. → [{ first, last }]
 */
export function cleanPeople(list = [], max = ROSTER_LIMITS.namesPerPhoto) {
  const out = []
  const seen = new Set()
  for (const item of Array.isArray(list) ? list : []) {
    let first = cleanName(item?.first)
    let last = item?.last
    // "Rivera, Maya" or "Maya Rivera" in one field
    if (!first && typeof item?.first === 'string' && item.first.includes(',')) {
      const [l, f] = item.first.split(',')
      first = cleanName(f)
      last = l
    } else if (first && !last && first.includes(' ')) {
      const parts = first.split(' ')
      first = cleanName(parts[0])
      last = parts.slice(1).join(' ')
    }
    if (!first) continue
    const person = { first, last: initialOf(last) }
    const key = `${person.first.toLowerCase()}|${person.last}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(person)
    if (out.length >= max) break
  }
  return out
}

/** The agent's answer → the draft the teacher reviews: { className, period, people }. */
export function photoDraft(response) {
  const raw = photoAnswer(response)
  if (!raw) throw new RosterError(422, 'roster_photo_unread', 'The agent could not read names in that picture. Try a clearer picture, or type the names.')
  const people = cleanPeople(raw.people)
  if (!people.length) throw new RosterError(422, 'roster_photo_unread', 'No names could be read in that picture. Try a clearer picture, or type the names.')
  return { className: titleOf(raw.className) || '', period: titleOf(raw.period) || '', people }
}

/** Typed or pasted names (one a line, "First Last" or "Last, First", a tab or a comma between columns). */
export function peopleFromText(value) {
  const lines = String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  return cleanPeople(lines.map((line) => {
    const cells = line.split('\t').map((c) => c.trim()).filter(Boolean)
    if (cells.length >= 2) return { first: cells[0], last: cells[1] }
    if (line.includes(',')) {
      const [last, first] = line.split(',').map((c) => c.trim())
      return { first, last }
    }
    const parts = line.split(/\s+/)
    return { first: parts[0], last: parts.slice(1).join(' ') }
  }), ROSTER_LIMITS.namesPerClass)
}

/**
 * The refusal for a roster picture the agent did not read (req's abort): 403 when a school or an administrator turned
 * it off, else 503 with words that say what to do. Never 502: Cloudflare, in front of the API, answers a 502 with its
 * own page, so an HTTP or MCP caller lost the message (2026-12-05, TEST: status 502, body null). A failure trying again
 * can help with carries retryAfter (seconds); a model that cannot read pictures, or a spent allowance, does not.
 */
export function photoProblem(response) {
  if (response?.code === 'classroom_blocked') return problem(403, 'classroom_blocked', response.abortMessage || 'Your school has turned the agent off for this account.')
  if (response?.disabled) return problem(403, 'feature_off', response.abortMessage || 'Reading roster pictures is turned off on this server.')
  const settled = ['stop', 'config'].includes(response?.failure) || Boolean(response?.capability) || /cannot read images|choose another model/i.test(response?.abortMessage || '')
  const message = response?.abortMessage || 'The agent could not read the picture just now. Try again in a moment, or type the names.'
  return problem(503, response?.code || 'agent_unavailable', message, settled ? undefined : { retryAfter: 5 })
}
