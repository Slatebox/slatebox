// Adding cards where the board is (first-timers' walk, 2026-12-28: nothing on a board showed how to add a card; a press on a
// column's free room and then typing wrote into the column's NAME, and typing with a card selected hung the words on its end).
// - "+ Add a card" stands under each column's last card, where the new card will be. A press on it, or on the column's free
//   room, opens an empty card there: Enter keeps it and opens the next, a press elsewhere keeps it, Escape leaves nothing.
// - Typing with one card selected starts its words anew, as a double press does (Undo brings them back).
// - Typing reaches a column's name only when the name itself was pressed.
// It is drawn on the canvas, in the board's own units, so it moves and scales with it, and never into a file
// (data-export-never). Fetched only for whoever may change the board.
import { cardSlots, cardWords, withNewCard } from '../../../api/common/lane-add.mjs'
import { seenCanvas } from '../../../api/common/clear-room.mjs'

const SVG = 'http://www.w3.org/2000/svg'
const EDITOR = 'sb-inline-editor' // the engine's own name for its box: it selects nothing under an open one, and leaving saves it
const TAP = 6 // px a press may move and still be a press
const PILL = 44
const ROOM = 24 // px of the screen kept free around the card being written
const make = (name, attrs = {}, words) => {
  const el = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  if (words) el.textContent = words
  return el
}
const px = (n) => Math.round(n * 100) / 100

/**
 * engine: the page's slate. board: the attached board. names: its notes' names (workshopNodeIds.of). look(made, layout): the
 * note the new card will be, so the empty card looks like it. add(laneId, label): adds it; why not, or null.
 * refuse(laneId, reason): says on the column why it takes no card.
 */
