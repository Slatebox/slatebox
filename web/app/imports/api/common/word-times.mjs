// When a note's words were written, and what their writer had read by then: so that a save that arrives late never puts older words
// over newer ones (server/common/late-words.mjs weighs it, client/saveSlateLite.js says it). A clock can't tell who read whom, and
// the clocks of two computers differ. So each writing goes by its writer's name in the live room and that room's own count for it,
// and says the last of every other writer that was on the page. Pure, for both sides.
const MOST = 12
const isWhole = (n) => Number.isSafeInteger(n) && n >= 0
export const isStamp = (one) => Array.isArray(one) && one.length === 2 && one.every(isWhole)

/** A short name for some words, the same on every page. */
export function printOf(words) {
  const text = String(words ?? '')
  let [a, b] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i += 1) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}

/** What one page heard of others' words: note → writer → the last time. */
export function followWords() {
  const [notes, all, own] = [new Map(), new Map(), new Map()]
  const wrote = new Map() // note -> [the last words this page's person gave it, when]
  let ownAll = false // (the last to write the whole slate, by an undo, was this page)
  const hear = (map, writer, time) => { if (isWhole(writer) && isWhole(time) && !(map.get(writer) >= time)) map.set(writer, time) }
  const hearOf = (id, writer, time) => { if (!notes.has(id)) notes.set(id, new Map()); hear(notes.get(id), writer, time) }
  return {
    drew(pkg, mine) {
      for (const { type, data, clientID, timestamp } of Array.isArray(pkg) ? pkg : [pkg]) {
        if (type === 'onSlateReplaced') { own.clear(); ownAll = Boolean(mine); if (!mine) hear(all, clientID, timestamp) }
        // (their own undo of them: they are no loss. A whole slate that says nothing of what it changed is no undo)
        if (type === 'onSlateReplaced' && mine) for (const { id, keys = [] } of data?.did?.changed ?? []) if (keys.includes('text')) wrote.delete(id)
        if (type !== 'onNodeTextChanged' || typeof data?.id !== 'string' || data.text === undefined) continue
        own.set(data.id, Boolean(mine))
        if (mine) { wrote.set(data.id, [String(data.text ?? ''), Date.now()]); continue }
        hearOf(data.id, clientID, timestamp)
      }
    },
    /** Words a save of this page brought: known here, also once the page is in its room under another name. */
    saved: (id, [time, writer]) => hearOf(id, writer, time),
    /** The last words this page's person gave this note (`within` so many ms), whatever stands there now. */
    wrote: (id, within = Infinity) => { const [text, at] = wrote.get(id) ?? []; return Date.now() - at <= within ? text : undefined },
    /** They gave it these again (the app's own step, not typed). */
    gave: (id, text) => { wrote.set(id, [text, Date.now()]) },
    /** Whether the last words on this note were written here. */
    ownLast: (id) => own.get(id) ?? ownAll,
    heard(id) {
      const both = new Map(all)
      notes.get(id)?.forEach((time, writer) => hear(both, writer, time))
      return latest([...both])
    },
  }
}
const latest = (pairs) => pairs.sort((a, b) => b[1] - a[1]).slice(0, MOST)

/**
 * What a save says of the words of one note, as it can be read: { at: [time, writer], heard: [[writer, time]], over, second, stays, unseen }, or null.
 * second: not from the writer's own page, so `heard` is what that page had, and no ground to leave a teammate's words out later.
 * stays: the page has seen that these are the words every page shows, over the stored ones it names in `over`.
 * unseen: the stored words it names in `over` were never on this page: the server only said that it has them.
 */
export function readTimes(said) {
  if (!said || !isStamp(said.at) || !Array.isArray(said.heard) || said.heard.length > MOST || !said.heard.every(isStamp)) return null
  return { at: said.at, heard: said.heard, over: typeof said.over === 'string' && said.over.length < 60 ? said.over : null, second: said.second === true, stays: said.stays === true, unseen: said.unseen === true }
}
/** Whether whoever wrote these words had read those (their own earlier ones among them). */
export const hadRead = ({ at, heard }, [time, writer]) => (at[1] === writer ? at[0] >= time : heard.some(([who, when]) => who === writer && when >= time))
/** What the words known to one writer and to the one they read are together. */
export function together(heard, more) {
  const all = new Map(heard)
  for (const [writer, time] of more) if (!(all.get(writer) >= time)) all.set(writer, time)
  return latest([...all])
}
