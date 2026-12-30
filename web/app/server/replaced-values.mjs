// The values an agent's edit, or a Keep, replaced on a slate, as fingerprints on its run's record. The live room is not told of
// runs, so it still holds what people had put there before, and lays that over the slate for whoever opens it next. By these a
// page that opened learns which of what the room drew is out of date (slates.open `roomSays`), and a save made before it knows
// leaves those out (native-slate-save.mjs). Values are compared, never clocks. A fingerprint is keyed per slate with the
// server's own key and never leaves the server; with no key, or another one, nothing matches.
import { createHmac, hkdfSync } from 'node:crypto'
import { wroteWords } from './slate-save-core.mjs'
import { propertiesOf, shortOf } from '../imports/api/common/slate-save-patch.mjs'
import { CHECKED, checkedName, checkedOf, ROOM_LIMITS } from '../imports/api/common/room-check.mjs'
import { wroteAfter } from './common/late-words.mjs'
import { protectedOptions } from '../imports/api/common/protected-options.mjs'
import { nears, withoutLinesTo } from '../imports/api/common/undone-notes.mjs'

const RUNS_READ = 200
const MOST_KEPT = 20000
// How many of the slate's last saves are asked whether a word came with one of them, and how many values one save names there.
const SAVES_READ = 64
const MOST_STORED = 300

// The same text for the same value, whatever order its keys came in.
const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
}
const isText = (value, most) => typeof value === 'string' && value.length > 0 && value.length <= most

/** The newest runs that replaced something on these notes, by their own index (indexes/slate-api.mjs). */
export const runsThatReplaced = (shareId, ids) => [
  { $match: { slateShareId: shareId, 'replaced.id': { $in: ids } } },
  { $sort: { createdAt: -1 } },
  { $limit: RUNS_READ },
  { $project: { revision: 1, replaced: { $filter: { input: '$replaced', as: 'one', cond: { $in: ['$$one.id', ids] } } } } },
]

