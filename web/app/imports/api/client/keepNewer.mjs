// An agent's edit can reach a page late: its connection to the server was away for a while, or slow, and the live room was
// not. What somebody did meanwhile to the same thing of the same note is newer then, and the edit must not be drawn over it.
// The page can't tell by itself which came first. So of an edit it holds back what somebody changed here (this person, saved
// or not: `savedHere`; or someone else, heard in the room), draws the rest at once, and asks (slates.open `roomSays`,
// server/replaced-values.mjs): was this value replaced by an agent's edit, and what is stored now. Replaced: the edit is the
// newer, and that part is drawn too. If not, what the page shows stays. Until it is answered the page's saves say of this
// person's own that it is unchecked (`unchecked`, as roomCheck.mjs does); what was only heard they never send.
//
// And as such an edit joins the page's save base, what this page's person changed on its notes and has not saved stays theirs to
// save (`folding`). And what the room only drew over an edit afterwards (a teammate's whole slate from before it) is not this
// page's to save (`leavesOut`).
//
// Loaded with the first agent's edit that reaches a page whose person may change the slate.
import { applyPlanToJSON, NODE_KEYS } from 'slateboxjs/operations'
import { noteLeast } from '../common/solids/flag.mjs'
import { notesNamed } from '../common/own-words.mjs'
import { baseWith, CHECKED, checkedName, checkedOf, ROOM_LIMITS, stillShown } from '../common/room-check.mjs'
import { ownPatch } from '../common/heard-changes.mjs'
import { baseStandsOn, foldIntoBase, propertiesOf, savePatch } from '../common/slate-save-patch.mjs'
import { partDrawn } from './keptElsewhere.mjs'
import { getOpenPage } from './offlineDevice'
import { askedAt } from './ownRuns.mjs'
import { drawnOn, drewChange, exportForSave, lacking, unansweredFor } from './saveSlateLite.js'

const AGAIN_MS = [1000, 3000, 15000]
// So long after a page drew an edit's value over somebody's, or left an old one out of a save, it looks once more what is stored.
const LOOK_MS = 5000
// How often it looks whether its person has let go of a note.
const HAND_MS = 500
// An own Keep is one step of its person's Undo: it waits this long for the answer, so that it is drawn in one.
const OWN_WAITS_MS = 3000
const KEYS = { 'options.xPos': 'x', 'options.yPos': 'y' }
const text = (value) => JSON.stringify(value)
/** The save base has a value as stored that this page only heard. */
const hears = (slate, { id, path, value }) => (slate.heardHere ??= new Map()).set(`${id} ${path}`, value)
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

// (as heard-changes.mjs keeps them: '*' the whole note, '~' what may go along with another)
const names = (path) => [path, '*', `~${path}`]
/** Whether this page's person set this of a note (or changed it whole) after `when`. */
const mineAfter = (slate, when, id, path) => names(path).some((key) => (drawnOn(slate)?.own.notes.get(id)?.[key] ?? 0) > when)
/** Whether anyone else did, by its name (no `id`: of the slate). A whole slate that brings it and doesn't name it is not that. */
const theirsAfter = (slate, when, id, path) => {
  const { others } = drawnOn(slate)
  const one = id ? others.notes.get(id) : others.settings
  return names(path).some((key) => one?.[key] > when) || (Boolean(id) && others.any[path] > when)
}

const PLACE = ['options.xPos', 'options.yPos']
/** A page's save base takes these notes as stored (foldIntoBase), but goes on saying what it said of each property that is `own(id, path, changed)`: `changed`, whether the drawing changed it, `before` the notes before that. Path '*': the whole note. */
function foldKeeping(base, drawn, removed, before, own) {
  const held = new Map(base.notes)
  const notes = drawn.filter((note) => !own(note.options.id, '*'))
  foldIntoBase(base, notes, removed)
  for (const note of notes) {
    const { id } = note.options
    if (!held.has(id) || !before.has(id)) continue
    const [had, was, now] = [held.get(id), propertiesOf(before.get(id)), { ...base.notes.get(id) }]
    // (where a note is, is one thing)
    const moved = PLACE.some((path) => was[path] !== now[path])
    for (const path of Object.keys({ ...had, ...now })) {
      if (!own(id, path, was[path] !== now[path] || (moved && PLACE.includes(path)))) continue
      if (path in had) now[path] = had[path]
      else delete now[path]
    }
    base.notes.set(id, now)
  }
}

/**
 * An edit joined the save base by `fold`: once more, if a save made before it is answered after it and sets the base back.
 * `fold(patch)`: what that save said itself stays as it said, for it may have reached the server after the edit. (A note the edit
 * removed is there again then, and the page's next save takes it away.)
 */
export function foldAgain(slate, fold, settings = []) {
  if (unansweredFor(slate)) (slate.folds ??= []).push(fold)
  for (const key of settings) setByEdits(slate).set(` ${key}`, [slate.saveBase.options[key] ?? null, sofar(slate)])
}

