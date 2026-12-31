// When each property of a note was last changed, by the stamps the live room gives its messages ([time, the page's number]).
// A page that has an earlier version put back tells the room its whole slate, and that takes the place of every message there.
// Several pages may do so at once, each with something older of somebody else's: by the stamps they all end on the same.
//
// MIT, runs without Meteor (scripts/restore-told.test.mjs).
//
// What a person did before they knew of a version that replaces it is taken back: half a stamp later, so newer than just that
// and older than all that anyone did after it, with the number of the version whose value stands there instead.
export const EVERYTHING = '*'
export const newer = (one, than) => {
  if (!one || !than) return Boolean(one)
  const at = [0, 1, 2].find((part) => (one[part] ?? 0) !== (than[part] ?? 0))
  return at !== undefined && (one[at] ?? 0) > (than[at] ?? 0)
}
/** Whether that stamp is of something taken back. */
export const takenBack = (stamp) => !Number.isInteger(stamp[0])
/**
 * Whether it is of a change that came from the server, not from the room: an agent's edit, or its undo (heard-changes.mjs gives it the
 * page's own time and nobody's number). It was stored before any page heard of it, so a version read since then has it or has replaced
 * it. Its time says nothing beside a version's mark, which only knows how far the room had gone: agents say nothing there.
 */
export const fromServer = (stamp) => stamp[1] === 0
const latest = (one, other) => (newer(one, other) ? one : other ?? null)

/** What a message says of stamps (`at`): note(id, path), there(id): that it is there or gone, setting(key). null: nothing. */
export const stampsOf = (at) => ({
  note: (id, path) => latest(at?.notes?.[id]?.[path], latest(at?.notes?.[id]?.[EVERYTHING], at?.all)),
  there: (id) => latest(at?.notes?.[id]?.[EVERYTHING], at?.all),
  setting: (key) => latest(at?.settings?.[key], latest(at?.settings?.[EVERYTHING], at?.all)),
})

/** Whether something with that stamp was said after a version was put back, by its mark { all, seen } (slateboxjs collabRoom.ts beforeRestore). */
export const saidSince = ([time], mark) => (Number.isFinite(mark?.seen) ? time > mark.seen : time >= (mark?.all ?? Infinity))
/** Whether what has that stamp stands on the version with that mark: it was done after it, or taken back on it or a later one. */
export const standsOver = (stamp, mark) => saidSince(stamp, mark) && (!takenBack(stamp) || (stamp[2] ?? 0) >= (mark?.all ?? 0))
/**
 * Of `at`, what stands on the version that changed it last (`mark`: { note(id, path), setting(key) }; null: none did, all of it holds).
 */
export function changedSince(at, mark) {
  const only = (map, of) => Object.fromEntries(Object.entries(map ?? {}).filter(([key, stamp]) => { const one = of(key); return one === null || standsOver(stamp, one) }))
  return { notes: Object.fromEntries(Object.entries(at.notes ?? {}).map(([id, map]) => [id, only(map, (path) => mark.note(id, path))])), settings: only(at.settings, mark.setting) }
}

/** Of a page's own changes (`own`, its number in the room) those taken back on a version, as `at` says it. Null: none. */
export function takenBackBy(at, own) {
  const only = (map) => Object.fromEntries(Object.entries(map ?? {}).filter(([, stamp]) => stamp[1] === own && takenBack(stamp)))
  const notes = Object.fromEntries(Object.entries(at?.notes ?? {}).map(([id, map]) => [id, only(map)]).filter(([, map]) => Object.keys(map).length))
  const settings = only(at?.settings)
  return Object.keys(notes).length || Object.keys(settings).length ? { notes, settings } : null
}