/** `runs`: the raw collection of run records. `savesAfter(slateId, revision)`: the log's rows of the saves since, with their `stored`. */
export function createReplacedValues({ masterKey = null, runs = null, savesAfter = async () => [] } = {}) {
  const keys = new Map()
  const keyFor = (slateId) => {
    if (!keys.has(slateId)) {
      if (keys.size > 500) keys.clear()
      keys.set(slateId, Buffer.from(hkdfSync('sha256', masterKey, Buffer.from('slatebox-replaced'), Buffer.from(String(slateId)), 32)))
    }
    return keys.get(slateId)
  }
  // `text`: the value as propertiesOf has it
  const print = (slateId, id, path, text) => createHmac('sha256', keyFor(slateId)).update(JSON.stringify([id, path, sorted(JSON.parse(text))])).digest().subarray(0, 16).toString('base64url')

  // (short: enough to know a value again, too little to find out what it was; a server with no key has one for each slate)
  const shortPrint = (slateId, id, path, text) => createHmac('sha256', masterKey ? keyFor(slateId) : String(slateId)).update(JSON.stringify(['stored', id, path, sorted(JSON.parse(text))])).digest().subarray(0, 6).toString('base64url')
  /**
   * What the event log keeps of a page's save, on the server only: how far its live room had gone (`at`, saveSlateLite.js roomTimeOf) and which
   * values it wrote, as fingerprints. `properties`: [[id, path | '*']] (slate-save-core.mjs). A page that heard a word in the room learns by it
   * that the word has come to the slate (answer `came`).
   */
  function storedOf(slateId, at, properties, nodes) {
    const paths = new Map()
    for (const [id, path] of properties) paths.set(id, (paths.get(id) ?? new Set()).add(checkedName(path)))
    const values = []
    for (const note of nodes) {
      const wrote = paths.get(note?.options?.id)
      if (wrote) for (const [path, text] of Object.entries(checkedOf(propertiesOf(note)))) if ((wrote.has('*') || wrote.has(path)) && text !== 'null') values.push([note.options.id, path, text])
      // (a save of that many is a slate drawn or brought in as a whole: its pages keep what they heard)
      if (values.length > MOST_STORED) return null
    }
    return values.length ? { at, values: values.map(([id, path, text]) => `${id} ${path} ${shortPrint(slateId, id, path, text)}`) } : null
  }
  /**
   * Whether what a page heard of this value (`heard`: the room's time of it) has been in the slate since: a save made with that in its room wrote
   * the very same, or the words there now hold all of it and more (typed on). Until then what is stored may be the older of the two.
   */
  const cameWith = (saves, slate, now) => ({ id, path, value, heard }) => {
    if (!Number.isFinite(heard) || now === undefined) return false
    const name = `${id} ${path} `
    const later = saves.filter(({ stored }) => stored?.at >= Math.floor(heard)).flatMap(({ stored }) => stored.values.filter((one) => one.startsWith(name)))
    if (!later.length) return false
    if (later.includes(name + shortPrint(slate._id, id, path, value))) return true
    const [said, words] = path === 'options.text' ? [JSON.parse(value), JSON.parse(now)] : []
    return typeof said === 'string' && typeof words === 'string' && said.trim() !== '' && words.includes(said)
  }

  /** What a run's record keeps of the notes it changed: { replaced: [{ id, was: ['options.text <fingerprint>'] }] }, or {}. */
  function of(slateId, before, after) {
    if (!masterKey) return {}
    const now = new Map((after ?? []).map((note) => [note?.options?.id, note]))
    const replaced = []
    let left = MOST_KEPT
    for (const note of before ?? []) {
      const id = note?.options?.id
      const next = typeof id === 'string' && now.get(id)
      if (!next || next === note) continue
      const is = checkedOf(propertiesOf(next))
      const was = Object.entries(checkedOf(propertiesOf(note))).filter(([path, text]) => text !== 'null' && !same(text, is[path] ?? 'null'))
        .slice(0, left).map(([path, text]) => `${path} ${print(slateId, id, path, text)}`)
      left -= was.length
      if (was.length) replaced.push({ id, was })
      if (left <= 0) break
    }
    return replaced.length ? { replaced } : {}
  }

  /** Of `values` ([{ id, path, value }], value as text), those a run on this slate replaced: the newest runs that changed these notes. `by`: their revisions. */
  async function among({ _id, shareId }, values) {
    if (!masterKey || !values.length) return []
    const ids = [...new Set(values.map((one) => one.id))]
    const found = await runs.aggregate(runsThatReplaced(shareId, ids)).toArray()
    const gone = new Map()
    for (const { revision, replaced } of found) for (const { id, was } of replaced) for (const one of was) gone.set(`${id} ${one}`, [...gone.get(`${id} ${one}`) ?? [], revision])
    return gone.size ? values.flatMap(({ id, path, value }) => { const by = gone.get(`${id} ${path} ${print(_id, id, path, value)}`); return by ? [{ id, path, value, by }] : [] }) : []
  }

  /** What a page asks as it opens: `roomSays`, the values it shows that differ from what it loaded. Answers the stored ones to show instead. */
  async function storedInstead(slate, roomSays, gone = null) {
    const stored = valuesIn(slate)
    const asked = askedOf(roomSays), old = gone ?? await among(slate, asked)
    // (and words whose newer ones the room never had: their writer's line to it was down, and a page has no other way to know)
    const missed = asked.filter((one) => one.path === 'options.text' && wroteAfter(slate, one.id, one.at) && !old.some(({ id, path }) => id === one.id && path === one.path))
    return [...old, ...missed].flatMap(({ id, path, value }) => {
      if (!stored.has(id)) return []
      const now = stored.get(id)[path] ?? 'null'
      return same(now, value) ? [] : [{ id, path, value: now }]
    })
  }
  /** What slates.open answers such a page. `since`: an agent's edit came to it late (client/keepNewer.mjs), then with what is stored `now` of each value asked about, and the revisions of the runs that replaced it (`by`); left out with no key to know the replaced ones by. */
  // `mayEdit`: they may edit the slate; `came` is said to nobody else.
  async function answer(slate, roomSays, since = false, { mayEdit = false } = {}) {
    const heard = mayEdit && Array.isArray(roomSays) && roomSays.some((one) => Number.isFinite(one?.heard))
    if (!since || !(masterKey || heard)) return { stored: await storedInstead(slate, roomSays) }
    const [nodes, asked] = [valuesIn(slate), askedOf(roomSays)]
    const [gone, saves] = await Promise.all([among(slate, asked), heard ? savesAfter(slate._id, (slate.revision ?? 0) - SAVES_READ) : []])
    const by = new Map(gone.map((one) => [`${one.id} ${one.path}`, one.by]))
    return { stored: await storedInstead(slate, roomSays, gone), now: asked.map((one) => { const { id, path } = one; const now = nodes.get(id)?.[path]; return { id, path, value: now ?? 'null', ...(by.has(`${id} ${path}`) && { by: by.get(`${id} ${path}`) }), ...(heard && cameWith(saves, slate, now)(one) && { came: true }) } }) }
  }
  return { of, among, storedInstead, storedOf, answer }
}