// What agents' edits set, for as long as the page's save base has it from them: 'note path' or ' setting' -> the value and
// when (drawnOn). `gone`: the notes they took away, and when; `back`: those of them that were left out of a save when the room drew them again.
const edited = new WeakMap()
const sofar = (slate) => drawnOn(slate)?.now() ?? 0
function setByEdits(slate) {
  if (!edited.has(slate)) { edited.set(slate, Object.assign(new Map(), { left: [], gone: new Map(), back: new Set() })); slate.leavesOut = (...save) => leavesOut(slate, ...save); slate.editsOver = (...of) => editsOver(slate, ...of) }
  return edited.get(slate)
}
/** An earlier version was drawn over these notes (`all(id)`) and settings (null: all of them): what agents' edits had set there is over. */
function editsOver(slate, all, settings) {
  const set = edited.get(slate)
  for (const key of set.keys()) if (key.startsWith(' ') ? !settings || settings.includes(key.slice(1)) : all(key.slice(0, key.lastIndexOf(' ')))) set.delete(key)
  set.left = set.left.filter(({ id }) => !all(id))
  for (const ids of [set.gone, set.back]) for (const id of ids.keys()) if (all(id)) ids.delete(id)
}
function noteEdit(slate, before, drawn, removed) {
  const set = setByEdits(slate)
  removed.forEach((id) => { set.gone.set(id, sofar(slate)); set.back.delete(id) })
  for (const note of drawn) {
    const { id } = note.options
    set.gone.delete(id)
    const [was, now] = [propertiesOf(before.get(id) ?? note), propertiesOf(note)]
    for (const path of Object.keys({ ...was, ...now })) if (was[path] !== now[path]) { set.set(`${id} ${path}`, [now[path] ?? null, sofar(slate), +(set.by?.run.createdAt ?? 0)]); [was, now].forEach((one) => drawnOn(slate)?.had(id, path, one[path] ?? 'null')) }
  }
}
/**
 * Of a save's patch, what an agent's edit set, or anyone saved, and only a teammate's old whole slate drew something else over since: that is
 * nobody's change. (One somebody made by its name after the edit goes along: their own page may be gone before it saves.) The save base takes it as the page shows it (`left`: until this
 * page's person sets the very same). A note an edit took away and the room drew again is left out the same way (whoever
 * writes in it brings it back: slate-save-patch.mjs). Not one a save of this page has had again since: that is nobody's edit any more, and is saved as ever.
 * → whether the save base is another one now.
 */
function leavesOut(slate, page, patch, heard) {
  const known = edited.get(slate).left.length
  const any = leaves(slate, page, patch, heard)
  const { left, by } = edited.get(slate)
  if (left.length > known) looksAgain(slate, by, left.slice(known))
  return any
}
/**
 * As long as a page has its room it hears every change by its name. While its line was down, a teammate may have set a value back to
 * what it once was here, and the whole slate that came next is all this page has of that: it may be a change then, and goes along as
 * ever. Not where it was sent before the agent's edit that set the value (`edited`: when), nor what was changed by its name since the
 * line was back.
 */
const mayHide = (slate, edited, id, path) => {
  const { sentAt, back, past } = drawnOn(slate)
  return !(sentAt < edited) && !(past[`${id} ${path}`]?.named > back)
}
/**
 * Whether this page has had that value there. One it never had is somebody's change it was not told of by name (its room was away): the
 * whole slate may be all that is left of it, so that goes along, and stays on the page.
 */
const knew = (slate, id, path, value = 'null') => (drawnOn(slate).past[`${id} ${path}`] ?? []).some((one) => alike(one, value, path))
function leaves(slate, page, patch, heard) {
  const [set, base] = [edited.get(slate), slate.saveBase]
  set.left = set.left.filter(({ id, path, value }) => checkedOf(base.notes.get(id))[path] === value)
  const same = set.left.filter(({ id, path, at }) => mineAfter(slate, at, id, path))
  set.left = set.left.filter((one) => !same.includes(one))
  baseWith(base, same.map(({ id, path, was }) => ({ id, path, value: was })))
  let any = same.length > 0
  const { from, whole: at, unsure } = drawnOn(slate)
  // (a person's: what the save base has is stored since this page's last save, and a whole slate came after that)
  const edits = ([value, when, edited] = [], had, id, path) => (value === had || at > from()) && !(unsure > from() && mayHide(slate, value === had && edited, id, path)) && !theirsAfter(slate, value === had ? when : from(), id, path)
  for (const id of set.gone.keys()) if (base.notes.has(id) && !set.back.has(id)) set.gone.delete(id)
  if (!heard) return any
  const whole = new Set(heard.notes)
  const paths = new Map(heard.paths.map((one) => [one.id, one.paths]))
  for (const { id, paths: all, note } of patch.changed) {
    const had = base.notes.get(id)
    // (a teammate's new note this page only heard of so far, and wrote in: no edit is known of it, and what is new goes along)
    if (!had) continue
    const [is, next] = [propertiesOf(note), { ...had }]
    const not = all.filter((path) => (whole.has(id) || paths.get(id)?.includes(path)) && edits(set.get(`${id} ${path}`), had[path] ?? null, id, path) && knew(slate, id, path, is[path]))
    if (!not.length) continue
    for (const path of not) {
      set.left.push({ id, path: checkedName(path), value: is[path] ?? 'null', was: had[path] ?? 'null', at: drawnOn(slate).now() })
      if (path in is) next[path] = is[path]
      else delete next[path]
    }
    base.notes.set(id, next)
    any = true
  }
  const order = page.nodes.map((note) => note.options.id)
  for (const note of patch.added) {
    const { id } = note.options
    if (!whole.has(id) || !set.gone.has(id) || Object.values(drawnOn(slate).others.notes.get(id) ?? {}).some((when) => when > set.gone.get(id))) continue
    foldIntoBase(base, [note])
    // (at its place in the page's order, or the next save would send an order)
    base.order.pop()
    base.order.splice(base.order.indexOf(order.slice(0, order.indexOf(id)).reverse().find((one) => base.notes.has(one))) + 1, 0, id)
    set.back.add(id)
    any = true
  }
  for (const key of heard.settings ?? []) {
    if (!edits(set.get(` ${key}`), base.options[key] ?? null, '', key)) continue
    if (Object.hasOwn(page.options, key)) base.options[key] = text(page.options[key])
    else delete base.options[key]
    any = true
  }
  return any
}

