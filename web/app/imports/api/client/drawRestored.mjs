// An earlier version put back on the server (server/slate-versions/core.mjs), drawn on a page that is open. The page reads
// the slate again and draws what the version changed as someone else's step. What its person had changed there, saved
// or not, was made without knowing of the restore: it is not drawn over the version, it is offered to them (`offer`). Their other
// changes stay, and so does a note they are writing in: what they finish there is made after the restore.
import { applySavePatch, foldIntoBase, propertiesOf, readPath, saveBaseOf, standsOn, writePath } from '../common/slate-save-patch.mjs'
import { EVERYTHING, fromServer, stampsOf, standsOver, takenBack } from '../common/last-said.mjs'
import { replacedOf, withRestored } from '../common/restored-notes.mjs'
import { drewOwnVersion } from './ownRuns.mjs'
import { inTurn } from './replaceSlate.mjs'
import { inHand } from './roomCheck.mjs'

const ASK_AGAIN_MS = [1000, 3000, 10000]
const LOOK_MS = 100
const ROOM_MS = 5000
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const idOf = (note) => note?.options?.id
const everythingOn = (one, other) => ({ complete: false, notes: [...one.nodes, ...other.nodes].map(idOf), removed: [], settings: Object.keys({ ...one.options, ...other.options }) })
const wordsOf = (slate) => new Map(slate.nodes.map((note) => [idOf(note), note.options.text]))

/**
 *   reopen(standsOn) the slate as it is stored now, and by name what was put back since (slates.open: slateBase, restored)
 *   exported   (slate) => its slate as a save sends it (exportForSave)
 *   ownOn      (slate, exported) => whose what it holds is: { unsaved, own } (restored-notes.mjs replacedOf)
 *   drawing(before, number, later) it is being drawn; `before`: the page's slate until then. Answers what ends it (saveSlateLite.js whileDrawn)
 *   overtaken() what of it was set aside as the room took the page onto the version first (saveSlateLite.js), or null
 *   drew(slate, notes, settings, at, mark, last, begun, stays) once it is on the page (saveSlateLite.js drewRestored); answers whether the room is to be told
 *   tell(slate, stopped) tells it (saveSlateLite.js tellRoom)
 *   offer(patch) tells them what of it was not kept
 *   mine(number) whether its person put that version back here: it is a step of theirs then, and only what they had not
 *              saved before is offered to them
 *   stopped()  the page is gone
 * Resolves { notes, removed } once it is drawn, null where there is nothing to draw.
 */
export const drawRestored = (slate, how) => inTurn(slate, () => draw(slate, how)) // eslint-disable-line no-use-before-define

// (how long a teammate's change of a note this page didn't have yet may be on its way to the slate, ms)
const SAVED_MS = 1000
// On a note while a step of this page's person brings it, where a teammate has changed it since; taken off as that teammate's (draw).
const CHANGED = 'changedSince'

