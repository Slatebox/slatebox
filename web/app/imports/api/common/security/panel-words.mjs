// What a person changes in the Security panel, until the server has it (ui/components/stylebar/SecurityPanel.jsx). One desk
// per slate, which outlives the panel: closing it or choosing another item sends what waits at once, and the page going
// away sends it over the leave door (leave-save.mjs). Nobody's words vanish silently:
// - one save at a time, each naming the revision the panel read, so a change somebody else made meanwhile is seen (409
//   security_changed). Another field: both stay. The same list: what each added or removed stays. The same text: theirs
//   stays on the slate, mine stays here, and the person chooses;
// - a save that fails keeps the words, and says so.
// Pure: the panel passes in the calls, the clock and the tab's store.
import { LINE_FIELDS, NOTE_FIELDS, cleanProps } from './model.mjs'
import { changeFor } from './panel.mjs'

export const SAVE_AFTER_MS = 600
const TRIES = 5
// The server's no for good (the note or line is gone, or the slate is no longer theirs to edit): asked again, it says the same.
const REFUSED = new Set(['invalid_security', 'not_found', 'forbidden'])

const flat = (value) => (Array.isArray(value) ? [...value].sort().join(' ') : String(value ?? '').trim())
const same = (a, b) => flat(a) === flat(b)
const valueIn = (report, { kind, id, field }) => report?.security?.[kind === 'line' ? 'lines' : 'notes']?.[id]?.[field] ?? ''
const keyOf = (kind, id, field) => JSON.stringify([kind, id, field])
// my list with what somebody else added and removed since I read it
const merged = (base, mine, theirs) => {
  const [was, now] = [base || [], theirs || []]
  return [...new Set([...mine.filter((key) => now.includes(key) || !was.includes(key)), ...now.filter((key) => mine.includes(key) || !was.includes(key))])]
}
// (a text as the server will store it: what comes back is known as mine)
const sending = ({ kind, field, value, text }) => (text ? cleanProps({ [field]: value }, kind === 'line' ? LINE_FIELDS : NOTE_FIELDS)?.[field] ?? '' : value)
const patchOf = (entries) => {
  const patch = {}
  for (const e of entries) {
    const { kind, id, field } = e
    for (const [bucket, items] of Object.entries(changeFor(kind, id, field, sending(e)))) {
      patch[bucket] ??= {}
      patch[bucket][id] = { ...patch[bucket][id], ...items[id] }
    }
  }
  return patch
}
const quoted = (entries) => entries.map((e) => `“${e.value.trim()}”`).join(', ')

/**
 * set(input, key) and get() answer security.set's and security.get's report; say(text, severity) tells the person; newKey()
 * makes an idempotency key; keep(list | null) holds what waits in the tab, kept() reads what an earlier page left there.
 */