// (a shape by its name: one with a path of its own is not drawn back this way)
const keyOf = (path) => (path === 'options.shapeHint' ? 'shape' : KEYS[path] ?? path.slice(8))
const change = (id, path, value) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { [keyOf(path)]: JSON.parse(value) } })
/** Whether an edit can draw that. */
const drawable = (slate, one) => { try { return Boolean(drawnOnto(exportForSave(slate), { message: 'x', operations: [one] })) } catch { return false } }
/**
 * What the page shows of `those` ([{ id, path }]) came from the server, or from an old whole slate; no save of this page will say it.
 * Somebody's save on its way may have stored something else since, and nothing tells this page. So it asks once more, and draws what
 * is stored, where it still shows the same and nobody has changed it here.
 */
async function looksAgain(slate, by, those, first = LOOK_MS) {
  if (!by || !those.length) return
  const { run, ask, edits, queue } = by
  const stands = baseStandsOn(slate.saveBase)
  const now = () => valuesOf(exportForSave(slate).nodes)
  const shown = now()
  const based = ({ id, path }) => checkedOf(slate.saveBase?.notes.get(id))[path] ?? 'null'
  // (`edit`: what the save base has there, where a whole slate only drew something else over it)
  const values = those.flatMap(({ id, path, edit }) => (shown.has(id) && NODE_KEYS[keyOf(path)] ? [{ id, path, value: shown.get(id)[path] ?? 'null', edit }] : [])).slice(0, ROOM_LIMITS.values)
  const still = () => { const is = now(); return values.filter((one) => (is.get(one.id)?.[one.path] ?? 'null') === one.value && based(one) === (one.edit ?? one.value)) }
  for (const wait of [first, ...AGAIN_MS]) {
    await pause(wait) // eslint-disable-line no-await-in-loop
    if (edits.ended || !still().length) return
    const answer = await ask(still().map(({ id, path, value }) => ({ id, path, value }))).catch(() => undefined) // eslint-disable-line no-await-in-loop
    if (answer === undefined) continue
    // (a version was put back: what the answer says was before that)
    if (baseStandsOn(slate.saveBase) > stands) return
    const stored = new Map((answer?.now ?? []).map((one) => [`${one.id} ${one.path}`, one.value]))
    const others = ({ id, path, value }) => ![undefined, 'null'].includes(stored.get(`${id} ${path}`)) && !alike(stored.get(`${id} ${path}`), value, path)
    const draws = () => { const operations = still().filter(others).map(({ id, path }) => change(id, path, stored.get(`${id} ${path}`))).filter((one) => drawable(slate, one)); return operations.length ? { ...run.plan, operations } : null }
    const later = () => { const plan = draws(); if (plan) looking.add(slate); return plan }
    if (!edits.ended && draws()) edits.added({ ...run, _id: `${run._id} look ${looks += 1}`, from: run.from ?? run._id, later })
    await queue.current // eslint-disable-line no-await-in-loop
    return
  }
}
/**
 * A note an agent's edit took away stands on this page again, because a teammate's whole slate from before the edit had it (their undo
 * of something else). No save says it (`leaves`), so it would stay on the screen and nowhere else. Is it not stored, and has nobody
 * changed it or brought it back by its name since, it goes again. One this page's person has in hand stays until they let go: what
 * they wrote there, or where they put it, is then a change of theirs, and it stays; without one it goes.
 */
async function goesAgain(slate, { run, ask, edits, queue }) {
  const { gone } = setByEdits(slate)
  const back = () => {
    const here = new Set(exportForSave(slate).nodes.map((note) => note.options.id))
    return [...gone].filter(([id, when]) => here.has(id) && !changedSince(slate, id, when)).map(([id]) => id).slice(0, ROOM_LIMITS.values)
  }
  for (const wait of [0, ...AGAIN_MS]) {
    await pause(wait) // eslint-disable-line no-await-in-loop
    const ids = edits.ended ? [] : back()
    if (!ids.length) return
    const answer = await ask(ids.map((id) => ({ id, path: PLACE[0], value: 'null' }))).catch(() => undefined) // eslint-disable-line no-await-in-loop
    if (answer === undefined) continue
    const not = new Set((answer?.now ?? []).filter(({ value }) => value === 'null').map(({ id }) => id))
    const plan = (of) => ({ message: run.plan.message, operations: [{ kind: 'delete_nodes', target: { ids: of } }] })
    const still = () => back().filter((id) => not.has(id))
    const held = () => still().some((id) => inHand(slate, id))
    let was = false
    while (!edits.ended && still().length) {
      // (once more after they let go: what they did there may be told a moment later)
      if (held() || was) { was = held(); await pause(HAND_MS); continue } // eslint-disable-line no-await-in-loop, no-continue
      // (nobody's step here, so without a revision: ownRuns.mjs)
      edits.added({ ...run, _id: `${run._id} look ${looks += 1}`, revision: null, fullPlan: null, plan: plan([...not]), later: () => (still().length && !held() ? plan(still()) : null) })
      await queue.current // eslint-disable-line no-await-in-loop
      if (!held()) return
    }
    return
  }
}
/** Whether this page's person writes in that note, or moves, sizes or turns it right now (as roomCheck.mjs `busy`): what they do there is no change yet. */
function inHand(slate, id) {
  const engine = slate.v2 ?? slate
  const note = (engine.nodes?.allNodes ?? []).find(({ options }) => options.id === id)
  return Boolean(engine._moving || engine._frameGestures?.has('resize') || engine._frameGestures?.has('group-rotate') || note?.isDragging || note?.editor?.isInlineEditing?.())
}
/** Whether anybody changed that note after `when` (drawnOn), by its name. */
const changedSince = (slate, id, when) => [drawnOn(slate).own, drawnOn(slate).others].some(({ notes }) => Object.values(notes.get(id) ?? {}).some((at) => at > when))
let looks = 0
// While one is drawn: what a teammate did on the same note and has not saved is no more stored for that (folding).
const looking = new WeakSet()
/**
 * What this page only heard is stored by its author's own page. Is that one gone before it saved, and shows the value what this page's
 * save base has (its author undid what they had saved), then no save of this page says it either. So once somebody is not in the room,
 * the page looks what is stored of what it heard from them; and once more when somebody joins, for they may be back, and save it then.
 */
