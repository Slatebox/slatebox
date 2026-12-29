// Join by phone: the phone page's pure logic (MIT). The page at /j (server/rooms/phone-page.mjs) inlines this file
// with phone-client.js as its one script, so it imports nothing and every name here is plain JavaScript a phone's
// browser runs as it is; scripts/rooms-phone-page.test.mjs imports it under node --test.
//
//   codes and links     normalizeCode, codeFromPath, linkSecretFrom (the #k fragment, read here, sent only in the
//                       join request's body, never in an address)
//   the seat            readSeat / saveSeat / dropSeat / sweepSeats: localStorage holds one key per room and
//                       nothing else (the seat token, its room and when it runs out)
//   the live feed       parseSse (the stream read with fetch, since EventSource cannot send the seat header) and
//                       backoff (jittered reconnects)
//   what to show        screenModel (view + my answer → the screen), inputOf, responseOf, answerText, mineOf
//   checks and copy     checkAnswer, checkQuestion, checkNickname, sortQuestions, reactionAllowed, errorText
//   the Slatebox app    appMoment (a question opened, results revealed: the app's haptics), appMessage (what the
//                       page tells the app it runs in: never a token, an answer or a name)

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6
export const SEAT_KEY_PREFIX = 'slatebox.seat.'
export const QUESTION_MAX = 280
export const NICKNAME_MAX = 24
export const REACTION_GAP_MS = 1000
export const BACKOFF_MAX_MS = 30000
// The six reactions (imports/api/common/rooms/reactions.mjs; the test keeps the two lists the same).
export const PHONE_REACTIONS = [
  { key: 'like', label: 'Like', symbol: '\u{1F44D}' },
  { key: 'love', label: 'Love it', symbol: '❤️' },
  { key: 'laugh', label: 'Funny', symbol: '\u{1F602}' },
  { key: 'clap', label: 'Applause', symbol: '\u{1F44F}' },
  { key: 'wow', label: 'Wow', symbol: '\u{1F62E}' },
  { key: 'think', label: 'Not sure', symbol: '\u{1F914}' },
]
export const PULSE_LABELS = { slow: 'Too slow', right: 'Just right', fast: 'Too fast' }

/** What someone typed → the six-character code, or null. Case, dashes, dots and spaces do not matter. */
export function normalizeCode(input) {
  if (typeof input !== 'string' || input.length > 40) return null
  const code = input.toUpperCase().replace(/[\s._-]/g, '')
  if (code.length !== CODE_LENGTH) return null
  for (const ch of code) if (CODE_ALPHABET.indexOf(ch) < 0) return null
  return code
}

/** K7Q4MZ → K7Q-4MZ, as the screen shows it. */
export const formatCode = (code) => (code ? `${code.slice(0, 3)}-${code.slice(3)}` : '')