const askedOf = (roomSays) => (!Array.isArray(roomSays) || roomSays.length > ROOM_LIMITS.values ? []
  : roomSays.filter((one) => isText(one?.id, 200) && isText(one.path, 100) && CHECKED.test(one.path) && isText(one.value, ROOM_LIMITS.chars) && readable(one.value)))
const valuesIn = (slate) => new Map((slate.nodes ?? []).map((note) => [note?.options?.id, checkedOf(propertiesOf(note))]))

function readable(text) { try { JSON.parse(text); return true } catch { return false } }
const same = (a, b) => a === b || JSON.stringify(sorted(JSON.parse(a))) === JSON.stringify(sorted(JSON.parse(b)))

const PLACE = ['options.xPos', 'options.yPos']
/**
 * What others changed on the page of a patch (`patch.where`, own-words.mjs onlyWhere), against the slate as stored now
 * (`current`): it goes only where the slate still holds one of the values it was changed from; anything else came after, and
 * stays. Where the slate holds nothing, or the page was away (`unnamed`), it goes only if none of the slate's last saves
 * (slate-save-core.mjs TOUCH_WINDOW, 64) named it, or this person's own save was the last that did. A place goes or stays as one. A note someone added goes only where the slate has none and
 * none of those saves named it: one deleted longer ago comes back, as it did before. `without(one)` is the patch, or a part
 * of it, less the rest, and `stood` that rest, with what the slate holds: [{ id, path, value }], each once and with no more
 * than STOOD_MOST characters of values: past that { id, path, cut: true }, and the page reads the slate for them. An undo of this person's own (`own`,
 * slate-save-patch.mjs ownWhere) goes only over what they had put there, whoever's save named it. A note such an undo takes
 * away (undone-notes.mjs undoneWhere) goes, unless somebody else's save since has made it say something they had not seen: then it
 * stays, whole. `by`: this person, as the slate's last saves name them (slate-save-core.mjs nameOwner). `hadReadWords(id, path)`: whether they had
 * read the words the slate holds in a note (common/late-words.mjs readStored): the same words sent once more (`again`) go over those too.
 */