function hearsWho(slate, all) {
  const { theirs } = all
  const live = slate.collab ?? slate.v2?.collab
  const heard = new Map()
  let timer, joined
  const look = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const here = live?.awareness?.getStates()
      if (!here || !live.synced) return
      const of = [...heard.values()].filter(({ client, looked }) => (here.has(client) ? looked : !looked || joined))
      joined = false
      of.forEach((one) => Object.assign(one, { looked: !here.has(one.client) }))
      looksAgain(slate, setByEdits(slate).by, of.filter(({ id, path, when }) => !mineAfter(slate, when, id, path)), 0)
    }, LOOK_MS)
  }
  live?.awareness?.on('update', ({ added, removed }) => { joined ||= added.length > 0; if (joined || removed.length) look() })
  all.theirs = (pkg) => {
    const before = all.now()
    const said = theirs(pkg)
    for (const [id, one] of all.others.notes) for (const path of Object.keys(one)) if (one[path] > before && path.startsWith('options.')) heard.set(`${id} ${checkedName(path)}`, { id, path: checkedName(path), client: pkg.clientID, when: one[path] })
    look()
    return said
  }
}
/**
 * A teammate's whole slate (their undo, a style) can be from before something this page knows of: an agent's edit, a teammate's change,
 * its own person's. Where it brought an older value and does not name it, that is nobody's change, and no save of this page may
 * ever come by to say so (`leavesOut`): so it looks what is stored.
 */
function hearsWhole(slate) {
  if (!drawnOn(slate)) drewChange(slate, [], false)
  const all = drawnOn(slate)
  if (!all || all.looks) return
  hearsWho(slate, all)
  all.looks = true
  let timer
  // What a teammate did right before a whole slate, the canvas never draws, and tells nobody of (the engine's collabRoom.ts goesOnTop):
  // on the page of who did the undo it is only in the room. Note -> when the room last had something of it from somebody else
  // (what is drawn is named here right after that, and not looked at).
  const live = slate.collab ?? slate.v2?.collab
  const said = new Map()
  live?.collabMap?.observe?.(({ keysChanged }) => {
    for (const key of keysChanged) {
      const { type, data, clientID } = live.collabMap.get(key) ?? {}
      if (!type || clientID === live.clientID) continue
      for (const id of type === 'onSlateReplaced' ? (data?.did?.changed ?? []).map((one) => one.id) : notesNamed(data)) said.set(id, [Date.now(), all.now()])
    }
  })
  const look = (tell) => (pkg) => {
    const answer = tell(pkg)
    if (pkg.type !== 'onSlateReplaced' || pkg.data?.action === 'superseded') return answer
    clearTimeout(timer)
    // (a version put back is all that person's, whatever it names)
    if (pkg.data?.action === 'restored' || !pkg.data?.did) return answer
    timer = setTimeout(() => {
      const [set, shown, unsure] = [setByEdits(slate), valuesOf(exportForSave(slate).nodes), all.whole > 0 && all.unsure === all.whole]
      const over = Object.entries(all.past).flatMap(([key, had]) => {
        const [id, name] = [key.slice(0, key.lastIndexOf(' ')), key.slice(key.lastIndexOf(' ') + 1)]
        const [path, last] = [checkedName(name), had.at(-1)]
        const [is, edit] = [shown.get(id)?.[path] ?? 'null', checkedOf(slate.saveBase.notes.get(id))[path] ?? 'null']
        if (!CHECKED.test(path) || last === 'null' || !shown.has(id) || alike(is, last, path) || (is !== edit && !knew(slate, id, name, is))) return []
        const [value, , edited] = set.get(key) ?? []
        return unsure && mayHide(slate, value === had.at(-1) && edited, id, name) ? [] : [{ id, path, edit }]
      })
      const lately = unsure ? [] : [...said].filter(([id, [when]]) => shown.has(id) && Date.now() - when < 3 * LOOK_MS)
      for (const [id, [, before]] of lately) {
        const base = checkedOf(slate.saveBase.notes.get(id))
        for (const [path, is] of Object.entries(shown.get(id))) if (is === base[path] && !mineAfter(slate, before, id, path) && !theirsAfter(slate, before, id, path)) over.push({ id, path, edit: is })
      }
      goesAgain(slate, set.by)
      looksAgain(slate, set.by, [...new Map(over.map((one) => [`${one.id} ${one.path}`, one])).values()], 0)
    }, LOOK_MS)
    return answer
  }
  // (its own person's undo too: what a teammate did while it was drawn is not in it)
  Object.assign(all, { theirs: look(all.theirs), mine: look(all.mine) })
}