/** /j/K7Q4MZ → K7Q4MZ; null for /j or anything else. (A team suffix, /j/K7Q4MZ-3, waits for wave 3.) */
export function codeFromPath(pathname) {
  const [, part0] = /^\/j\/([^/?#]{1,40})\/?$/.exec(String(pathname || '')) || []
  if (!part0) return null
  let part = part0
  try {
    part = decodeURIComponent(part)
  } catch (e) {
    return null
  }
  return normalizeCode(part)
}

/** The QR link's secret from the address's fragment (#k=…), or null. The fragment never reaches the server. */
export function linkSecretFrom(hash) {
  const match = /(?:^#|&)k=([A-Za-z0-9_-]{16,64})(?:&|$)/.exec(String(hash || ''))
  return match ? match[1] : null
}

// ── The seat in localStorage ────────────────────────────────────────────────────────────────────────────────

export const seatKey = (code) => `${SEAT_KEY_PREFIX}${code}`

function seatOf(raw) {
  let seat
  try {
    seat = JSON.parse(raw)
  } catch (e) {
    return null
  }
  if (!seat || typeof seat !== 'object') return null
  if (typeof seat.roomId !== 'string' || typeof seat.seatToken !== 'string' || typeof seat.exp !== 'number') return null
  return { roomId: seat.roomId, seatToken: seat.seatToken, exp: seat.exp }
}

export function dropSeat(storage, code) {
  try {
    if (storage && code) storage.removeItem(seatKey(code))
  } catch (e) {
    /* nothing kept */
  }
}

/** The seat kept for a code, or null; one that has run out (exp, in seconds) is removed. */
export function readSeat(storage, code, nowMs) {
  if (!storage || !code) return null
  let raw = null
  try {
    raw = storage.getItem(seatKey(code))
  } catch (e) {
    return null
  }
  if (raw == null) return null
  const seat = seatOf(raw)
  if (!seat || seat.exp * 1000 <= nowMs) {
    dropSeat(storage, code)
    return null
  }
  return seat
}

/** Keeps a seat: { roomId, seatToken, exp } and nothing more. false when the browser keeps nothing (private mode). */
export function saveSeat(storage, code, seat) {
  if (!storage || !code || !seat) return false
  try {
    storage.setItem(seatKey(code), JSON.stringify({ roomId: seat.roomId, seatToken: seat.seatToken, exp: seat.exp }))
    return true
  } catch (e) {
    return false
  }
}

/** Removes every kept seat that has run out or does not read. → the codes removed. */
export function sweepSeats(storage, nowMs) {
  const removed = []
  if (!storage) return removed
  try {
    const keys = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (key && key.indexOf(SEAT_KEY_PREFIX) === 0) keys.push(key)
    }
    for (const key of keys) {
      const seat = seatOf(storage.getItem(key))
      if (!seat || seat.exp * 1000 <= nowMs) {
        storage.removeItem(key)
        removed.push(key.slice(SEAT_KEY_PREFIX.length))
      }
    }
  } catch (e) {
    /* nothing kept */
  }
  return removed
}

// ── The live feed ───────────────────────────────────────────────────────────────────────────────────────────

/** Server-Sent Events from text read so far → { events: [{ event, data }], rest } (rest: an unfinished event). */
export function parseSse(buffer) {
  const text = String(buffer || '').replace(/\r\n?/g, '\n')
  const blocks = text.split('\n\n')
  const rest = blocks.pop()
  const events = []
  for (const block of blocks) {
    let event = 'message'
    const data = []
    for (const line of block.split('\n')) {
      if (!line || line[0] === ':') continue
      const at = line.indexOf(':')
      const field = at < 0 ? line : line.slice(0, at)
      let value = at < 0 ? '' : line.slice(at + 1)
      if (value[0] === ' ') value = value.slice(1)
      if (field === 'event') event = value
      else if (field === 'data') data.push(value)
    }
    if (data.length) events.push({ event, data: data.join('\n') })
  }
  return { events, rest }
}

/** How long to wait before reconnect number attempt (0, 1, 2, …): doubling from 1 s up to 30 s, jittered. */
export function backoff(attempt, random) {
  const n = Math.max(0, Math.min(5, Math.floor(Number(attempt) || 0)))
  const base = Math.min(BACKOFF_MAX_MS, 1000 * 2 ** n)
  const r = typeof random === 'function' ? random() : Math.random()
  return Math.round(base / 2 + (Math.min(1, Math.max(0, r)) * base) / 2)
}

// ── What to show ────────────────────────────────────────────────────────────────────────────────────────────

const questionOf = (activity) => {
  const part = activity && activity.publicPart
  return (part && typeof part.question === 'string' && part.question) || (activity && activity.kind === 'pulse' ? 'How is the pace?' : 'Your answer')
}

/** The inputs an open activity asks for: { kind, multi?, options: [{ value, label, picked }], low?, high? }. */
export function inputOf(activity, mine) {
  if (!activity) return null
  const part = activity.publicPart || {}
  if (activity.kind === 'poll') {
    const picked = mine && Array.isArray(mine.choices) ? mine.choices : []
    return {
      kind: 'poll',
      multi: part.multi === true,
      options: (part.options || []).map((label, i) => ({ value: i, label: String(label), picked: picked.indexOf(i) >= 0 })),
    }
  }
  if (activity.kind === 'rating') {
    return {
      kind: 'rating',
      low: part.low || null,
      high: part.high || null,
      options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n), picked: Boolean(mine && mine.value === n) })),
    }
  }
  if (activity.kind === 'pulse') {
    const choices = Array.isArray(part.choices) && part.choices.length ? part.choices : Object.keys(PULSE_LABELS).map((value) => ({ value, label: PULSE_LABELS[value] }))
    return { kind: 'pulse', options: choices.map((c) => ({ value: c.value, label: String(c.label), picked: Boolean(mine && mine.value === c.value) })) }
  }
  return null
}