export const STOOD_MOST = 200000
export function whereStands(patch, current, by = null, waited = false, hadReadWords = () => false) {
  const stood = []
  let said = 0
  const say = (id, path, value) => {
    const size = value.length + path.length + (id?.length ?? 0)
    if (said + size > STOOD_MOST) { stood.push({ id, path, cut: true }); return }
    said += size
    stood.push({ id, path, value })
  }
  // (only about what this save itself would write: the answer holds what the slate has there, and is no way to read the rest.
  // The settings no page decides, the owner's own among them, are not written by a save, so nothing is said of them)
  const wrote = new Map((patch?.changed ?? []).map((note) => [note.id, new Set(note.paths)]))
  const adds = new Set((patch?.added ?? []).map((note) => note.options.id))
  const removes = new Set(patch?.removed ?? [])
  const writes = ({ id, path, own }) => {
    if (id === null) return Object.hasOwn(patch.options ?? {}, path) && !protectedOptions.has(path) && path !== 'collabBaseline'
    return path === '*' ? adds.has(id) || wrote.has(id) : Boolean(wrote.get(id)?.has(path)) || Boolean(own && removes.has(id))
  }
  const seen = new Set()
  const once = ({ id, path }) => { const name = JSON.stringify([id, path]); return !seen.has(name) && Boolean(seen.add(name)) }
  const where = (patch?.where ?? []).filter((one) => writes(one) && once(one))
  if (!where.length) return { stood, without: (one) => one }
  const stored = new Map((current?.nodes ?? []).map((note) => [note?.options?.id, note]))
  // What the slate's last saves named, or those after revision `since`: everything, where the list does not reach back that far.
  // (`others`: those of anybody else)
  const lists = new Map()
  // `had`: of the saves after `since`, those whose change this person's page had all the same (an edit it drew, their own Keep among them).
  const namedSince = (since = null, others = false, had = []) => {
    const list = `${since} ${others} ${had}`
    if (lists.has(list)) return lists.get(list)
    const named = new Set()
    const touches = (current?.recentTouches ?? []).filter((touch) => since === null || !(touch?.revision <= since))
    if (since !== null && touches.length < (current?.revision ?? 0) - since) named.add('*')
    for (const touch of touches.filter((one) => !(others && by && one?.savesBy === by) && !had.includes(one?.revision))) {
      if (touch?.all) named.add('*')
      for (const [id, path] of touch?.properties ?? []) { named.add(`${id}`); named.add(`${id} ${checkedName(path)}`) }
      for (const field of touch?.fields ?? []) named.add(`null ${field}`)
    }
    lists.set(list, named)
    return named
  }
  const named = namedSince()
  const isNamed = (id, path, since, others = false, had = []) => { const all = namedSince(since, others, had); return all.has('*') || all.has(`${id} *`) || all.has(`${id} ${path}`) }
  // Whether this person's own save was the last that named it: what is there came from their page, whoever wrote before.
  let lastNamed = null
  const ownLast = (id, path) => {
    if (!by) return false
    if (!lastNamed) {
      lastNamed = new Map()
      for (const touch of current?.recentTouches ?? []) {
        if (touch?.all) lastNamed.clear()
        const names = [...(touch?.all ? ['*'] : []), ...(touch?.properties ?? []).map(([one, field]) => `${one} ${checkedName(field)}`)]
        for (const name of names) lastNamed.set(name, touch.savesBy)
      }
    }
    return (lastNamed.get(`${id} ${path}`) ?? lastNamed.get('*')) === by && (lastNamed.get(`${id} *`) ?? by) === by
  }
  const out = new Set()
  const held = new Map()
  const holds = (id) => { if (!held.has(id)) held.set(id, checkedOf(propertiesOf(stored.get(id)))); return held.get(id) }
  const asked = new Set(where.map(({ id, path }) => `${id} ${checkedName(path)}`))
  const gone = new Set()
  const away = new Set()
  const whole = new Map()
  const wholly = (id) => { if (!whole.has(id)) whole.set(id, [...wrote.get(id)].every((path) => seen.has(JSON.stringify([id, path])))); return whole.get(id) }
  const goes = (now, { was, unnamed, own }, hasName) => (own ? was.includes(shortOf(now)) || was.some((one) => nears(now, one)) : now === 'null' || was.includes(shortOf(now)) || was.some((one) => nears(now, one))) && !(!own && (unnamed || now === 'null') && hasName())
  // (what an undo of this person's took back, `since` the revision their page knew: the slate may hold another value than their page put
  // there without anybody's doing, for it writes some its own way. It stays where somebody else, or an agent, has named it since)
  const nobodys = (one, ...names) => Boolean(one.own && Number.isSafeInteger(one.since) && !names.some(([id, path]) => isNamed(id, path, one.since, true, one.had)))
  for (const one of where) {
    const { id, path } = one
    if (id === null) {
      const now = JSON.stringify(current?.options?.[path] ?? null)
      const names = [[null, `options.${path}`], [null, 'options']]
      if (!goes(now, one, () => names.some(([, name]) => isNamed(null, name, one.since))) && !nobodys(one, ...names)) { out.add(`null ${path}`); say(id, path, now) }
    } else if (removes.has(id)) {
      // (`waited: false`, a deletion on its way as it was made. One that had to wait gives way to words written meanwhile)
      if (one.waited === false && !waited) continue
      if (stored.has(id) && !out.has(`${id} *`) && !goes(holds(id)[checkedName(path)] ?? 'null', one) && isNamed(id, checkedName(path), one.since, true, one.had)) out.add(`${id} *`)
    } else if (path === '*' && wrote.has(id)) {
      // (a note someone else added, and this person changed: deleted since, it stays deleted, and their words are theirs to keep)
      if (!stored.has(id) && (named.has(id) || named.has('*'))) { away.add(id); if (!gone.has(id)) { gone.add(id); say(id, '*', 'null') } }
    } else if (path === '*') {
      const all = namedSince(one.since)
      if (stored.has(id) || all.has(id) || all.has('*')) { out.add(`${id} *`); say(id, path, JSON.stringify(stored.get(id) ?? null)) }
    } else if (stored.has(id)) {
      const name = checkedName(path)
      const is = holds(id)
      // (this person's own saves since don't count, nor what others saved before the last of those: their page went on from it to what it
      // shows)
      if (goes(is[name] ?? 'null', one, () => !((is[name] ?? 'null') !== 'null' && ownLast(id, name)) && isNamed(id, name, one.since)) || nobodys(one, [id, name])) continue
      if (one.own && one.again && hadReadWords(id, name)) continue
      for (const each of PLACE.includes(name) ? PLACE : [name]) {
        if (out.has(`${id} ${each}`) || !asked.has(`${id} ${each}`)) continue
        out.add(`${id} ${each}`)
        say(id, each, is[each] ?? 'null')
      }
    } else if (wholly(id)) {
      // (a note that is gone: what someone else changed of it doesn't bring it back. Where this person changed it too, it comes back whole)
      out.add(`${id} ${checkedName(path)}`)
      if (!gone.has(id)) { gone.add(id); say(id, '*', 'null') }
    }
  }
  // (a note that stays has no line to one that goes)
  const goesNow = (id) => removes.has(id) && !out.has(`${id} *`)
  const lineless = []
  for (const id of removes) if (out.has(`${id} *`)) {
    const note = withoutLinesTo(stored.get(id), goesNow)
    if (note !== stored.get(id)) lineless.push({ id, paths: ['relationships'], note })
    say(id, '*', JSON.stringify(note))
  }
  const theirs = new Set(where.map(({ id, path }) => `${id} ${path}`))
  // (`undone`: with what an undo of this person's took back, for a version put back to say what it replaced)
  const takenBack = new Set(where.filter((one) => one.own && Number.isSafeInteger(one.since)).map(({ id, path }) => `${id} ${path}`))
  const stays = (id, path, undone) => (undone && takenBack.has(`${id} ${path}`)) || !(theirs.has(`${id} ${path}`) && out.has(`${id} ${checkedName(path)}`))
  return {
    stood,
    without: (one, undone = false) => ({
      ...one,
      changed: one.changed.filter((note) => !away.has(note.id)).map((note) => ({ ...note, paths: note.paths.filter((path) => stays(note.id, path, undone)) })).filter((note) => note.paths.length).concat(lineless),
      added: one.added.filter((note) => !out.has(`${note.options.id} *`)),
      ...(one.removed && { removed: one.removed.filter((id) => !out.has(`${id} *`)) }),
      ...([...out].some((name) => name.startsWith('null ')) && { options: Object.fromEntries(Object.entries(one.options).filter(([key]) => (undone && takenBack.has(`null ${key}`)) || !out.has(`null ${key}`))) }),
    }),
  }
}