// Of each slate: the notes the server had not, and up to when (drawnOn) their changes were looked at; `told`: the page said that it lacks
// one; `timer`: it will look, `more`: something changed since; `seen`: when it last looked. What was changed after that may not have been
// saved yet as it asks, so that is asked once more.
const notStored = new WeakMap()
/**
 * A note somebody works on is not on this page (`lacking`). Is it stored a while later, only reading the slate anew brings it with all it
 * has, and `tell` says so. One that is not stored is asked about again only once somebody changed it since. Who only looks, or
 * comments, works on no note and is not told.
 */
export function looksLacking(slate, ask, tell) {
  if (!notStored.has(slate)) notStored.set(slate, new Map())
  const not = notStored.get(slate)
  not.more = Boolean(not.timer)
  not.timer ||= setTimeout(() => {
    not.timer = 0
    const engine = slate.v2 ?? slate
    if (engine.onDrew && !engine.isReadOnly?.() && !engine.isCommentOnly?.()) asksLacking(slate, not, ask, () => { if (engine.onDrew) tell() }).catch(() => {})
    if (not.more) looksLacking(slate, ask, tell)
  }, LOOK_MS)
}
async function asksLacking(slate, not, ask, tell) {
  const ids = lacking(slate).filter((id) => !not.has(id) || changedSince(slate, id, not.get(id))).slice(0, ROOM_LIMITS.values)
  if (not.told || !ids.length) return
  const when = not.seen ?? 0
  not.seen = sofar(slate)
  const answer = await ask(ids.map((id) => ({ id, path: PLACE[0], value: 'null' })))
  if (!answer) return
  const stored = new Set((answer.now ?? []).filter(({ value }) => value !== 'null').map(({ id }) => id))
  ids.forEach((id) => { if (!stored.has(id)) not.set(id, when) })
  if (not.told || !lacking(slate).some((id) => stored.has(id))) return
  not.told = true
  tell()
}

/** Called right before `plan` is drawn, → (drawn, removed) => its notes join the save base, all but what this page's person changed and has not saved. */
export function folding(slate, plan) {
  const page = exportForSave(slate)
  const before = new Map(page.nodes.map((note) => [note.options.id, note]))
  const [mine, named] = [drawnOn(slate), text(plan)]
  const [from, patch] = [mine?.now() ?? 0, savePatch(slate.saveBase, page)]
  const heard = !looking.delete(slate) && mine?.heard(patch)
  const { changed, added } = heard ? ownPatch(patch, heard) : patch
  // (a note of theirs the edit names is stored already)
  const unsaved = new Map([...changed.map((one) => [one.id, one.paths]), ...added.filter(({ options: { id } }) => !named.includes(text(id))).map((note) => [note.options.id, ['*']])])
  const meanwhile = (id, path) => Boolean(mineAfter(slate, from, id, path))
  return (drawn, removed) => {
    noteEdit(slate, before, drawn, removed)
    foldKeeping(slate.saveBase, drawn, removed, before, (id, path, edited) => meanwhile(id, path) || ((!edited || path === 'relationships') && Boolean(unsaved.get(id)?.includes(path))))
    foldAgain(slate, (patch) => {
      const said = new Map([...patch?.changed ?? [], ...(patch?.added ?? []).map((note) => ({ id: note.options.id, paths: Object.keys(propertiesOf(note)) }))].map(({ id, paths }) => [id, paths]))
      foldKeeping(slate.saveBase, drawn, removed.filter((id) => !said.has(id)), before, (id, path, edited) => meanwhile(id, path) || (path !== '*' && (!edited || Boolean(said.get(id)?.includes(path)))))
    })
  }
}

/** Whether two values are one: a place or a size that came through the room may be off by a rounding. */
const ROUNDED = /(Pos|width|height)$/i
const alike = (a, b, path) => a === b || (ROUNDED.test(path) && Number.isFinite(JSON.parse(a)) && Number.isFinite(JSON.parse(b)) && Math.abs(JSON.parse(a) - JSON.parse(b)) < 1)
const valuesOf = (nodes) => new Map((nodes ?? []).map((note) => [note?.options?.id, checkedOf(propertiesOf(note))]))

const drawnOnto = (page, plan) => valuesOf(applyPlanToJSON(structuredClone(page), plan, { ...noteLeast(), replay: true }).slate.nodes)

// What goes together: words and type size a note, a color picks the letters' (ALONG: held back with it, then as it is stored);
// a place, and a shape with its path, are one thing (ONE: all of it one person's).
const SIZE = ['options.width', 'options.height']
const INK = ['options.foregroundColor']
const ALONG = { 'options.text': SIZE, 'options.fontSize': SIZE, 'options.fontFamily': SIZE, 'options.lineHeight': SIZE, 'options.backgroundColor': INK, 'options.fillGradient': INK }
const ONE = { 'options.xPos': ['options.yPos'], 'options.yPos': ['options.xPos'], 'options.shapeHint': ['options.vectorPath'], 'options.vectorPath': ['options.shapeHint'] }

/**
 * A note a teammate added since the page's last save, that `plan` changes: it is stored, so it joins the save base before anything
 * else, all but what this page's person changed on it. (Or their save would say nothing of it, not even that they took it away.)
 */
function joinHeard(slate, page, plan, heard) {
  for (const note of page.nodes) {
    const { id } = note.options
    if (slate.saveBase.notes.has(id) || !heard(id, '*') || !plan.operations.some(({ target }) => target?.ids?.includes(id))) continue
    foldIntoBase(slate.saveBase, [note])
    const base = slate.saveBase.notes.get(id)
    for (const path of Object.keys(base)) if (!heard(id, path)) delete base[path]
    for (const [path, value] of Object.entries(checkedOf(base))) hears(slate, { id, path, value })
  }
}