async function draw(slate, { reopen, exported, ownOn = () => ({}), drawing = () => () => {}, overtaken = () => null, drew = () => false, tell = () => {}, offer = () => {}, mine = () => false, stopped = () => false, again = ASK_AGAIN_MS }) {
  const engine = slate.v2 ?? slate
  // (but for a later version's slate, which itself waits until this one is drawn: `held`, setAsideWhenOvertaken)
  // (and not for ever: a room that never falls silent, or something in it that is never done, keeps nobody from the version)
  let [waits, late] = [false, false]
  const roomLaid = async () => {
    const room = slate.collab ?? engine.collab
    if (room?.applying && !waits) { waits = true; pause(ROOM_MS).then(() => { late = true }) }
    while (room?.applying && !late && !overtaken()?.held && !stopped()) await Promise.race([room.whenApplied(), pause(LOOK_MS)]) // eslint-disable-line no-await-in-loop
  }
  // (an undo or redo of theirs is let finish as well: a version of their own, drawn in the middle of it, would count as what the
  // undo did, and be told to the others as that: over what they have done on the version since)
  const undone = (theirs) => theirs && Promise.race([engine.undoRedo?.whenRestored?.(), pause(ROOM_MS)])
  const writing = inHand(engine) ? wordsOf(exported(slate)) : null
  // The notes of the version (`one`, as it is stored) that this page doesn't have and a teammate has changed: it could not be drawn here.
  const unseen = (one, last) => {
    const now = exported(slate)
    const here = new Set(now.nodes.map(idOf))
    const on = changedOn(ownOn(slate, now), one.options?.collabBaseline, last, true)
    return (one.nodes ?? []).filter((note) => !here.has(idOf(note)) && Object.keys(propertiesOf(note)).some((path) => on.note(idOf(note), path))).map(idOf)
  }
  let answer
  let stored = null
  for (let tries = 0; !stored;) {
    while (inHand(engine) && !stopped()) await pause(LOOK_MS) // eslint-disable-line no-await-in-loop
    await engine.whenBuilt?.() // eslint-disable-line no-await-in-loop
    if (stopped()) return null
    answer = await reopen(overtaken()?.from ?? standsOn(engine)).catch(() => undefined) // eslint-disable-line no-await-in-loop
    if (stopped()) return null
    // (not theirs to open any more: the page hears of that its own way)
    if (answer === null || (answer && !answer.slateBase)) return null
    // (a whole slate from the room that is being drawn is let finish: it was written without the version, and goes under it)
    // (and so is what the room has said and is still being laid on it: it would go over what its person does while the version is drawn)
    if (answer) do { await undone(mine(standsOn(answer.slateBase))); await engine.whenBuilt?.(); await roomLaid() } while (engine.whenBuilt?.()) // eslint-disable-line no-await-in-loop
    if (stopped()) return null
    // (an answer can be older than the version the room has brought meanwhile: asked again, never drawn over that)
    const old = answer && overtaken() && standsOn(answer.slateBase) < standsOn(engine)
    if (answer && !old && !inHand(engine)) stored = answer.slateBase
    else if (!answer || old) {
      if (tries >= again.length) throw new Error('The restored version could not be read.')
      await pause(again[tries]) // eslint-disable-line no-await-in-loop
      tries += 1
    }
  }
  // (drawn already: with an earlier run, or as the page read the slate again for another reason)
  const aside = overtaken()
  if (!aside && standsOn(engine) >= standsOn(stored)) {
    if (mine(standsOn(stored))) drewOwnVersion(slate, { all: standsOn(stored) })
    return null
  }
  // (a reader is told no names: their page takes the slate as it is stored)
  const what = answer.restored ?? null
  // (their save may have come after the slate was read: looked at once more a little later, never waited for with the version undrawn)
  const missing = unseen(stored, what?.last)
  if (missing.length) pause(SAVED_MS).then(() => inTurn(slate, () => takeIn(slate, { missing, stored, reopen, exported, stopped }))).catch(() => {}) // eslint-disable-line no-use-before-define
  const before = exported(slate)
  const kept = new Set((stored.nodes ?? []).map(idOf))
  // (without the version's record, what the page last knew to be stored and is not any more went with it)
  const known = what && (what.complete ? what : { ...what, removed: [...slate.saveBase?.notes.keys() ?? []].filter((id) => !kept.has(id)) })
  const touched = new Set(known?.complete ? [...known.notes, ...known.removed] : [...kept, ...before.nodes.map(idOf)])
  const own = mine(standsOn(stored))
  const had = { ...(aside ?? { before, ...ownOn(slate, before) }), ...(own && { own: null }) }
  const doc = withRestored(before, stored, known)
  const begun = had.now?.()
  const on = changedOn(had, stored.options?.collabBaseline, known?.last)
  // (a reader's page doesn't know what the version changed: what a teammate did after it is all that goes on top there)
  const since = replacedOf({ before, after: doc, what: known ?? { complete: false, notes: before.nodes.map(idOf), removed: [], settings: [] }, own: on })
  const onTop = (whole, patch) => {
    if (!patch) return
    whole.nodes = applySavePatch(whole.nodes, patch)
    for (const [key, value] of Object.entries(patch.options)) { if (value === null) delete whole.options[key]; else whole.options[key] = value }
  }
  onTop(doc, since)
  // what they finished writing after the version was there
  const finished = new Map()
  if (writing) for (const note of doc.nodes) {
    const id = idOf(note)
    const now = before.nodes.find((one) => idOf(one) === id)?.options.text
    if (writing.has(id) && now !== undefined && now !== writing.get(id) && now !== note.options.text) finished.set(id, now)
  }
  const drawn = { ...doc, nodes: doc.nodes.map((note) => {
    if (!finished.has(idOf(note))) return note
    const { textLines, ...options } = note.options // eslint-disable-line no-unused-vars
    return { ...note, options: { ...options, text: finished.get(idOf(note)) } }
  }) }
  const drawnNow = drawing(had.before, standsOn(stored), had.later)
  try {
    const draws = (whole) => () => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(whole) } })
    // Their step is what the version changed, and no more: what a teammate has done since is on the page first, as a teammate's,
    // or an undo of the version would take it along. (A teammate's page was quicker, and the room has the version here already:
    // the step is from the slate as it was.)
    const base = own && structuredClone(had.before)
    const theirs = own && replacedOf({ before: drawn, after: base, what: everythingOn(base, drawn), own: sinceThen(touched, known, changedOn(had, stored.options?.collabBaseline, known?.last, true)) })
    onTop(base, theirs)
    if (own && (aside || theirs)) {
      const { later } = ownOn(slate, before)
      await engine.othersChange(draws(base))
      await engine.whenBuilt?.()
      // (and what anyone changed while that was drawn goes on top of the version as well)
      const now = exported(slate)
      onTop(drawn, replacedOf({ before: now, after: drawn, what: everythingOn(now, drawn), own: later(true) }))
    }
    // A note their step brings that a teammate has changed since is that teammate's as well: an undo leaves it, and says so (slateboxjs
    // src/core/UndoRedo.ts absorbRemote). The engine takes it for theirs once someone else changes it, and what they changed may be stored
    // already: so it comes with a mark, which is taken off as a teammate's change.
    const here = new Set(own ? exported(slate).nodes.map(idOf) : [])
    const others = own && changedOn(had, stored.options?.collabBaseline, known?.last, true)
    const shared = new Set(own ? drawn.nodes.filter((note) => !here.has(idOf(note)) && Object.keys(propertiesOf(note)).some((path) => others.note(idOf(note), path))).map(idOf) : [])
    const step = !shared.size ? drawn : { ...drawn, nodes: drawn.nodes.map((note) => (shared.has(idOf(note)) ? { ...note, options: { ...note.options, [CHANGED]: true } } : note)) }
    await engine[own ? 'ownStep' : 'othersChange'](draws(step))
    // (the engine reads which version the slate stands on only as it says something next, slateboxjs src/core/Collab.ts knownBaseline. An
    // undo before that goes back to a slate with the mark of the version before: the server would take it for older than this one)
    ;(slate.collab ?? engine.collab)?.knownBaseline?.()
    await engine.whenBuilt?.()
    if (shared.size) await engine.othersChange(() => shared.forEach((id) => { delete engine.nodes.one(id)?.options[CHANGED] }))
    if (stopped()) return null
    return settled() // eslint-disable-line no-use-before-define
  } finally { drawnNow() }

  function settled() {
    // The server holds these: the page's next save says nothing of them, but for what was finished or changed since.
    const after = exported(slate)
    if (own) drewOwnVersion(slate, { all: standsOn(stored), before: had.before, after })
    const anyone = had.later?.(true)
    const later = { note: (id, path) => Boolean(anyone?.note(id, path)) || on.note(id, path), setting: (key) => Boolean(anyone?.setting(key)) || on.setting(key) }
    // (a note a teammate has deleted is for their own page to save: they may not have heard of the version yet, and take that
    // back once they have. Deleted from here as well, it would stay deleted: what the page adds later it only heard of. Their own
    // is what they deleted since, and what they had deleted before their page heard of the version, but after it was there: by the
    // same stamps the others go by, who show it deleted and leave it to them)
    const [lately, said] = [had.later?.(), had.by?.()]
    const deleted = (id) => {
      const stamp = said?.notes?.[id]?.[EVERYTHING]
      return Boolean(lately?.note(id)) || Boolean(stamp && stamp[1] === had.page && !takenBack(stamp) && standsOver(stamp, known?.last?.notes[id] ?? stored.options?.collabBaseline))
    }
    const storedNotes = new Map((stored.nodes ?? []).map((note) => [idOf(note), note]))
    const held = after.nodes.filter((note) => touched.has(idOf(note)) && storedNotes.has(idOf(note))).map((note) => {
      const id = idOf(note)
      const copy = structuredClone(note)
      for (const path of Object.keys(propertiesOf(note))) {
        if ((path === 'options.text' && finished.has(id)) || later.note(id, path)) writePath(copy, path, readPath(storedNotes.get(id), path))
      }
      return copy
    })
    const here = new Set(after.nodes.map(idOf))
    foldIntoBase(slate.saveBase, held, [...touched].filter((id) => !here.has(id) && !(storedNotes.has(id) && deleted(id))))
    const settings = known?.complete ? known.settings : Object.keys({ ...before.options, ...after.options })
    // (own-words.mjs heardSince: of these notes and settings this page knows every save up to here)
    if (Number.isInteger(stored.revision)) for (const one of [...touched, ...settings.map((key) => `options.${key}`)]) (slate.drawnAt ??= new Map()).set(one, stored.revision)
    // (its mark, whatever the room has brought since)
    const heldNow = { ...after.options, collabBaseline: stored.options?.collabBaseline }
    for (const key of settings.filter((one) => later.setting(one))) { if (Object.hasOwn(stored.options ?? {}, key)) heldNow[key] = stored.options[key]; else delete heldNow[key] }
    // (all of them, changed or not as the page sees it: the room may have brought them before)
    const { options: texts } = saveBaseOf({ options: heldNow, nodes: [] })
    for (const key of slate.saveBase ? [...settings, 'collabBaseline'] : []) { if (Object.hasOwn(texts, key)) slate.saveBase.options[key] = texts[key]; else delete slate.saveBase.options[key] }

    const [was, is] = [had.before, after].map((one) => ({ options: one.options, notes: new Map(one.nodes.map((note) => [idOf(note), note])) }))
    const alike = (one, other) => JSON.stringify(one) === JSON.stringify(other)
    const stays = (id, path) => (id === null ? alike(was.options[path], is.options[path])
      : was.notes.has(id) === is.notes.has(id) && (path === EVERYTHING || !is.notes.has(id) || alike(readPath(was.notes.get(id), path), readPath(is.notes.get(id), path))))
    // What this page's person had said in the room of these since the restore's own time: no page would hold it for older than
    // the version, so the room is told that it no longer holds.
    if (drew(slate, touched, known?.complete ? known.settings : null, had.at, stored.options?.collabBaseline, known?.last, begun, stays)) tell(slate, stopped)
    // (words they finished after the version was there are on it)
    const left = what && replacedOf({ ...had, after, what: known })
    if (left) offer(left)
    return { notes: known?.complete ? known.notes : [...kept], removed: known?.removed ?? [], ...(what?.notesBack && { notesBack: true }) }
  }
}