/**
 * The notes whose words this save (`patch`, as it is taken) replaces or takes away, where the last to save them was somebody else
 * (`by`: this person, as whereStands), after revision `since`, all this page knew: each as the slate has it now, STOOD_MOST at most.
 * The page tells its person of those it never showed. (What an undo of theirs, or what others changed, goes over is judged in whereStands;
 * a version put back, by its own answer.)
 */
export function wordsUnder(patch, current, by, since = null) {
  // (a deletion made on time is not: it counts, and its person is told of words they never read)
  const judged = new Set((patch.where ?? []).filter(({ path, waited }) => path === 'options.text' && waited === undefined).map(({ id }) => id))
  const stored = new Map((current?.nodes ?? []).map((note) => [note?.options?.id, note]))
  const theirs = (id) => {
    for (const touch of (current?.recentTouches ?? []).toReversed()) {
      const wrote = since !== null && touch?.revision <= since ? null : wroteWords(touch, id)
      if (wrote !== false) return wrote === true && touch.savesBy !== by
    }
    return true
  }
  const text = (note) => (typeof note?.options?.text === 'string' ? note.options.text : '')
  const over = [
    ...patch.changed.filter(({ id, paths, note }) => paths.includes('options.text') && !text(note).includes(text(stored.get(id)))).map(({ id }) => id),
    ...patch.removed ?? [],
  ].filter((id) => !judged.has(id) && text(stored.get(id)).trim() && theirs(id)).map((id) => stored.get(id))
  let said = 0
  return over.filter((note) => { said += JSON.stringify(note).length; return said <= STOOD_MOST })
}