/** What the page shows that somebody changed here, of the notes `of(id)`: [{ id, path, value, own }]. */
function changedHere(slate, shows, of, heard) {
  const changed = []
  for (const [id, was] of shows) {
    if (!of(id) || !slate.saveBase.notes.has(id)) continue
    const base = checkedOf(slate.saveBase.notes.get(id))
    // (a note this page's person added: all of it)
    for (const one of slate.savedHere ?? []) if (one.all && one.id === id) Object.assign(one, { all: false, paths: Object.keys(was) })
    const saved = new Set((slate.savedHere ?? []).flatMap((one) => (one.id === id ? one.paths.map(checkedName) : [])))
    for (const [path, value] of Object.entries(was)) {
      if (value === 'null' || value.length > ROOM_LIMITS.chars) continue
      const held = slate.heardHere?.get(`${id} ${path}`) === value
      if (value !== base[path] || saved.has(path) || held) changed.push({ id, path, value, own: !held && (value === base[path] || !heard(id, path)) })
    }
  }
  return changed
}

/**
 * Of what `plan` sets, the values the page shows that somebody changed here: [{ id, path, value, own, brings }], `brings` the
 * plan's, and what goes together with one of them (`with`: its path).
 */
export function crossed(slate, page, plan, heard) {
  const named = text(plan)
  const shows = valuesOf(page.nodes)
  const changed = changedHere(slate, shows, (id) => named.includes(text(id)), heard)
  if (!changed.length) return []
  const after = drawnOnto(page, plan)
  const other = (id, path) => ({ id, path, value: shows.get(id)[path] ?? 'null', brings: after.get(id)[path] ?? 'null' })
  const found = changed.filter(({ id }) => after.has(id)).map((one) => ({ ...one, ...other(one.id, one.path) })).filter(({ value, brings }) => value !== brings)
  const has = new Set(found.map(({ id, path }) => `${id} ${path}`))
  const more = found.flatMap(({ id, path, own }) => [...ALONG[path] ?? [], ...ONE[path] ?? []].map((name) => ({ ...other(id, name), with: path, own })))
    .filter(({ id, path, value, brings }) => value !== brings && !has.has(`${id} ${path}`) && has.add(`${id} ${path}`))
  return [...found, ...more].slice(0, ROOM_LIMITS.values)
}

/** `plan` without what it sets of `values`, on a page as it is now; and `part(those)`, the plan of what was left out of it. */
export function split(page, plan, values) {
  const notes = new Map(page.nodes.map((note) => [note.options.id, note]))
  const of = new Map()
  for (const { id, path } of values) of.set(id, new Set([...of.get(id) ?? [], path]))
  const left = []
  const operations = []
  for (const operation of plan.operations) {
    const ids = operation.kind === 'update_nodes' ? operation.target?.ids ?? [] : []
    const [touched, rest] = [ids.filter((id) => of.has(id)), ids.filter((id) => !of.has(id))]
    if (!touched.length) { operations.push(operation); continue }
    if (rest.length) operations.push({ ...operation, target: { ...operation.target, ids: rest } })
    for (const id of touched) {
      const stays = {}
      for (const [key, value] of Object.entries(operation.changes)) {
        const [was, now] = [notes.get(id), drawnOnto({ options: {}, nodes: [notes.get(id)] }, { message: plan.message, operations: [{ kind: 'update_nodes', target: { ids: [id] }, changes: { [key]: value } }] }).get(id)]
        const before = checkedOf(propertiesOf(was))
        const paths = [...of.get(id)].filter((path) => (now[path] ?? 'null') !== (before[path] ?? 'null'))
        if (paths.length) left.push({ id, paths, key, value })
        else stays[key] = value
      }
      if (Object.keys(stays).length) operations.push({ ...operation, target: { ...operation.target, ids: [id] }, changes: stays })
    }
  }
  // What it still sets another way (a tidied group's places) is put back in the same drawing.
  const without = { ...plan, operations }
  const now = operations.length ? drawnOnto(page, without) : new Map()
  const back = values.filter(({ id, path, value }) => value !== 'null' && now.has(id) && (now.get(id)[path] ?? 'null') !== value && NODE_KEYS[KEYS[path] ?? path.slice(8)])
  back.forEach(({ id, path, value }) => without.operations.push(change(id, path, value)))
  return {
    plan: without,
    part: (those) => {
      // (`stored`: what the server holds is something else again)
      const wanted = (id, path) => those.some((one) => one.id === id && one.path === path && !one.stored)
      const changes = new Map()
      const sets = (id, more) => changes.set(id, { ...changes.get(id), ...more })
      for (const { id, path, stored } of those) if (stored && stored !== 'null' && NODE_KEYS[KEYS[path] ?? path.slice(8)]) sets(id, change(id, path, stored).changes)
      for (const { id, paths, key, value } of left) if (paths.some((path) => wanted(id, path))) sets(id, { [key]: value })
      for (const { id, path, brings } of back) if (wanted(id, path)) sets(id, change(id, path, brings).changes)
      return { ...plan, operations: [...changes].map(([id, all]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: all })) }
    },
  }
}

