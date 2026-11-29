// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The call's ledger: what the agent understood so far, as typed rows the desired state (desired.mjs)
// turns into notes. One row:
//   { key, kind, data: { text, topic?, owner?, due?, status?, group?, renamed?, procon?, focus?, stopped? },
//     speakers: [label], firstAt, lastAt, mentions, state: 'open' | 'tombstoned', deletedByPerson?,
//     mergedInto?, dropped?, window, updatedWindow }
//   kind       topic | idea | decision | action | question | pro | con, and group (a heading a typed
//              instruction or the recap's tidy pass made: never the fold's)
//   status     a decision's: proposed or agreed (agreed wins: a decision never goes back to proposed)
//   group      a point's heading (a group row's key) under its topic
//   renamed    a person named it (steering): the call never renames it again
//   procon     a topic people asked to weigh as pros and cons (its own board, components.mjs)
//   focus      the topic in the center of the map (steering's focus-on)
//   stopped    a topic people asked the agent to stop on: no new notes about it
//   key        stable across windows: the family and a slug of the subject (topic:venue,
//              point:book-the-lake-house), as the channel ledger keys its rows
//              (recipes/_slack-ledger/fold.mjs ledgerKey). A point keeps its key when its kind changes
//              (an idea that becomes a decision is the same note).
//   firstAt, lastAt  when in the call (milliseconds from its start)
//   mentions   the windows it came up in; a topic is a branch of the mind map from 2
//   tombstoned a row whose note a person deleted (or whose window they undid): never added again,
//              whatever the call says next
// No field holds a feeling, a mood or a tone, and no row holds what was said word for word.
// Pure.
import { normalKey } from '../recipes/_shared/text.mjs'
import { LIVE_LIMITS } from './requests.mjs'

export const LEDGER_LIMITS = Object.freeze({
  // new rows and new branches one window may add (the design: at most 6 notes a window)
  newPerWindow: LIVE_LIMITS.newPerWindow,
  // a topic is a branch from this many mentions
  branchAt: 2,
  speakers: 8,
  rows: 400,
})
export const ROW_STATES = Object.freeze(['open', 'tombstoned'])

/** A short slug of a subject: its first words, lowercase, joined by dashes (at most 40 characters). */
export function slugOf(subject) {
  return normalKey(subject).split(' ').filter(Boolean).slice(0, 6).join('-').slice(0, 40).replace(/-+$/, '')
}

const familyOf = (kind) => (kind === 'topic' ? 'topic' : 'point')

/** A row's key: its family and the slug of the subject (the model's key, else its text). */
export function ledgerKey(kind, subject) {
  const slug = slugOf(subject)
  return slug ? `${familyOf(kind)}:${slug}` : null
}

export const isOpen = (row) => row?.state !== 'tombstoned'
/** Whether a row is a branch of the mind map: an open topic that came up at least twice. */
export const isBranch = (row) => row?.kind === 'topic' && isOpen(row) && (row.mentions || 0) >= LEDGER_LIMITS.branchAt

