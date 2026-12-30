// Somebody deletes the note this person is writing in: a teammate, their Undo, an agent, or whoever deleted its frame or lane. Their
// words are nowhere but in that field, so while they have typed something the note stays on this page alone, field and all, until
// they say (ui/components/presence/NoteGone.jsx). To the server, the room and this page's saves it is gone from the first moment
// (as a color only tried on is in no save: tryOn.mjs). Field left as it opened: the note just goes.
//
// Others' changes come in by two doors of the page's room object: what the room says, and what a saved run draws. A card (or a
// lane's name) comes by neither: its board draws itself anew without it, field and all. There the field goes on in a note of this
// page's own, at the same place; kept, it is an ordinary note with those words, past the board where the board still stands.
import { notePos } from 'slateboxjs/operations'
import { KEPT_NOTE } from '../common/kept-note.mjs'
import { showing } from './tryOn.mjs'

const ROOM = 'handleRemotePackage', RUN = 'invoke', SEND = 'send'
const REPLACED = 'onSlateReplaced'
const FIELD = '.sb-inline-editor'
const ROUND = /^M [\d.]+ 0 H [\d.]+ Q /
const idOf = (note) => note?.options?.id ?? note?.id
const notesIn = (data) => [data?.nodeOptions].flat().filter(Boolean)

/** The slate's note somebody is writing in with words of their own: { node, draft }, or null. */
export function writtenIn(engine) {
  for (const node of engine.nodes?.allNodes ?? []) {
    const draft = node.editor?.draft?.()
    if (draft) return draft.text === (draft.since?.text ?? node.options?.text ?? '') ? null : { node, draft }
  }
  return null
}

/**
 * Follows the slate from now on. `changed({ id, who, copyOnly } | null)`: what this person is asked, or no longer. copyOnly: these are a
 * learner's own answer, kept for them alone: they are never put on the slate, only copied.
 * → { held: () => the id of the note that waits, keep(), letGo() → its words, by(name): whose the changes drawn next are, stop(),
 *     boards: board id -> (box) => a free spot past it, or null where the box doesn't lie on it, redraws(): a board is taken down to be drawn again, until the answer is called,
 *     drawn(): a board was drawn (a card that is back takes its field back) }
 */