// What an undo puts back is drawn in these pieces (drawPutBack.mjs): which of a note's values each of them sets.
const PIECES = { text: ['options.text'], shape: ['options.shapeHint', 'options.vectorPath'], width: SIZE }
/** What an undo put back, without the pieces somebody changed here meanwhile (`all`: nothing was). What is theirs stays, and is asked about with the undo's plan. */
export function lessHeld(slate, putBack, all = false) {
  if (all || !slate.saveBase || !putBack.changed?.length) return putBack
  const heard = (id, path) => Boolean(drawnOn(slate)?.heard({ changed: [{ id, paths: [path] }], added: [], removed: [], options: {} }))
  const ids = new Set(putBack.changed.map(({ id }) => id))
  const held = new Set(changedHere(slate, valuesOf(exportForSave(slate).nodes), (id) => ids.has(id), heard).map(({ id, path }) => `${id} ${path}`))
  const stays = (id, key) => (PIECES[key] ?? []).some((path) => held.has(`${id} ${path}`))
  // (words and the size they give a note go together: ALONG)
  const withWords = (id, options, key) => key === 'width' && 'text' in options && stays(id, 'text')
  const LED = { height: 'width', vectorPath: 'shape', fillRule: 'shape', textBox: 'shape', shapeRef: 'shape' }
  const changed = putBack.changed.map(({ id, options }) => ({ id, options: Object.fromEntries(Object.entries(options).filter(([key]) => !stays(id, LED[key] ?? key) && !withWords(id, options, LED[key] ?? key))) }))
  return { ...putBack, changed: changed.filter(({ options }) => Object.keys(options).length) }
}

// What each page still asks about, for its saves.
const asking = new WeakMap()
function saysUnchecked(slate, values) {
  if (!asking.has(slate)) {
    const open = new Set()
    asking.set(slate, open)
    const room = slate.uncheckedRoom
    let roomNow = room
    const both = (page) => {
      const said = roomNow?.(page) ?? null
      if (said?.typed) return said
      const only = stillShown([...open].flat().filter((one) => one.own), page).map(({ id, path }) => [id, path])
      return only.length ? { only: [...said?.only ?? [], ...only] } : said
    }
    // (roomCheck.mjs sets its own again when the page joins its room anew)
    Object.defineProperty(slate, 'uncheckedRoom', { configurable: true, enumerable: true, get: () => both, set: (next) => { roomNow = next } })
  }
  asking.get(slate).add(values)
  return () => asking.get(slate).delete(values)
}

/**
 * What to draw of `plan`, of `run`, now, or null for nothing. What is held back of it comes after the runs in `queue`, as a run of its own to
 * `edits.added`, once the server said that it is the newer: its `later()` gives the plan at the moment it is drawn, or null.
 *   ask(values) -> { stored, now }: the values an agent's edit replaced, and what is stored of each asked one. `now` is missing
 *     where the server keeps no marks: then the edit is drawn as it always was.
 */
