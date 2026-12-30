// The words of a note go by who had read whom, not by whose save arrived last (server/methods/native-slate-save.mjs). Pure.
//
// A page's save may reach the server after a teammate's who had its words before them and wrote over them. By arrival the older
// words would be stored last, while every page shows the newer ones. So a save says of the words it changes when they were written
// and what their writer had read by then (common/word-times.mjs), and the slate remembers that with the save (recentTouches
// `words`). Older is only what the writer of the stored words had read: that is left out, and the rest of the save is taken.
//
// Where two wrote without reading each other, no time can tell whose words are meant to stay: the save is taken as ever, and it
// is answered with the words it replaced (`apart`), so that the page can offer them. What a writer had read, only their own page
// can say. Where a teammate's page saves their words first, along with a change of its own (`second`), nobody is told yet: the slate
// keeps the words that were replaced (`lost`), and the writer's own save is answered with them, if they had not read them. They are
// sealed with the server's key, for a time (imports/api/common/touches.mjs); a server with no key keeps none.
// Words nobody says anything of (an agent's, an earlier version put back, a page with no live room or of an earlier release) are
// taken as they come.
import { loadMasterKey, open, seal } from '../metering/vault.mjs'
import { wroteWords } from '../slate-save-core.mjs'
import { stillKept } from '../../imports/api/common/touches.mjs'
import { readPath } from '../../imports/api/common/slate-save-patch.mjs'
import { hadRead, isStamp, printOf, readTimes, together } from '../../imports/api/common/word-times.mjs'

const TEXT = 'options.text'
const WORDS = [TEXT, `${TEXT}Lines`]
// What the slate remembers stays small: of so many notes in one save, and so many letters of what they replaced.
const PASSED_MOST = 50 // (as many as a person's answer takes, and as many as are kept together: slate-versions/core.mjs)
const [NOTES_MOST, TEXT_MOST, TEXTS_MOST] = [64, 2000, 8000]
const ownerOf = (slate) => ({ ownerType: 'slate', ownerId: String(slate?._id ?? ''), provider: 'words' })
const textOf = (note) => readPath(note, TEXT)[1] ?? ''

// What is known of the words a note has as stored: { at, heard, second, lost }, or null where the last save that changed them said nothing.
function known(touches, id) {
  for (let i = touches.length - 1; i >= 0; i -= 1) {
    const { words = [] } = touches[i]
    const said = words.find((one) => one.id === id)
    if (said) { const times = readTimes(said); return times && { ...times, lost: said.lost ?? null } }
    if (wroteWords(touches[i], id) !== false) return null
  }
  return null
}

// Whether the slate remembers newer words of this very writer in that note, stored, replaced or read by whoever wrote after them: these
// are then their older ones, whatever the live room shows while its writer's page is away from it.
const saidNewer = (touches, id, [time, writer]) => touches.some(({ words = [] }) => words.some((one) => {
  const times = one.id === id && readTimes(one)
  return times && [times.at, ...(isStamp(one.lost?.at) ? [one.lost.at] : []), ...times.heard.map(([who, when]) => [when, who])].some(([when, who]) => who === writer && when > time)
}))

// What their writer's own save said of these words, where it came before a teammate's page said them once more: what they had read by then,
// which only that save knew.
const saidSelf = (touches, id, [time, writer]) => readTimes(touches.flatMap(({ words = [] }) => words).findLast((one) => one.id === id && !one.second && one.at?.[0] === time && one.at?.[1] === writer))
const knownOf = (touches, id) => {
  const last = known(touches, id), self = last?.second ? saidSelf(touches, id, last.at) : null
  return self ? { ...last, heard: together(last.heard, self.heard), self: true } : last
}
/**
 * Whether the words the slate holds in this note came after these (`at`: the live room's writing of the words a page shows): their
 * writer had read them. The room missed the newer ones, and has nobody left to say them.
 */