/**
 * What a teammate has changed in the notes `missing` since the slate was read as `stored`: this page had not had them, so the
 * room's word of it was nothing here. It comes as that teammate's change, and only where the page still shows what was read.
 */
async function takeIn(slate, { missing, stored, reopen, exported, stopped }) {
  const engine = slate.v2 ?? slate
  while (inHand(engine) && !stopped()) await pause(LOOK_MS) // eslint-disable-line no-await-in-loop
  if (stopped()) return
  const now = (await reopen(standsOn(engine)))?.slateBase
  await engine.undoRedo?.whenRestored?.()
  await engine.whenBuilt?.()
  // (a later version draws itself, with all of this)
  if (stopped() || !now || inHand(engine) || standsOn(now) !== standsOn(stored) || standsOn(engine) !== standsOn(stored)) return
  const whole = exported(slate)
  const [here, then, since] = [whole, stored, now].map(({ nodes }) => new Map(nodes.map((note) => [idOf(note), note])))
  const alike = (one, other) => JSON.stringify(one) === JSON.stringify(other)
  const held = []
  for (const id of missing.filter((one) => here.has(one) && then.has(one) && since.has(one))) {
    const [note, was, is] = [here, then, since].map((all) => all.get(id))
    const paths = Object.keys({ ...propertiesOf(was), ...propertiesOf(is) }).filter((path) => !alike(readPath(was, path), readPath(is, path)) && alike(readPath(note, path), readPath(was, path)))
    paths.forEach((path) => writePath(note, path, readPath(is, path)))
    if (paths.length) held.push(is)
  }
  if (!held.length) return
  await engine.othersChange(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(whole) } }))
  await engine.whenBuilt?.()
  foldIntoBase(slate.saveBase, held, [])
}