/**
 * A page's patch made before it knew which of the room's values are out of date (`unchecked`, room-check.mjs uncheckedOf): the
 * changes in it that a run had replaced. `without(stored, of)` is the patch (or `of`, a part of it) for the slate as it is stored now, less
 * those the store holds something else for, and `left()` what the last one left out, with the stored values.
 */
export async function uncheckedPatch({ replaced, slate, patch, unchecked }) {
  const typed = new Set(Array.isArray(unchecked?.typed) ? unchecked.typed : [])
  const only = Array.isArray(unchecked?.only) ? new Set(unchecked.only.map((one) => `${one?.[0]} ${one?.[1]}`)) : null
  const values = patch.changed.flatMap(({ id, paths, note }) => {
    const is = checkedOf(propertiesOf(note))
    return [...new Set(paths.filter((path) => CHECKED.test(path)).map(checkedName))].filter((path) => (!only || only.has(`${id} ${path}`)) && !(path === 'options.text' && typed.has(id)))
      .map((path) => ({ id, path, value: is[path] ?? 'null' }))
  })
  const old = await replaced.among(slate, values)
  let left = []
  return {
    left: () => left,
    without(nodes, of = patch) {
      left = []
      if (!old.length) return of
      const stored = new Map((nodes ?? []).map((note) => [note?.options?.id, note]))
      for (const { id, path, value } of old) {
        const now = stored.has(id) ? checkedOf(propertiesOf(stored.get(id)))[path] ?? 'null' : value
        if (!same(now, value)) left.push({ id, path, value: now })
      }
      const out = new Set(left.map((one) => `${one.id} ${one.path}`))
      return { ...of, changed: of.changed.map((one) => ({ ...one, paths: one.paths.filter((path) => !out.has(`${one.id} ${checkedName(path)}`)) })).filter((one) => one.paths.length) }
    },
  }
}