export async function holdBack({ slate, plan, run, own, ask, edits, queue }) {
  if (!slate.saveBase) return plan
  setByEdits(slate).by = { run, ask, edits, queue }
  hearsWhole(slate)
  const exported = () => exportForSave(slate)
  // Whether what the page shows there, and its saves have not said, is someone else's, from the room.
  const heard = (id, path) => Boolean(drawnOn(slate)?.heard({ changed: [{ id, paths: [path] }], added: [], removed: [], options: {} }))
  let parts = 0
  const draw = (later) => { edits.added({ ...run, _id: `${run._id} part ${parts += 1}`, from: run.from ?? run._id, later }); return queue.current }
  const page = exported()
  joinHeard(slate, page, plan, heard)
  const values = crossed(slate, page, plan, heard)
  if (!values.length) return plan
  // (an Undo pressed while it is asked must know already that somebody else changed these notes, or it takes one its person added away,
  // with all others did there: the engine's UndoRedo.absorbRemote. Told by a mark on the note, so no value of theirs counts as changed)
  const { undoRedo } = slate.v2 ?? slate
  const was = own ? null : undoRedo?.beforeRemote?.()
  if (was) undoRedo.absorbRemote({ ...was, nodes: was.nodes.map((note) => (values.some(({ id }) => id === note.options.id) ? { ...note, options: { ...note.options, asked: true } } : note)) })
  const cut = split(page, plan, values)
  const checked = saysUnchecked(slate, values)
  const settle = (those) => { those.forEach((one) => values.splice(values.indexOf(one), 1)); if (!values.length) checked() }
  const asks = ({ id, path, value }) => ({ id, path, value })
  // What was only heard is never this page's to save: its base has it as stored from now on, and `heardHere` that it was heard.
  const others = values.filter((one) => !one.own)
  if (others.length) {
    baseWith(slate.saveBase, others)
    others.forEach((one) => hears(slate, one))
  }
  // (a save that was answered with the edit's value, left out as unchecked, has the server's word already)
  const unsaved = ({ id, path, value, brings }) => ![value, brings].includes(checkedOf(slate.saveBase?.notes.get(id))[path] ?? 'null')
  // Whether a save of this page had it whose answer never came: the server may have it all the same.
  const sent = ({ id, path, value }) => Boolean(slate.sentHere?.flat().some(({ id: of, paths, note }) => of === id && paths.some((name) => checkedName(name) === path) && checkedOf(propertiesOf(note))[path] === value))
  // What the answer says of each. This person's own stays while it is unsaved: their save comes after the edit. A save on its
  // way may have come before it, so that is asked again. Saved before the question went out (not `open`): as it is stored,
  // whoever replaced it, also someone this page did not hear.
  // Replaced by this very edit: it was stored right before it, so the edit is the newer. Stored again all the same, and this
  // page had it in a save that nobody answered: that save came again after the edit, and the edit's value is to be saved (`again`).
  // Stored again and `told` by the room: somebody undid the edit, or their page is about to put it right, so asked again.
  // Heard in the room: kept when it is stored; if not (whoever did it still saves it) asked again, in the end as it is stored.
  // `kept`: for a Keep of this person's, whether they changed it after they asked for that.
  const judge = (answer, last, kept = null) => {
    const key = ({ id, path }) => `${id} ${path}`
    const replaced = new Set((answer.stored ?? []).map(key))
    const now = new Map(answer.now.map((one) => [key(one), one.value]))
    const ofThis = new Set(kept ? [] : answer.now.filter((one) => one.by?.includes(run.revision)).map(key))
    const [older, done] = [[], []]
    const says = (one) => {
      const stored = now.get(key(one)) ?? 'null'
      if (ofThis.has(key(one)) && alike(stored, one.value, one.path)) {
        one.again = one.sent
        return one.sent || !one.told ? older : last && done
      }
      if (one.own && (unsaved(one) || one.open) && !ofThis.has(key(one))) return kept ? (kept(one) ? done : older) : unsaved(one) && !unansweredFor(slate) && done // eslint-disable-line no-nested-ternary
      if (alike(stored, one.value, one.path)) return done
      if (alike(stored, one.brings, one.path) && (one.own || replaced.has(key(one)) || last)) return older
      if (!one.own && !last && !replaced.has(key(one))) return null
      if (!alike(stored, one.brings, one.path)) one.stored = stored
      return older
    }
    for (const one of values) if (!one.with) (says(one) || []).push(one)
    for (const one of values) {
      const lead = one.with && [older, done].find((all) => all.some(({ id, path }) => id === one.id && path === one.with))
      if (!lead) continue
      const stored = now.get(key(one)) ?? 'null'
      if ((lead === done && one.own && ONE[one.path]) || alike(stored, one.value, one.path)) { done.push(one); continue }
      if (!alike(stored, one.brings, one.path)) one.stored = stored
      older.push(one)
    }
    return { older, done }
  }
  // (the edit's value is the last known here now)
  const taken = (those) => {
    for (const { id, path } of those) {
      slate.heardHere?.delete(`${id} ${path}`)
      for (const one of slate.savedHere ?? []) if (one.id === id && one.paths) one.paths = one.paths.filter((name) => checkedName(name) !== path)
    }
  }
  // Half of a place that stays with its other half is this person's to save as well.
  const stays = (those) => baseWith(slate.saveBase, those.filter((one) => one.with && one.own && ONE[one.path]).map(({ id, path, brings }) => ({ id, path, value: brings })))
  // (a version drawn since this was asked came after the edit: what it holds stays)
  const stands = baseStandsOn(slate.saveBase)
  const over = () => baseStandsOn(slate.saveBase) > stands
  const part = (those) => () => {
    if (over()) return null
    const still = stillShown(those, exported())
    // (changed again meanwhile: that is newer than what was asked about, with all that goes with it)
    const again = those.filter((one) => !still.includes(one))
    const shown = still.filter((one) => !again.some(({ id, path }) => id === one.id && (path === one.with || ONE[path]?.includes(one.path))))
    stays(still.filter((one) => !shown.includes(one)).map((one) => ({ ...one, with: one.path })))
    taken(shown)
    return shown.length ? cut.part(shown) : null
  }
  values.forEach((one) => { Object.assign(one, { sent: sent(one), told: !one.own || heard(one.id, one.path) }) })
  const asksNow = () => {
    values.forEach((one) => { one.open = one.own && (unsaved(one) || Boolean(unansweredFor(slate))) })
    return ask(values.map(asks)).catch(() => undefined)
  }
  const first = asksNow()
  const go = async (answer, tries) => {
    // (null: this person may not open the slate any more, which is asked twice)
    if (answer === undefined || (answer === null && !tries)) return false
    await queue.current // (the rest of the edit is still being drawn, and joins the base then)
    if (over()) { settle([...values]); return true }
    if (answer === null) { const all = values.filter((one) => !one.own || !unsaved(one)); if (all.length) await draw(part(all)); settle([...values]); return true }
    // (a server without the marks)
    if (!Array.isArray(answer.now)) { const all = [...values]; await draw(part(all)); settle(all); return true }
    const { older, done } = judge(answer, tries >= 2)
    if (older.length) await draw(part(older))
    looksAgain(slate, { run, ask, edits, queue }, older)
    const again = older.filter((one) => one.again).map(asks)
    baseWith(slate.saveBase, again)
    stays(done)
    settle([...older, ...done])
    // (the server has older words than the edit's, and nobody else may put that right: the page saves at once)
    if (again.length) getOpenPage()?.save().catch(() => {})
    return !values.length
  }
  const follow = async () => {
    for (let tries = 0, asked = first; !edits.ended; asked = asksNow()) {
      const answer = await asked // eslint-disable-line no-await-in-loop
      if (edits.ended || await go(answer, tries)) return // eslint-disable-line no-await-in-loop
      // (their save was answered while this question was out: asked again at once)
      if (answer && values.some((one) => one.open) && !unansweredFor(slate)) continue
      await pause(AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)]) // eslint-disable-line no-await-in-loop
      tries += 1
    }
  }
  if (own) {
    const answer = await Promise.race([first, pause(OWN_WAITS_MS)])
    if (answer) {
      const older = Array.isArray(answer.now) ? judge(answer, true, (one) => mineAfter(slate, askedAt(slate, run), one.id, one.path)).older : values
      const stay = values.filter((one) => !older.includes(one))
      stays(stay)
      taken(older)
      checked()
      return stay.length ? split(page, plan, stay).plan : plan
    }
  }
  follow().catch((error) => console.warn('An agent\'s edit was not compared:', error?.message ?? error)) // eslint-disable-line no-console
  if (cut.plan.operations.length) return cut.plan
  // (nothing else in it: the page has it)
  partDrawn(slate, run)
  return null
}