/**
 * What was changed on the version already, and goes on top of it as it is read: by its person since (`had.later`), and by a
 * teammate since the restore that changed it last (`last`: restoredTogether), for its save may still be on its way. (A teammate
 * who had not heard of the version by then takes theirs back as soon as they do, see settled. A stamp between two is such a
 * taking back, last-said.mjs: it stays too, for somebody's save may have stored what was taken back.) An agent's edit is no such change:
 * the slate was read with it, or with what replaced it. `teammates`: only what one
 * of them has changed since, for what was taken back is as the version has it.
 */
function changedOn({ later, by, page }, marker, last, teammates = false) {
  const [mine, has] = [teammates ? null : later?.(), stampsOf(by?.())]
  const theirs = (stamp, mark) => Boolean(stamp) && stamp[1] !== page && !fromServer(stamp) && standsOver(stamp, mark ?? marker) && !(teammates && takenBack(stamp))
  const note = (id, path) => Boolean(mine?.note(id, path)) || theirs(path ? has.note(id, path) : has.there(id), last?.notes[id])
  return { note, any: (id) => Boolean(mine?.any(id)) || theirs(has.there(id), last?.notes[id]), setting: (key) => Boolean(mine?.setting(key)) || theirs(has.setting(key), last?.settings[key]) }
}

/** What is not the version's of what it is drawn with: all it did not change (`touched`, `known`), and what a teammate changed on it (`on`, changedOn). */
const sinceThen = (touched, known, on) => ({
  note: (id, path) => !touched.has(id) || on.note(id, path),
  any: (id) => !touched.has(id) || on.any(id),
  setting: (key) => (known?.complete && !known.settings.includes(key)) || on.setting(key),
})