/** What a phone sends for what was picked: poll → { choices }, rating and pulse → { value }. */
export function responseOf(activity, picked) {
  if (!activity) return null
  if (activity.kind === 'poll') {
    const list = (Array.isArray(picked) ? picked : [picked]).map(Number).filter((n) => Number.isInteger(n))
    return { choices: list.filter((n, i) => list.indexOf(n) === i).sort((a, b) => a - b) }
  }
  if (activity.kind === 'rating') return { value: Number(picked) }
  if (activity.kind === 'pulse') return { value: String(picked) }
  return null
}

/** The same checks the server makes, so a phone says what is wrong before it sends. → null (fine) or a sentence. */
export function checkAnswer(activity, response) {
  if (!activity || !response) return 'Pick an answer first.'
  const part = activity.publicPart || {}
  if (activity.kind === 'poll') {
    const choices = response.choices || []
    if (!choices.length) return part.multi ? 'Pick at least one option.' : 'Pick an option.'
    if (choices.some((c) => !Number.isInteger(c) || c < 0 || c >= (part.options || []).length)) return 'That option is not in this poll.'
    if (!part.multi && choices.length !== 1) return 'Pick one option.'
    return null
  }
  if (activity.kind === 'rating') return Number.isInteger(response.value) && response.value >= 1 && response.value <= 5 ? null : 'Pick a number from 1 to 5.'
  if (activity.kind === 'pulse') return PULSE_LABELS[response.value] ? null : 'Pick too slow, just right or too fast.'
  return 'This question cannot be answered here.'
}

/** My answer in words: "Blue, Green", "4 out of 5", "Just right". */
export function answerText(activity, response) {
  if (!activity || !response) return ''
  const part = activity.publicPart || {}
  if (activity.kind === 'poll') return (response.choices || []).map((i) => (part.options || [])[i]).filter(Boolean).join(', ')
  if (activity.kind === 'rating') return `${response.value} out of 5`
  if (activity.kind === 'pulse') return PULSE_LABELS[response.value] || ''
  return ''
}

/** Which result rows are mine (their indexes), to mark them at the reveal. */
export function mineOf(activity, response) {
  if (!activity || !response) return []
  if (activity.kind === 'poll') return (response.choices || []).slice()
  if (activity.kind === 'rating') return Number.isInteger(response.value) ? [response.value - 1] : []
  if (activity.kind === 'pulse') return [Object.keys(PULSE_LABELS).indexOf(response.value)].filter((i) => i >= 0)
  return []
}

/**
 * The screen for a view and my answer: { screen, key, heading, … }. screen is one of connecting, wait, answer,
 * locked, closed, result, ended. key changes exactly when the screen is a new one (focus moves to its heading).
 * view: the room view (view.mjs). mine: my answer to the view's activity, or null. editing: "Change answer" pressed.
 */
export function screenModel({ view, mine = null, editing = false } = {}) {
  if (!view) return { screen: 'connecting', key: 'connecting', heading: 'Joining…' }
  if (view.status === 'ended') return { screen: 'ended', key: 'ended', heading: 'This room has ended', text: 'Thanks for joining.' }
  const caption = (view.step && view.step.caption) || null
  const activity = view.activity
  const known = activity && inputOf(activity, null)
  if (!activity || !known) return { screen: 'wait', key: 'wait', heading: 'Look up at the screen', caption }
  const heading = questionOf(activity)
  const base = `a:${activity.id}:`
  const again = activity.round > 1 && activity.status === 'open' ? 'Asked again. What do you say now?' : null
  if (activity.status === 'open') {
    if (mine && !editing) return { screen: 'locked', key: base + 'locked', heading, caption, mine: answerText(activity, mine), text: 'Locked in. Change answer?' }
    return { screen: 'answer', key: base + (editing ? 'edit' : 'answer'), heading, caption: caption || again, input: inputOf(activity, mine), changing: Boolean(mine) }
  }
  if (activity.status === 'revealed' && activity.results) {
    const marks = mineOf(activity, mine)
    const { results } = activity
    return {
      screen: 'result',
      key: base + 'result',
      heading,
      caption,
      responders: results.responders || 0,
      average: results.average == null ? null : results.average,
      rows: (results.rows || []).map((row, i) => ({ label: String(row.label), count: row.count || 0, percent: row.percent || 0, mine: marks.indexOf(i) >= 0 })),
      mine: mine ? answerText(activity, mine) : null,
    }
  }
  return { screen: 'closed', key: base + 'closed', heading, caption, mine: mine ? answerText(activity, mine) : null, text: 'Answers are closed. Look up at the screen.' }
}