export function followStamps() {
  // property -> { stamp, count }: `count` is where the page stood when it drew that (heard-changes.mjs now)
  const notes = new Map()
  const settings = {}
  const whole = {}
  let crossed = 0 // when an older change was last drawn over a newer one
  let time = 1 // how often its room was away, for what was said then (`away`)
  // (told again of the same, it is no later than it was)
  let old = false // whether a save up to `sent` said what is told otherwise now
  const put = (map, key, stamp, count, sent) => { if (!newer(stamp, map[key]?.stamp)) return; if (map[key]?.count <= sent) old = true; map[key] = { stamp, count } }
  const noteOf = (id) => { if (!notes.has(id)) notes.set(id, {}); return notes.get(id) }
  const plain = (map) => Object.fromEntries(Object.entries(map).map(([key, one]) => [key, one.stamp]))
  const at = () => ({ notes: Object.fromEntries([...notes].map(([id, map]) => [id, plain(map)])), settings: plain(settings), ...(whole.all && { all: whole.all.stamp }) })
  return {
    /**
     * A change was drawn. `names`: heard-changes.mjs saidBy; null: it doesn't say. Two that cross on their way are drawn as
     * they come, so the one drawn last may be the older: it is what the page shows.
     */
    said(names, stamp, count, away = false) {
      if (!away) time += 1
      const one = { stamp, count, away: away ? time : 0 }
      if (!names) { notes.clear(); for (const key of Object.keys(settings)) delete settings[key]; whole.all = one; return }
      for (const [id, paths] of names.notes) {
        const map = noteOf(id)
        if (paths.some((path) => newer(map[path]?.stamp, stamp))) crossed = count
        if (paths.includes(EVERYTHING)) for (const path of Object.keys(map)) delete map[path]
        // (`over`: the newer one it was drawn over)
        for (const path of paths) { const top = map[path]?.over ?? map[path]?.stamp; map[path] = newer(top, stamp) ? { ...one, over: top } : one }
      }
      for (const key of names.settings) settings[key] = one
    },
    /**
     * An own step that tells the whole slate, while the room is away: the engine tells it with all this page did since then, as one
     * (slateboxjs src/core/collabRoom.ts), so to the others all of that has its stamp. Here as well, or taking it back would be older than it.
     */
    together(stamp) {
      for (const map of [...notes.values(), settings]) for (const [key, one] of Object.entries(map)) if (one.away === time && one.stamp[1] === stamp[1] && newer(stamp, one.stamp)) map[key] = { ...one, stamp }
    },
    /** ... a teammate's whole slate, with its own stamps. Answers whether a save of this page's (up to `sent`) said something older of it. */
    told(theirs, count, sent = 0) {
      old = false
      time += 1
      for (const [id, map] of Object.entries(theirs.notes ?? {})) for (const [path, stamp] of Object.entries(map)) put(noteOf(id), path, stamp, count, sent)
      for (const [key, stamp] of Object.entries(theirs.settings ?? {})) put(settings, key, stamp, count, sent)
      if (theirs.all) put(whole, 'all', theirs.all, count, sent)
      return old
    },
    at,
    /** The stamp of the newest word of it, where an older one was drawn over that (`said`); undefined where the newest is what was drawn. */
    over: (id, path) => notes.get(id)?.[path]?.over,
    /**
     * A version was drawn over these notes and settings (null: all). What this page's person changed there up to `count` is over,
     * and what the room had said of it as the drawing began (`begun`). What this page itself (`own`, its number in the room)
     * had said since the version goes on standing there for others, so it is taken back. `of(id, key)`: the mark of the
     * version that changed it last.
     * Answers whether there is any, or whether an older change was drawn over a newer one meanwhile: what came while the version
     * was drawn has waited for it. The others show the newer one, so telling them brings it back here (saveSlateLite.js).
     * Or whether this page has something of its own that the version left alone and that may not have been stored by then
     * (`stored`: up to which count it was): someone who may only read has the slate as it was stored, and nobody else tells them.
     */
    restored(count, ids, keys, own, of, stored = Infinity, begun = count) {
      let any = crossed > count
      const over = (map, key, id = null) => {
        const { stamp, count: when, away } = map[key]
        const mark = of(id, key)
        if (fromServer(stamp) && when <= begun) { delete map[key]; return }
        if (when > (stamp[1] === own && !takenBack(stamp) ? count : begun) || (standsOver(stamp, mark) && (stamp[1] !== own || takenBack(stamp)))) return
        const later = away || saidSince(stamp, mark)
        // (without names nobody knows whether this version changed it: it is as it was read, and those who know say so)
        if (takenBack(stamp) && !keys) { delete map[key]; return }
        // (where nobody knows how far the room had gone, what this page's person said may still come to the others, and be drawn there)
        if (!later && (stamp[1] !== own || takenBack(stamp) || Number.isFinite(mark?.seen))) { delete map[key]; return }
        map[key] = { stamp: [Math.floor(stamp[0]) + 0.5, stamp[1], mark?.all ?? 0], count: when }
        if (stamp[1] === own) any = true
      }
      for (const [id, map] of notes) if (!ids || ids.has(id)) { Object.keys(map).forEach((path) => over(map, path, id)); if (!Object.keys(map).length) notes.delete(id) }
      for (const key of Object.keys(settings)) if (!keys || keys.includes(key) || key === EVERYTHING) over(settings, key)
      if (whole.all) over(whole, 'all')
      const waits = (map) => Object.values(map).some(({ stamp, count: when }) => when > stored && when <= count && stamp[1] === own && Number.isInteger(stamp[0]))
      return any || waits(settings) || waits(whole) || [...notes.values()].some(waits)
    },
  }
}
