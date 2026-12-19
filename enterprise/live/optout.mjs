// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Opting out: anyone in the call can keep their words out of what the agent hears, from that
// moment on. A speaker is matched by their label (a Zoom participant's name or id, or a diarized
// "Speaker 2" in the browser). Their segments after the moment they opted out are dropped before
// anything reads them: never folded into the ledger, never in a transcript. What they said before
// stays as it was. Three ways in:
//   spoken   "Slatebox opt out" in a final segment (the provider's settled words): that speaker
//   typed    the Listening bar's or Zoom panel's "Stop hearing" for a speaker (live.optOut), or the
//            phrase typed as an instruction (the person who typed it)
//   page     /live/optout/<id>: a no-account page anyone with the link opens and picks their name
//            or label on. The id is short and random, and the page shows only the session's
//            speaker labels: never the slate, its name or anything said.
// "Slatebox stop", spoken or typed, ends the session.
// The activity log says that someone opted out and how many have, never who (audit.mjs).
// Pure (the page's id comes from the caller's random source).

export const OPTOUT_LIMITS = Object.freeze({
  speakers: 50,
  // the page: so many requests a minute from one address, to one session's page, and to every page from everyone
  // in one server process
  perAddress: 20,
  perSession: 60,
  everyone: 1000,
  windowMs: 60_000,
  // the rate limiter remembers at most so many keys (the oldest are forgotten first)
  keys: 10_000,
  idLength: 10,
})

// "Slatebox" as speech-to-text writes it ("Slatebox", "Slate box", "slate-box", "Slatebox,"),
// then the words, at a word boundary
const NAME = String.raw`slate[\s-]?box`
const PHRASES = Object.freeze({
  optout: new RegExp(String.raw`(^|[^a-z])${NAME}[\s,.:;!?-]*(please\s+)?opt[\s-]?out([^a-z]|$)`, 'i'),
  stop: new RegExp(String.raw`(^|[^a-z])${NAME}[\s,.:;!?-]*(please\s+)?stop([^a-z]|$)`, 'i'),
})

/** Which phrase a text holds: 'optout', 'stop' or null (the first one said wins). */
export function phraseIn(text) {
  const said = String(text ?? '').normalize('NFKC')
  const at = Object.entries(PHRASES).map(([name, pattern]) => [name, said.search(pattern)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])
  return at.length ? at[0][0] : null
}

/**
 * Who opted out and from when (ms from the call's start): { add(label, atMs) → boolean (new),
 * has(label), drops(label, t0) → whether a segment that starts at t0 is dropped, labels(), size }.
 */
export function createOptOuts() {
  const from = new Map()
  return {
    add(label, atMs = 0) {
      if (!label || from.has(label) || from.size >= OPTOUT_LIMITS.speakers) return false
      from.set(label, Math.max(0, Number(atMs) || 0))
      return true
    },
    has: (label) => from.has(label),
    at: (label) => from.get(label) ?? null,
    // a segment of theirs that starts at or after the moment they opted out
    drops: (label, t0 = Infinity) => from.has(label) && (Number(t0) >= from.get(label)),
    labels: () => [...from.keys()],
    get size() { return from.size },
  }
}

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const ID = new RegExp(`^[${ID_ALPHABET}]{${OPTOUT_LIMITS.idLength}}$`)

/** A page id from random bytes (crypto's): 10 characters a person can read out. */
export function publicSessionId(bytes) {
  if (!bytes || bytes.length < OPTOUT_LIMITS.idLength) throw new Error('publicSessionId needs 10 random bytes')
  return Array.from(bytes.slice(0, OPTOUT_LIMITS.idLength), (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join('')
}
export const isPublicSessionId = (id) => typeof id === 'string' && ID.test(id)

/**
 * A fixed-window counter: take(key) → whether one more request is allowed now. Remembers at most
 * OPTOUT_LIMITS.keys keys (the oldest first out).
 */
export function createRateLimit({ limit, windowMs = OPTOUT_LIMITS.windowMs, now = Date.now, keys = OPTOUT_LIMITS.keys } = {}) {
  const seen = new Map()
  return {
    take(key) {
      const at = now()
      const entry = seen.get(key)
      if (!entry || at - entry.start >= windowMs) {
        seen.delete(key)
        seen.set(key, { start: at, count: 1 })
        while (seen.size > keys) seen.delete(seen.keys().next().value)
        return true
      }
      entry.count += 1
      return entry.count <= limit
    },
  }
}

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/**
 * The opt-out page: the session's speaker labels as buttons, or what happened. state: 'pick',
 * 'done', 'gone' (the session ended or there is no such page) or 'limited'. words: OPTOUT_WORDS.
 * No script, no slate content: only the labels and the page's own words.
 */
export function optOutPage({ state = 'pick', labels = [], out = [], picked = null, words }) {
  const w = words
  const body = []
  body.push(`<h1>${escape(w.title)}</h1>`)
  if (state === 'gone') body.push(`<p>${escape(w.gone)}</p>`)
  else if (state === 'limited') body.push(`<p>${escape(w.limited)}</p>`)
  else {
    if (state === 'done') body.push(`<p role="status"><strong>${escape(w.done(picked))}</strong></p>`)
    body.push(`<p>${escape(w.intro)}</p>`)
    const left = labels.filter((label) => !out.includes(label))
    if (left.length) {
      body.push('<form method="post">')
      for (const label of left) body.push(`<button type="submit" name="speaker" value="${escape(label)}">${escape(label)}</button>`)
      body.push('</form>')
    } else body.push(`<p>${escape(labels.length ? w.allOut : w.nobody)}</p>`)
    if (out.length) body.push(`<p>${escape(w.alreadyOut)} ${out.map((label) => escape(label)).join(', ')}</p>`)
  }
  body.push(`<p class="small">${escape(w.privacy)}</p>`)
  return [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<title>${escape(w.title)}</title>`,
    '<style>body{font:16px/1.5 system-ui,-apple-system,sans-serif;max-width:32rem;margin:2rem auto;padding:0 1rem;color:#1c2430}button{display:block;width:100%;margin:.5rem 0;padding:.75rem 1rem;font:inherit;border:1px solid #9aa8ba;border-radius:8px;background:#f3f6fa;cursor:pointer;text-align:left}.small{color:#5a6675;font-size:14px}</style>',
    '</head><body>',
    ...body,
    '</body></html>',
  ].join('\n')
}

/** A form body (application/x-www-form-urlencoded) or JSON → the speaker picked, or null. */
export function pickedSpeaker(raw, contentType = '') {
  const text = typeof raw === 'string' ? raw : raw instanceof Uint8Array ? new TextDecoder().decode(raw) : ''
  let value = null
  if (/json/i.test(contentType)) {
    try {
      value = JSON.parse(text)?.speaker ?? null
    } catch {
      value = null
    }
  } else value = new URLSearchParams(text).get('speaker')
  if (typeof value !== 'string') return null
  const label = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return label || null
}