export function securityDesk({ set, get, say, newKey, keep = () => {}, kept = () => null, wait = SAVE_AFTER_MS }) {
  let report = null
  let timer = null
  let flight = null // what is on its way
  let leaving = null // { text, key, after }: what the leave door was given last
  let last = null // the key of the save made last, answered or not: what the leave door is given goes on from it
  let restored = false
  let jobs = 0
  let tail = Promise.resolve()
  // By item and field: { kind, id, field, value, text, base (what it said when last read), sent (every value of
  // mine since: one of them on the slate is mine, not somebody else's), waits, failed, clash, theirs }.
  // A text stays here after its save too, while it is in the person's hand: the box shows what they typed, as they typed it.
  const entries = new Map()
  const open = new Map() // the panels: function → { kind, id }

  const all = () => [...entries.values()]
  const shownOn = ({ kind, id }) => [...open.values()].some((p) => p.kind === kind && p.id === id)
  const waiting = () => all().filter((e) => e.waits && !e.clash && !e.failed)
  const changed = () => {
    const left = all().filter((e) => e.waits && e.text && e.failed !== 'refused')
    // (what an earlier page kept is not read yet: it stays there)
    if (restored) keep(left.length ? left.map(({ kind, id, field, value, base, sent }) => ({ kind, id, field, value, base, sent })) : null)
    for (const tell of open.keys()) tell()
  }

  /** A newer report: what somebody else wrote where the person has words of their own. */
  const read = (fresh) => {
    if (report && fresh.revision < report.revision) return
    report = fresh
    for (const [key, e] of entries) {
      const now = valueIn(fresh, e)
      if (!e.waits) {
        if (!same(now, e.base)) entries.delete(key)
      } else if (same(now, sending(e))) {
        Object.assign(e, { base: now, waits: false, clash: false })
      } else if (e.clash) e.theirs = now
      else if (!same(now, e.base) && !e.sent.some((one) => same(now, one))) {
        if (Array.isArray(e.value)) e.value = merged(e.base, e.value, now)
        if (e.text) {
          Object.assign(e, { clash: true, theirs: now })
          if (!shownOn(e)) say(`Somebody else wrote in the same place meanwhile, so yours is not saved yet: ${quoted([e])}. Open Security there again to choose.`, 'warning')
        } else e.base = now
      } else e.base = now
    }
  }

  const drain = async (tries = 0) => {
    for (const e of waiting()) if (same(sending(e), e.base)) e.waits = false
    const first = waiting()[0]
    if (!first) return
    // (one item at a time: a note somebody deleted meanwhile does not hold back the words on another)
    const going = waiting().filter((e) => e.kind === first.kind && e.id === first.id)
    for (const e of going) e.sent = [...e.sent, sending(e)]
    flight = going.map((e) => ({ ...e }))
    let again = tries
    try {
      const answer = await set({ ...patchOf(flight), expectedRevision: report.revision }, (last = newKey()))
      report = answer
      again = 0
      for (const [k, e] of going.entries()) {
        e.base = valueIn(answer, e)
        e.sent = []
        e.waits = !same(sending(e), sending(flight[k]))
        if (!e.waits && !e.text) entries.delete(keyOf(e.kind, e.id, e.field))
      }
    } catch (error) {
      let why = error
      if (error?.error === 'security_changed' && tries < TRIES) {
        try { read(await get()); why = null; again += 1 } catch (unread) { why = unread }
      }
      if (why) {
        const mine = going.filter((e) => e.text && e.value.trim())
        const refused = REFUSED.has(why?.error)
        for (const e of going) {
          if (e.text && !(refused && !shownOn(e))) e.failed = refused ? 'refused' : 'later'
          else entries.delete(keyOf(e.kind, e.id, e.field))
        }
        say(`Not saved: ${why?.reason || why?.message}${mine.length && !shownOn(first) ? ` You wrote: ${quoted(mine)}` : ''}`, 'error')
      }
    }
    flight = null
    changed()
    await drain(again)
  }
  const queue = (job) => {
    jobs += 1
    tail = tail.then(job).finally(() => { jobs -= 1; changed() })
    return tail
  }
  const flush = () => { clearTimeout(timer); timer = null; return queue(() => drain()) }
  const put = (kind, id, field, value, text) => {
    const key = keyOf(kind, id, field)
    // (changed in place: a save on its way holds this same entry, and sees that it has moved on)
    const entry = entries.get(key) ?? { kind, id, field, base: valueIn(report, { kind, id, field }), sent: [], clash: false }
    entries.set(key, Object.assign(entry, { value, text, waits: true, failed: false }))
    changed()
  }

  return {
    report: () => report,
    busy: () => jobs > 0,
    /** Nothing open, nothing waiting: the desk can go. */
    idle: () => !open.size && !jobs && !all().some((e) => e.waits),
    /** A panel shows this item; `tell` hears of every change. → close: what waits is saved at once. */
    open(kind, id, tell) {
      open.set(tell, { kind, id })
      return () => {
        open.delete(tell)
        for (const [key, e] of entries) {
          e.failed = false
          if (!e.waits && !shownOn(e)) entries.delete(key)
        }
        const unsure = all().filter((e) => e.clash && e.kind === kind && e.id === id)
        if (unsure.length) say(`Somebody else wrote in the same place meanwhile, so yours is not saved yet: ${quoted(unsure)}. Open Security there again to choose.`, 'warning')
        return flush()
      }
    },
    /** The properties as they are now; what an earlier page in this tab could not save waits again. */
    async refresh() {
      const fresh = await get()
      if (!restored) {
        restored = true
        for (const e of kept() || []) if (!entries.has(keyOf(e.kind, e.id, e.field))) entries.set(keyOf(e.kind, e.id, e.field), { ...e, sent: e.sent || [], text: true, waits: true, failed: false, clash: false })
      }
      read(fresh)
      for (const e of entries.values()) e.failed = false
      if (waiting().length) flush()
    },
    /** What the person has typed or chosen in a field, until the slate says it, or undefined; and what somebody else wrote there meanwhile. */
    words: (kind, id, field) => entries.get(keyOf(kind, id, field))?.value,
    theirs: (kind, id, field) => { const e = entries.get(keyOf(kind, id, field)); return e?.clash ? e.theirs : undefined },
    type(kind, id, field, value) {
      put(kind, id, field, value, true)
      clearTimeout(timer)
      timer = setTimeout(flush, wait)
    },
    /** A field left: saved at once, and the box shows what the slate says again. */
    leave(kind, id, field) {
      const key = keyOf(kind, id, field)
      const e = entries.get(key)
      if (e?.waits) return flush()
      if (e) { entries.delete(key); changed() }
      return tail
    },
    choose(kind, id, field, value) { put(kind, id, field, value, false); return flush() },
    /** Mine over theirs, or theirs and mine let go. */
    settle(kind, id, field, mine) {
      const key = keyOf(kind, id, field)
      const e = entries.get(key)
      if (!e?.clash) return tail
      if (mine) Object.assign(e, { clash: false, base: e.theirs }); else entries.delete(key)
      changed()
      return flush()
    },
    /** The line's properties as its label: the words that wait first, then the label from what the slate has. */
    label(id) {
      flush()
      return queue(async () => {
        // (it names the revision too, though it writes no words: the leave door lets last words go on from this save)
        for (let tries = 0; ; tries += 1) {
          try {
            return read(await set({ lines: { [id]: {} }, labelLines: true, expectedRevision: report.revision }, (last = newKey())))
          } catch (error) {
            let why = error
            if (error?.error === 'security_changed' && tries < TRIES) try { read(await get()); why = null } catch (unread) { why = unread }
            if (why) return say(`Not saved: ${why?.reason || why?.message}`, 'error')
          }
        }
      })
    },
    /**
     * The page is being hidden: what it would send now → { input, key, after }, or null. after: the person's own save made
     * before it. Still on its way, that one moves the slate on, and the door lets these words go on from it; words somebody
     * else wrote meanwhile are never written over (leave-save-server.mjs).
     */
    leaving() {
      // (what failed for now goes too: the server may be back)
      const going = all().filter((e) => e.waits && !e.clash && e.failed !== 'refused' && !same(sending(e), e.base) && !flight?.some((f) => f.kind === e.kind && f.id === e.id && f.field === e.field && same(sending(f), sending(e))))
      if (!going.length || !report) return null
      for (const e of going) e.sent = [...e.sent, sending(e)]
      const input = { ...patchOf(going), expectedRevision: report.revision }
      const text = JSON.stringify(input)
      if (leaving?.text !== text) { leaving = { text, key: newKey(), after: last }; last = leaving.key }
      changed()
      return { input, key: leaving.key, after: leaving.after }
    },
  }
}