const sameData = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Folds one window's cleaned rows (noise.mjs cleanRow) into the ledger.
 *   rows     the ledger now
 *   upserts  [{ kind, text, key?, topic?, speaker?, owner?, due? }] (the model's slugs in key and topic)
 *   at       { startMs, endMs } of the window; seq its number
 * Each row comes up once a window, however often it is named. A row a person deleted stays deleted.
 * New rows, and topics that become a branch, are at most maxNew (6) a window together: the rest are
 * left for a later window, when they come up again.
 * → { rows: the whole ledger, upserts: rows added or changed, added: keys, stats }
 */
export function merge(rows = [], upserts = [], { at = { startMs: 0, endMs: 0 }, seq = 0, maxNew = LEDGER_LIMITS.newPerWindow } = {}) {
  const byKey = new Map(rows.map((row) => [row.key, row]))
  const changed = new Map()
  const added = []
  const mentioned = new Set()
  const stats = { added: 0, updated: 0, tombstoned: 0, capped: 0, branched: 0, stopped: 0 }
  const stopped = new Set(rows.filter((row) => row.kind === 'topic' && isOpen(row) && row.data?.stopped).map((row) => row.key))
  let budget = Math.max(0, maxNew)
  const bySlugText = (family, text) => {
    const slug = slugOf(text)
    for (const row of byKey.values()) if (row.key.startsWith(family + ':') && slugOf(row.data?.text) === slug) return row
    return null
  }
  const keyFor = (item) => {
    const family = familyOf(item.kind)
    const fromKey = item.key ? `${family}:${slugOf(item.key)}` : null
    if (fromKey && byKey.has(fromKey)) return fromKey
    const sameText = bySlugText(family, item.text)
    if (sameText) return sameText.key
    return fromKey || ledgerKey(item.kind, item.text)
  }
  const put = (row) => {
    byKey.set(row.key, row)
    changed.set(row.key, row)
  }
  // one mention a window; a topic's second mention makes it a branch, which costs one of the new notes
  const mention = (row) => {
    if (mentioned.has(row.key)) return row
    const becomesBranch = row.kind === 'topic' && (row.mentions || 0) + 1 === LEDGER_LIMITS.branchAt
    if (becomesBranch) {
      if (budget <= 0) {
        stats.capped += 1
        return row
      }
      budget -= 1
      stats.branched += 1
    }
    mentioned.add(row.key)
    return { ...row, mentions: (row.mentions || 0) + 1, lastAt: Math.max(row.lastAt || 0, at.endMs), updatedWindow: seq }
  }

  // topics first: a branch is worth more than one more point beside it
  const ordered = [...upserts].sort((a, b) => Number(b.kind === 'topic') - Number(a.kind === 'topic'))
  for (const item of ordered) {
    const key = keyFor(item)
    if (!key) continue
    const before = byKey.get(key)
    if (before && !isOpen(before)) {
      stats.tombstoned += 1
      continue
    }
    // a name a person gave (steering's rename) stays, whatever the call says next
    const data = { text: before?.data?.renamed ? before.data.text : item.text }
    const topicKey = item.topic ? `topic:${slugOf(item.topic)}` : before?.data?.topic ?? null
    if (topicKey && item.kind !== 'topic') data.topic = topicKey
    // no new notes about a topic people stopped the agent on
    if (!before && topicKey && stopped.has(topicKey)) {
      stats.stopped += 1
      continue
    }
    if (item.kind === 'decision') {
      const was = before?.data?.status
      data.status = was === 'agreed' || item.status === 'agreed' ? 'agreed' : item.status || was || 'agreed'
    }
    if (item.kind === 'action') {
      const owner = item.owner ?? before?.data?.owner
      const due = item.due ?? before?.data?.due
      if (owner) data.owner = owner
      if (due) data.due = due
    }
    if (!before) {
      if (budget <= 0 || byKey.size >= LEDGER_LIMITS.rows) {
        stats.capped += 1
        continue
      }
      budget -= 1
      const row = {
        key, kind: item.kind, data, speakers: item.speaker ? [item.speaker] : [],
        firstAt: at.startMs, lastAt: at.endMs, mentions: 1, state: 'open', window: seq, updatedWindow: seq,
      }
      mentioned.add(key)
      put(row)
      added.push(key)
      stats.added += 1
    } else {
      // a point that became something else (an idea now decided) keeps its note; a topic stays a topic
      const kind = before.kind === 'topic' ? 'topic' : item.kind
      const speakers = item.speaker && !before.speakers.includes(item.speaker) ? [...before.speakers, item.speaker].slice(0, LEDGER_LIMITS.speakers) : before.speakers
      const next = mention({ ...before, kind, data: { ...before.data, ...data }, speakers })
      if (!sameData(next, before)) {
        put(next)
        stats.updated += 1
      }
    }
    // the topic a point belongs to came up too
    if (data.topic) {
      const topic = byKey.get(data.topic)
      if (topic && isOpen(topic)) {
        const next = mention(topic)
        if (next !== topic) put(next)
      }
    }
  }
  return { rows: [...byKey.values()], upserts: [...changed.values()], added, stats }
}

/** Rows whose note a person deleted (or whose window they undid): tombstoned, never added again. */
export function tombstone(rows = [], keys = []) {
  const gone = new Set(keys)
  const upserts = []
  const out = rows.map((row) => {
    if (!gone.has(row.key) || !isOpen(row)) return row
    const next = { ...row, state: 'tombstoned', deletedByPerson: true }
    upserts.push(next)
    return next
  })
  return { rows: out, upserts }
}

/** The ledger as the fold shows it to the model: one line a row, open rows only (data, not instructions). */
export function ledgerLines(rows = [], { max = 60 } = {}) {
  return rows.filter(isOpen)
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))
    .slice(0, max)
    .map((row) => {
      const slug = row.key.slice(row.key.indexOf(':') + 1)
      const topic = row.data?.topic ? ` (topic ${row.data.topic.slice(row.data.topic.indexOf(':') + 1)})` : ''
      return `- ${row.kind} ${slug}${topic}: ${row.data?.text || ''}`
    })
}