export function wroteAfter(current, id, at) {
  if (!isStamp(at)) return false
  const theirs = knownOf(current?.recentTouches ?? [], id)
  return Boolean(theirs) && !theirs.at.every((part, i) => part === at[i]) && hadRead(theirs, at)
}
/** Whether whoever wrote the words a save says (`said`: its request.wordsAt) had read the ones the slate holds there. `path`: one of theirs. */
export function readStored(current, id, said, path = TEXT) {
  const mine = WORDS.includes(path) && said && typeof said === 'object' && Object.hasOwn(said, id) ? readTimes(said[id]) : null
  const theirs = mine && known(current?.recentTouches ?? [], id)
  return Boolean(theirs) && hadRead(mine, theirs.at)
}

/**
 * `said`: the save's request.wordsAt, by note. → { patch: without the older words, left: [{ id, path, value }] the stored ones instead (as
 * text), apart: [{ id, words, at, only? }] what it replaces unread (only: 'shown', to be told only where every page shows them;
 * 'save', nobody is to be told: their writer's own save has still to say), words: what the slate remembers of those it takes,
 * passed: [id] of the notes where words that this page only passes on go over stored ones unread: no page may be left to say so }.
 * `now`: the server's time.
 */
export function weighWords(current, patch, said, now = Date.now()) {
  const none = { patch, left: [], apart: [], words: [], passed: [] }
  if (!patch || !said || typeof said !== 'object') return none
  const stored = new Map((current?.nodes ?? []).map((note) => [note?.options?.id, note]))
  const [left, apart, words, passed] = [[], [], [], []]
  const master = loadMasterKey(), owner = ownerOf(current)
  const wordsIn = ({ sealed }) => { try { return open({ master, owner, cipher: sealed }) } catch { return null /* (the server has another key by now) */ } }
  let room = TEXTS_MOST
  const changed = patch.changed.flatMap((one) => {
    const { id, paths, note } = one
    const mine = paths.includes(TEXT) && Object.hasOwn(said, id) && stored.has(id) ? readTimes(said[id]) : null
    if (!mine) return [one]
    const theirs = knownOf(current.recentTouches ?? [], id), is = textOf(stored.get(id))
    if (theirs && !stillKept(theirs.lost, now)) theirs.lost = null
    const same = theirs && theirs.at.every((part, i) => part === mine.at[i])
    const names = mine.over === printOf(is), over = names && !mine.unseen
    if (theirs && !same && ((mine.stays && saidNewer(current.recentTouches ?? [], id, mine.at)) || (!(mine.stays && names) && hadRead(theirs, mine.at)))) {
      for (const path of WORDS) if (paths.includes(path)) left.push({ id, path, value: JSON.stringify(readPath(stored.get(id), path)[1] ?? null) })
      const rest = paths.filter((path) => !WORDS.includes(path))
      return rest.length ? [{ ...one, paths: rest }] : []
    }
    // (`over`: typed over these very words, which came with the slate: read, unless somebody went back to them since)
    const replaces = is !== textOf(note)
    const heardThem = !theirs || same || hadRead(mine, theirs.at), read = heardThem || over
    let lost = same && mine.second ? theirs.lost : null
    if (mine.second) {
      if (!same && theirs && replaces) {
        if (!heardThem && passed.length < PASSED_MOST) passed.push(id)
        if (master && is.length <= Math.min(TEXT_MOST, room)) { lost = { at: theirs.at, since: now, sealed: seal({ master, owner, plaintext: is }) }; room -= is.length }
      }
    } else if (same) {
      const was = theirs.lost && !hadRead(mine, theirs.lost.at) ? wordsIn(theirs.lost) : null
      if (was && (mine.unseen || mine.over !== printOf(was))) apart.push({ id, words: was, at: theirs.lost.at })
    } else if (!heardThem && replaces) apart.push({ id, words: is, at: theirs.at, ...(theirs.second && !theirs.self ? { only: 'save' } : over && { only: 'shown' }) })
    const second = mine.second && !(same && !theirs.second)
    const heard = mine.second ? [] : theirs && read ? together(mine.heard, [...theirs.heard, [theirs.at[1], theirs.at[0]]]) : mine.heard
    words.push({ id, at: mine.at, heard: same ? together(heard, theirs.heard) : heard, ...(second && { second }), ...(second && lost && { lost }) })
    return [one]
  })
  return { patch: left.length ? { ...patch, changed } : patch, left, apart, words: words.length > NOTES_MOST ? [] : words, passed }
}