export function followGone({ slate, changed = () => {} }) {
  const engine = slate.v2 ?? slate, collab = engine.collab
  if (!collab) return { held: () => null, keep: async () => false, letGo: async () => '', by() {}, stop() {}, boards: new Map(), redraws: () => () => {}, drawn() {} }
  const doors = { [ROOM]: collab[ROOM], [RUN]: collab[RUN], [SEND]: collab[SEND] }
  let waits = null // { id, who, note: as the slate exported it, lines: those others had with it, text: what was typed as its field closed }
  let agent = null, ours = 0, stopped = false
  const boards = new Map()

  const nameOf = (pkg) => {
    const said = pkg?.clientID && collab.getCollabUsers?.().find(({ clientID }) => clientID === pkg.clientID)?.userName
    return agent || String(said || '').trim() || null
  }
  /** The note and its lines, as a save would send them. */
  const taken = (id) => {
    const { nodes = [] } = JSON.parse(engine.exportJSON())
    const lines = nodes.flatMap((note) => (note.relationships?.associations ?? []).map((line) => ({ ...line, parentId: line.parentId ?? idOf(note) })))
    return { note: nodes.find((one) => idOf(one) === id), lines: lines.filter((line) => line.parentId === id || line.childId === id) }
  }
  /** The slate as everyone else has it. */
  const without = (held) => {
    const joins = (line) => line.childId === waits?.id || line.parentId === waits?.id
    held.nodes = (held.nodes ?? []).filter((note) => idOf(note) !== waits?.id)
    for (const { relationships } of held.nodes) if (relationships?.associations?.some(joins)) relationships.associations = relationships.associations.filter((line) => !joins(line))
  }
  const hold = (id, pkg) => {
    if (waits?.id === id) return
    waits = { id, who: nameOf(pkg), ...taken(id), text: null }
    showing(engine, without, true)
    changed({ id, who: waits.who })
  }
  const over = () => { const was = waits; showing(engine, without, false); waits = null; changed(null); return was }
  /** Takes the note off this page as well: whoever deleted it did, so it is no step of this person's. */
  const takeOff = async ({ id }) => {
    ours += 1
    try { await engine.othersChange(() => doors[RUN].call(collab, [{ type: 'onNodeDeleted', data: { id, isComment: false } }])) } finally { ours -= 1 }
  }
  const field = () => engine.element?.querySelector?.(FIELD)
  const wordsOf = () => writtenIn(engine)?.draft.text ?? null

  /** goOn: nobody pressed anything (the page went offline), so the field opens again where the writing stood. */
  async function keep({ goOn: writing = false } = {}) {
    const text = waits?.text ?? wordsOf(), draft = writing ? writtenIn(engine)?.draft : null
    if (!waits?.note || waits.copyOnly || text === null) return false
    const was = over()
    if (was.from) Object.assign(was.note.options, pastBoards(was.note.options))
    engine.nodes?.one?.(was.id)?.editor?.cancelInline?.()
    await takeOff(was)
    const stands = (id) => id === was.id || Boolean(engine.nodes?.one?.(id))
    const add = { type: 'onNodeAdded', data: { id: was.id, nodeOptions: { ...was.note.options, text } } }
    const lines = was.lines.filter((line) => stands(line.parentId) && stands(line.childId)).map((line) => ({ type: 'addRelationship', data: { ...line } }))
    ours += 1
    try {
      await engine.ownStep(async () => {
        doors[RUN].call(collab, [add])
        await engine.nodes?.one?.(was.id)?.ready
        if (lines.length) doors[RUN].call(collab, lines)
      })
    } finally { ours -= 1 }
    collab.send([add, ...lines])
    if (draft) engine.resumeInlineDraft?.({ id: was.id, draft: { ...draft, since: { ...draft.since, text } } })
    return true
  }
  async function letGo() {
    const text = waits ? waits.text ?? wordsOf() ?? '' : ''
    if (waits) { const was = over(); engine.nodes?.one?.(was.id)?.editor?.cancelInline?.(); await takeOff(was) }
    return text
  }

  /** Where a card's words go as a note: where the card was, or just past the board that still stands there. */
  const pastBoards = ({ xPos, yPos, width, height }) => {
    const spot = [...boards.values()].map((past) => past({ x: xPos, y: yPos, width, height })).find(Boolean)
    return spot ? { xPos: Math.round(spot.x), yPos: Math.round(spot.y) } : { xPos, yPos }
  }
  // A board closes the field of a card that goes before it takes the card away: the words are read as it closes.
  const notes = engine.nodes, removed = notes?.remove
  let closed = null // { node, draft, copyOnly }, for this moment only
  const opened = ({ target }) => {
    if (!target?.closest?.(FIELD)) return
    const node = notes?.allNodes?.find((one) => one.editor?.isInlineEditing?.())
    if (!node || !engine.governanceOf?.(node) || Object.hasOwn(node.editor, 'cancelInline')) return
    // (asked as the field opens: the board may lose the card and the rule that lets a learner write in it at once)
    const { editor } = node, close = editor.cancelInline, copyOnly = Boolean(engine.editsWhileViewOnly?.(node))
    editor.cancelInline = function cancel(...how) {
      const now = writtenIn(engine)
      if (now?.node === node) { const it = closed = { ...now, copyOnly }; setTimeout(() => { if (closed === it) closed = null }, 0) }
      delete editor.cancelInline
      return close.apply(editor, how)
    }
  }
  if (removed) notes.remove = function remove(id, ...how) {
    const was = closed?.node?.id === id && !ours && !waits && !stopped ? closed : null
    const { width, height, backgroundColor, foregroundColor, fontColor, fontSize, fontFamily, borderColor, borderWidth, filters, shape, vectorPath } = was?.node.options ?? {}
    const { x, y } = notePos(was?.node.options ?? {}, 0)
    const look = was && { text: was.draft.since?.text ?? was.node.options.text ?? '', xPos: x, yPos: y, width, height, fontSize,
      ...(backgroundColor && backgroundColor !== 'transparent' && { backgroundColor }), ...((fontColor || foregroundColor) && { foregroundColor: fontColor || foregroundColor }), ...(typeof shape === 'string' && { shape }),
      // (a card's round corners are in its outline only: as a note it has the rounded shape, as a card dragged off its board has)
      ...(ROUND.test(vectorPath ?? '') && { shape: 'roundedrectangle' }), ...(fontFamily && { fontFamily }), ...(borderColor && { borderColor }),
      ...(Number.isFinite(borderWidth) && { borderWidth }), ...(filters?.vect && { filters: { vect: filters.vect } }) }
    const answer = removed.call(notes, id, ...how)
    if (was) { closed = null; queueMicrotask(() => goOn(id, look, was.draft, was.copyOnly)) }
    return answer
  }
  /** The field of a card that is gone goes on in a note only this page has. */
  async function goOn(from, look, draft, copyOnly) {
    if (stopped || waits || notes.one(from) || (engine.isReadOnly?.() && !copyOnly)) return
    const id = `${KEPT_NOTE}${from}-${Math.random().toString(36).slice(2, 10)}`
    waits = { id, from, copyOnly, who: agent, note: { options: { ...look, id }, relationships: { associations: [] } }, lines: [], text: null }
    showing(engine, without, true)
    ours += 1
    try {
      await engine.othersChange(() => doors[RUN].call(collab, [{ type: 'onNodeAdded', data: { id, nodeOptions: { ...look, id } } }]))
      await notes.one(id)?.ready
    } finally { ours -= 1 }
    if (waits?.id !== id) return
    if (!engine.resumeInlineDraft?.({ id, draft })) waits.text = draft.text // (no field opens on a slate that is only viewed)
    changed({ id, who: waits.who, copyOnly })
  }
  async function drawn() {
    if (!waits?.from || !notes.one(waits.from)) return
    const draft = writtenIn(engine)?.draft, was = over()
    notes.one(was.id)?.editor?.cancelInline?.()
    await takeOff(was)
    if (draft) engine.resumeInlineDraft?.({ id: was.from, draft })
  }

  /** What is left to draw of a package from others, once the note that waits is seen to. null: nothing. */
  const seen = (pkg) => {
    const { type, data } = pkg ?? {}
    if (type === 'onNodeDeleted' && data?.id) {
      if (waits?.id !== data.id && writtenIn(engine)?.node.id !== data.id) return pkg
      hold(data.id, pkg)
      return null
    }
    // (it is back: whoever deleted it took that back. It stands here already, field and all)
    if (type === 'onNodeAdded' && waits && notesIn(data).some(({ id }) => id === waits.id)) {
      const others = notesIn(data).filter(({ id }) => id !== waits.id)
      over()
      return others.length ? { ...pkg, data: { ...data, nodeOptions: others } } : null
    }
    if (type === REPLACED && typeof data?.snapshot === 'string') {
      const id = waits?.id ?? writtenIn(engine)?.node.id
      if (!id) return pkg
      const whole = JSON.parse(data.snapshot)
      if ((whole.nodes ?? []).some((note) => idOf(note) === id)) { if (waits) over(); return pkg }
      hold(id, pkg)
      // (the field goes on in the note's new copy: Slate.resumeInlineDraft)
      return waits.note ? { ...pkg, data: { ...data, snapshot: JSON.stringify({ ...whole, nodes: [...(whole.nodes ?? []), { ...waits.note, relationships: { ...waits.note.relationships, associations: [] } }] }) } } : pkg
    }
    return pkg
  }
  collab[ROOM] = function fromRoom(pkg) {
    const left = seen(pkg)
    if (left) return doors[ROOM].call(collab, left)
    collab.options?.onReceive?.(pkg) // (for all else on this page the note is gone)
    return undefined
  }
  collab[RUN] = function drawn(packages) {
    if (ours) return doors[RUN].call(collab, packages)
    const left = [packages].flat().flatMap((pkg) => {
      // The field closed by a press elsewhere, Enter or Escape, with words in it: they are kept.
      if (waits && pkg?.type === 'onNodeTextChanged' && pkg.data?.id === waits.id && engine.drawingOthersChange?.() !== true) {
        waits.text = pkg.data.text
        const id = shut = waits.id
        setTimeout(() => { if (shut === id) shut = null }, 0)
        if (!waits.copyOnly) keep()
        return []
      }
      return engine.drawingOthersChange?.() ? [seen(pkg)].filter(Boolean) : [pkg]
    })
    return left.length ? doors[RUN].call(collab, left) : undefined
  }
  // (nobody else has this note: the words its field closed with go to nobody, and into no save)
  let shut = null // the id of the one whose field closed just now
  collab[SEND] = function send(packages, ...how) {
    const left = [packages].flat().filter((pkg) => !(pkg?.type === 'onNodeTextChanged' && [waits?.id, shut].includes(pkg.data?.id ?? '')))
    return left.length ? doors[SEND].call(collab, left, ...how) : undefined
  }
  // (closed without words of its own, by Escape on an emptied field: there is nothing to keep)
  const left = () => setTimeout(() => { if (waits && waits.text === null && !field()) letGo() }, 0)
  engine.element?.addEventListener('focusout', left)
  engine.element?.addEventListener('focusin', opened)
  return {
    held: () => waits?.id ?? null,
    keep,
    letGo,
    by(name) { agent = name || null },
    boards,
    drawn,
    redraws() { ours += 1; return () => { ours -= 1 } },
    stop() {
      stopped = true
      engine.element?.removeEventListener('focusin', opened)
      if (removed) delete notes.remove
      engine.element?.removeEventListener('focusout', left)
      for (const name of [ROOM, RUN, SEND]) delete collab[name]
      if (waits) showing(engine, without, false)
    },
  }
}