export function attachLaneAdd({ engine, board, names, kit = null, look, add, refuse }) {
  const host = engine.element, page = host.ownerDocument, root = engine.canvas.node
  const layer = make('g', { 'data-lane-add': '', 'data-export-never': '' })
  let on = false, slots = [], drawn = null, open = null, press = null, opened = null, nameOf = null, typed = null

  /** The second press of a double press that just opened a card: at the same place, a moment later, nothing typed yet. */
  const again = (event) => Boolean(open && opened && !open.card.textContent && Date.now() - opened.at < 450 && Math.hypot(event.clientX - opened.x, event.clientY - opened.y) <= 2 * TAP)
  /** A card picked up by a press waits for the column to go to (the engine lights them): the board is about that card then. */
  const inHand = () => Boolean(root.querySelector('[data-drop-cues]'))
  /** Put it down, still selected: the engine does so once it is told (a microtask later) that another note is selected. */
  function putDown(node) {
    const other = noteOf(board.value.lanes.map((lane) => names.lane(lane.id)).find(noteOf))
    const quietly = (one) => (engine.withoutAnnouncements ? engine.withoutAnnouncements(() => engine.selectNodes([one])) : engine.selectNodes([one]))
    if (!other) return
    quietly(other)
    queueMicrotask(() => { if (noteOf(node.id) === node) quietly(node) })
  }
  const noteOf = (id) => (id && engine.nodes?.one?.(id)) || null
  const isCard = (id) => Boolean(id) && board.value.cards.some((card) => names.card(card.id) === id)
  const slotOf = (laneId) => slots.find((one) => one.laneId === laneId)
  const laneName = (laneId) => board.value.lanes.find((lane) => lane.id === laneId)?.label ?? ''

  function draw(show = on) {
    on = show
    const now = JSON.stringify([on, board.origin, board.layout, board.value, open?.laneId ?? null])
    if (now === drawn && layer.parentNode === root) return
    drawn = now
    slots = on ? cardSlots(board.value, board.layout, kit) : []
    layer.setAttribute('transform', `translate(${board.origin.x} ${board.origin.y})`)
    for (const old of layer.querySelectorAll('[data-add-card]')) old.remove()
    for (const { laneId, slot, reason, bin } of slots) {
      if (!slot || reason || bin || open?.laneId === laneId) continue
      const button = make('g', { 'data-add-card': laneId, role: 'button', tabindex: '0', 'aria-label': `Add a card to ${laneName(laneId)}` })
      button.append(make('rect', { x: px(slot.x), y: px(slot.y), width: px(slot.width), height: PILL, rx: 8 }),
        make('text', { x: px(slot.x + slot.width / 2), y: px(slot.y + PILL / 2), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '+ Add a card'))
      layer.append(button)
    }
    if (open) place()
    if (layer.parentNode !== root || root.lastChild !== layer) root.append(layer)
  }

  // ─── The empty card ──────────────────────────────────────────────

  function place() {
    const slot = slotOf(open.laneId)?.slot
    if (slot) for (const key of ['x', 'y', 'width', 'height']) open.box.setAttribute(key, px(slot[key]))
  }
  /** The card being written stands on the screen, above a phone's keyboard: where it does not, the view moves just enough. */
  function inSight() {
    const seen = open && seenCanvas(host.getBoundingClientRect(), page.defaultView.visualViewport)
    if (!seen) return
    const at = open.card.getBoundingClientRect(), a = engine.clientToWorld({ x: 0, y: 0 }), b = engine.clientToWorld({ x: 100, y: 0 })
    const by = (from, to, low, high) => (from < low + ROOM ? low + ROOM - from : to > high - ROOM ? Math.max(high - ROOM - to, low + ROOM - from) : 0)
    const x = by(at.left, at.right, seen.left, seen.right), y = by(at.top, at.bottom, seen.top, seen.bottom), world = (b.x - a.x) / 100
    if (Math.abs(x) >= 1 || Math.abs(y) >= 1) engine.panBy({ x: -x * world, y: -y * world })
  }
  function openIn(laneId, first = '') {
    if (open) keep()
    const at = slotOf(laneId), made = at?.slot && !at.reason ? withNewCard(board.value, laneId, 'New card') : null
    if (!made?.workshop) { if (at) refuse(laneId, at.reason ?? made?.reason); return false }
    const note = look(made.workshop, names.card(made.cardId)) ?? {}
    const box = make('foreignObject', { style: 'overflow:visible' }), card = page.createElement('div')
    card.className = EDITOR + ' sb-new-card'
    card.setAttribute('contenteditable', 'true')
    card.setAttribute('role', 'textbox')
    card.setAttribute('aria-label', `New card in ${laneName(laneId)}`)
    card.setAttribute('data-hint', 'New card')
    card.setAttribute('enterkeyhint', 'done')
    Object.assign(card.style, { fontFamily: `${note.fontFamily ?? 'Manrope'}, sans-serif`, fontSize: `${note.fontSize ?? 16}px`, color: note.fontColor ?? note.foregroundColor ?? '#1d2b2a',
      backgroundColor: note.backgroundColor ?? '#fffdf6' })
    card.textContent = first
    box.append(card)
    open = { laneId, box, card }
    listen(card)
    layer.append(box)
    draw()
    engine.clearSelection?.()
    card.focus({ preventScroll: true })
    const range = page.createRange()
    range.selectNodeContents(card)
    range.collapse(false)
    const caret = page.getSelection()
    caret?.removeAllRanges()
    caret?.addRange(range)
    inSight()
    return true
  }
  function shut() {
    const was = open
    open = null
    was?.box.remove()
    draw()
    return was
  }
  /** Keep what was typed as a card; `next`: then open the one after it. Nothing typed leaves nothing. */
  function keep(next = false) {
    if (!open) return
    const { laneId, card } = open, words = cardWords(card.innerText ?? card.textContent)
    // the column filled up meanwhile (someone else's card): what was typed stays, for the person to take along
    const full = next && words && withNewCard(board.value, laneId, words).reason
    if (full) { refuse(laneId, full); return }
    shut()
    if (!words) return
    const reason = add(laneId, words)
    if (reason) { refuse(laneId, reason); return }
    draw()
    if (next && !slotOf(laneId)?.reason) openIn(laneId)
  }
  function listen(card) {
    const mine = () => open?.card === card
    card.addEventListener('keydown', (event) => {
      event.stopPropagation()
      // Enter and Escape of an input method choose or drop its words
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') { event.preventDefault(); if (mine()) shut() }
      if (event.key === 'Enter') { event.preventDefault(); if (mine() && !event.repeat) keep(true) }
    })
    // a phone's keyboard may ask for a new line without saying Enter
    card.addEventListener('beforeinput', (event) => {
      if (event.inputType !== 'insertParagraph' && event.inputType !== 'insertLineBreak') return
      event.preventDefault()
      if (mine()) keep(true)
    })
    card.addEventListener('paste', (event) => {
      event.preventDefault()
      event.stopPropagation()
      page.execCommand('insertText', false, cardWords(event.clipboardData?.getData('text/plain')))
    })
    card.addEventListener('blur', () => { if (mine()) keep() })
  }

  // ─── Presses ─────────────────────────────────────────────────────

  const within = (event) => event.target instanceof page.defaultView.Element && host.contains(event.target)
  /** The column whose free room (under its name) is at a press on the bare canvas, or null. */
  function roomAt(event) {
    if (!on || !within(event) || inHand() || engine.isDrawingLine?.() || event.target.closest('[data-node-id], [data-connection-id], [data-lane-add], [role="button"], [data-rule-controls]')) return null
    // With something else selected a press on the canvas lets it go, as anywhere on the slate (the card just written is done with).
    const lanes = new Set(board.value.lanes.map((lane) => names.lane(lane.id)))
    if (engine.getSelectedLine?.() || (engine.getSelectedNodes?.() ?? []).some((node) => !lanes.has(node.id) && node.id !== typed)) return null
    const { x, y } = engine.clientToWorld({ x: event.clientX, y: event.clientY })
    const at = { x: x - board.origin.x, y: y - board.origin.y }
    return slots.find(({ column }) => at.x >= column.x && at.x <= column.x + column.width && at.y >= column.top && at.y <= column.y + column.height)?.laneId ?? null
  }
  function onDown(event) {
    press = null
    if (!within(event)) return
    nameOf = event.target.closest('[data-node-id]')?.getAttribute('data-node-id') ?? ''
    if (nameOf) typed = null
    if (open?.card.contains(event.target)) return
    const button = event.target.closest('[data-add-card]')
    if (event.button !== 0 || event.isPrimary === false) return
    // it stays open, and makes no note under it
    if (again(event)) { event.preventDefault(); return }
    const wrote = Boolean(open || host.querySelector('.' + EDITOR)) // that press ends the writing, no more
    if (open) keep()
    const laneId = layer.contains(button) ? button.getAttribute('data-add-card') : wrote ? null : roomAt(event)
    if (laneId) press = { laneId, id: event.pointerId, x: event.clientX, y: event.clientY, button: Boolean(button) }
    // a card on its way somewhere passes over the board: the buttons step aside
    else if (nameOf) press = { drag: true, id: event.pointerId, x: event.clientX, y: event.clientY }
  }
  function onMove(event) {
    if (!press || event.pointerId !== press.id || Math.hypot(event.clientX - press.x, event.clientY - press.y) <= TAP) return
    if (press.drag) layer.setAttribute('data-aside', '')
    else press = null
  }
  function onUp(event) {
    const was = press
    press = null
    layer.removeAttribute('data-aside')
    if (!was?.laneId || event.pointerId !== was.id || event.type === 'pointercancel') return
    opened = { at: Date.now(), x: event.clientX, y: event.clientY }
    openIn(was.laneId)
  }
  // The press on a button is the button's: the canvas starts no pan, box or drag with it.
  const hold = (event) => { if (event.target.closest?.('[data-add-card]') || again(event.touches?.[0] ?? event)) { event.stopPropagation(); if (event.type !== 'touchstart') event.preventDefault() } }
  const onKeyOnButton = (event) => {
    const button = event.target.closest?.('[data-add-card]')
    if (!button || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    event.stopPropagation()
    openIn(button.getAttribute('data-add-card'))
  }

  // ─── Typing ──────────────────────────────────────────────────────

  // Heard before the engine's own keys (it adds a key to the end of the selected note's words).
  function onKey(event) {
    if (event.key === 'Tab' || event.key.startsWith?.('Arrow')) { nameOf = null; return }
    if (event.defaultPrevented || event.isComposing || (event.key.length !== 1 && event.key !== 'Enter') || event.key === '?' || event.ctrlKey || event.metaKey || event.altKey) return
    const chosen = engine.getSelectedNodes?.() ?? [], node = chosen[0]
    if (chosen.length !== 1 || !node.canEditTextInline?.() || node.editor?.isInlineEditing?.()) return
    const { target } = event, onNote = Boolean(node.svgGroup?.node.contains(target))
    if (!onNote && ![page.body, page.documentElement, host, root].includes(target)) return
    const card = board.value.cards.find((one) => names.card(one.id) === node.id)
    const lane = !card && board.value.lanes.find((one) => names.lane(one.id) === node.id)
    // A name chosen by its own press or by the keyboard is typed into; one chosen from its column's room is not.
    if (!card && (!lane || nameOf === null || nameOf === node.id)) return
    // Enter opens a selected card's words, Space on a card chosen from the keyboard is the engine's: both as they were
    if (card && (event.key === 'Enter' || (event.key === ' ' && onNote))) return
    event.preventDefault()
    event.stopPropagation()
    if (lane) { openIn(lane.id, event.key === 'Enter' ? '' : event.key.trim()); return }
    const { key } = event, text = node.options.text ?? ''
    node.editor.startInline(key === ' ' ? { caret: 'all' } : { text: key, caret: 'end', heldKey: key, since: { text } })
  }
  // A card whose words were written after a press on it is done with once they are: with the focus back on it the engine picks
  // it up again (for the keyboard), and the next press on a column would carry it there.
  const cardOf = (event) => { const id = event.target.classList?.contains(EDITOR) && event.target.closest('[data-node-id]')?.getAttribute('data-node-id'); return isCard(id) ? id : null }
  const onEditorIn = (event) => { typed = cardOf(event) ?? typed }
  function onEditorOut(event) {
    const id = cardOf(event)
    if (!id || nameOf !== id) return
    setTimeout(() => {
      const node = noteOf(id), chosen = engine.getSelectedNodes?.() ?? []
      if (layer.parentNode && node && chosen.length === 1 && chosen[0] === node && !host.querySelector('.' + EDITOR)) putDown(node)
    }, 0)
  }

  const listeners = [[page, 'pointerdown', onDown], [page, 'pointermove', onMove], [page, 'pointerup', onUp], [page, 'pointercancel', onUp], [page, 'keydown', onKey],
    [host, 'mousedown', hold], [host, 'touchstart', hold], [host, 'dblclick', hold], [host, 'keydown', onKeyOnButton], [host, 'focusin', onEditorIn], [host, 'focusout', onEditorOut]]
  for (const [target, type, run] of listeners) target.addEventListener(type, run, { capture: true, passive: false })
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => setTimeout(() => { if (layer.parentNode) draw() }, 60)) : null
  sized?.observe(host)
  const view = page.defaultView.visualViewport
  view?.addEventListener('resize', inSight)

  return {
    draw,
    /** The card being written is kept, then everything goes. */
    destroy() {
      if (open) keep()
      for (const [target, type, run] of listeners) target.removeEventListener(type, run, { capture: true })
      sized?.disconnect()
      view?.removeEventListener('resize', inSight)
      layer.remove()
    },
  }
}