// ── The Slatebox app ────────────────────────────────────────────────────────────────────────────────────────

/** From one view to the next → 'open' (a question opened), 'revealed' (its results came in) or null. */
export function appMoment(before, after) {
  const next = after && after.activity
  if (!next || (after && after.status === 'ended')) return null
  const prev = before && before.activity
  const sameActivity = prev && prev.id === next.id
  if (next.status === 'open' && !(sameActivity && prev.status === 'open')) return 'open'
  if (next.status === 'revealed' && !(sameActivity && prev.status === 'revealed')) return 'revealed'
  return null
}

/**
 * What the page tells the Slatebox app it runs in (a WebView), as JSON: the room's id and code (the app keeps its
 * recent rooms), and moments. Never the seat token, an answer, a question or a name.
 */
export function appMessage(type, fields) {
  const f = fields || {}
  const out = { source: 'slatebox-room', type: String(type) }
  if (typeof f.roomId === 'string') out.roomId = f.roomId
  if (typeof f.code === 'string') out.code = f.code
  if (f.moment === 'open' || f.moment === 'revealed') out.moment = f.moment
  return JSON.stringify(out)
}

// ── Checks and copy ─────────────────────────────────────────────────────────────────────────────────────────

const plain = (text) => String(text == null ? '' : text).replace(/\s+/g, ' ').trim()

/** A question to ask: → { ok: true, text } | { ok: false, error }. */
export function checkQuestion(text) {
  const value = plain(text)
  if (!value) return { ok: false, error: 'Type a question first.' }
  if (value.length > QUESTION_MAX) return { ok: false, error: `Keep your question to ${QUESTION_MAX} characters.` }
  return { ok: true, text: value }
}

/** A nickname: → { ok: true, name } | { ok: false, error }. */
export function checkNickname(text) {
  const value = plain(text)
  if (!value) return { ok: false, error: 'Type a name, or keep the one we picked.' }
  if (value.length > NICKNAME_MAX) return { ok: false, error: `Keep your name to ${NICKNAME_MAX} characters.` }
  return { ok: true, name: value }
}

/** The room's questions, Top (the view's order: most upvoted first, answered last) or New (newest first). */
export function sortQuestions(list, mode) {
  const copy = (Array.isArray(list) ? list : []).slice()
  if (mode !== 'new') return copy
  return copy.sort((a, b) => (b.at || 0) - (a.at || 0))
}

/** One reaction a second. */
export const reactionAllowed = (lastAt, now) => !(lastAt > 0) || now - lastAt >= REACTION_GAP_MS

const SENTENCES = {
  room_not_found: "That code isn't open. Check the screen and try again.",
  invalid_request: "That code isn't open. Check the screen and try again.",
  room_locked: "This room isn't taking new people right now.",
  room_ended: 'This room has ended.',
  room_full: 'This room is full.',
  accounts_only: 'This server lets only people with an account join. Sign in to Slatebox first.',
  ROOMS_OFF: 'Join by phone is not turned on on this server.',
  seat_token: 'You left this room. Join again with the code on the screen.',
  seat_removed: 'The host took you out of this room.',
  activity_closed: 'Answers are closed for this question.',
  questions_off: 'This room is not taking questions.',
  reactions_off: 'Reactions are off in this room.',
}

/** A failed request → a sentence for the person. status 0: the request never reached the server. */
export function errorText(status, body) {
  if (!status) return "Can't reach the server. Check your connection and try again."
  const code = body && typeof body.error === 'string' ? body.error : ''
  if (SENTENCES[code]) return SENTENCES[code]
  if (body && typeof body.message === 'string' && body.message.length <= 200) return body.message
  if (status === 404) return SENTENCES.room_not_found
  if (status === 429) return 'Too many tries. Wait a minute and try again.'
  return "That didn't work. Try again."
}
