// Adding cards where the board is (first-timers' walk, 2026-12-28: nothing on a board showed how to add a card; a press on a
// column's free room and then typing wrote into the column's NAME, and typing with a card selected hung the words on its end).
// - "+ Add a card" stands under each column's last card, where the new card will be. A press on it, or on the column's free
//   room, opens an empty card there: Enter keeps it and opens the next, a press elsewhere keeps it, Escape leaves nothing.
// - A card the board does not take (too long, the column full meanwhile, offline) stays open with every word, however it was
//   left, and says why; one the server refuses later opens again (giveBack).
// - Typing with one card selected starts its words anew, as a double press does (Undo brings them back).
// - Typing reaches a column's name only when the name itself was pressed.
// It is drawn on the canvas, in the board's own units, so it moves and scales with it, and never into a file
// (data-export-never). Fetched only for whoever may change the board.
import { cardSlots, cardWords, withNewCard, wordsLeft } from '../../../api/common/lane-add.mjs'
import { canvasReserve, canvasSeen } from '../../../api/client/canvas-reserve.mjs'
import { CLEAR, clearRooms, moveInto, roomFor } from '../../../api/common/clear-room.mjs'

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
/** The words' color and the ring's on a column: by the column's own color, which stays as it is in the dark theme. */
const inkOn = (color) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color ?? '')?.[1]
  if (!hex) return null
  const [r, g, b] = [0, 2, 4].map((at) => (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? ['#3d4b46', '#1f4a3a'] : ['#e6ebe8', '#f6cf86']
}
const px = (n) => Math.round(n * 100) / 100

/**
 * engine: the page's slate. board: the attached board. names: its notes' names (workshopNodeIds.of). look(made, layout): the
 * note the new card will be, so the empty card looks like it. add(laneId, label): adds it; why not, or null.
 * refuse(laneId, reason): says on the column why it takes no card. → { draw(show, focused): focused, the board is the one in focus, giveBack(laneId, words, reason),
 * refused(laneId): the column says why it took no card, its button steps aside meanwhile, destroy() }
 */
export function attachLaneAdd({ engine, board, names, kit = null, look, add, refuse }) {
  const host = engine.element, page = host.ownerDocument, root = engine.canvas.node
  const layer = make('g', { 'data-lane-add': '', 'data-export-never': '' })
  let on = false, slots = [], drawn = null, open = null, press = null, opened = null, nameOf = null, typed = null, written = null, keeping = false, closing = false
  const back = [], hushed = new Map() // [laneId, words, reason] of cards the server did not take, waiting to be opened again

  /** The second press of a double press that just opened a card: at the same place, a moment later, nothing typed yet. */
  const again = (event) => Boolean(open && opened && !open.card.textContent && Date.now() - opened.at < 450 && Math.hypot(event.clientX - opened.x, event.clientY - opened.y) <= 2 * TAP)
  /** A card picked up by a press waits for the column to go to (the engine lights them): the board is about that card then. */
  const inHand = () => Boolean(root.querySelector('[data-drop-cues]'))
  /** The pen, or a line being drawn, takes every press on the canvas for itself. */
  const drawing = () => Boolean(engine._inkTool || engine.isDrawingLine?.())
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

  /** The colors a button or a card being written takes on its column. */
  function tint(el, laneId) {
    const { backgroundColor, opacity } = noteOf(names.column(laneId))?.options ?? {}, ink = (opacity ?? 1) > 0.5 ? inkOn(backgroundColor) : null
    if (ink) { el.style.setProperty('--sb-add-ink', ink[0]); el.style.setProperty('--sb-add-ring', ink[1]) }
  }
  function draw(show = on, focused = false) {
    on = show
    layer.toggleAttribute('data-workshop-focused', focused)
    const now = JSON.stringify([on, board.origin, board.layout, board.value, open?.laneId ?? null])
    if (now === drawn && layer.parentNode === root) return
    drawn = now
    const at = page.activeElement?.closest?.('[data-add-card]'), held = layer.contains(at) ? at.getAttribute('data-add-card') : null
    slots = on ? cardSlots(board.value, board.layout, kit) : []
    layer.setAttribute('transform', `translate(${board.origin.x} ${board.origin.y})`)
    for (const old of layer.querySelectorAll('[data-add-card]')) old.remove()
    for (const { laneId, slot, reason, bin } of slots) {
      if (!slot || reason || bin || open?.laneId === laneId) continue
      const button = make('g', { 'data-add-card': laneId, role: 'button', tabindex: '0', 'aria-label': `Add a card to ${laneName(laneId)}` })
      button.append(make('rect', { x: px(slot.x), y: px(slot.y), width: px(slot.width), height: PILL, rx: 8 }),
        make('text', { x: px(slot.x + slot.width / 2), y: px(slot.y + PILL / 2), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, '+ Add a card'))
      tint(button, laneId)
      button.toggleAttribute('data-hushed', hushed.has(laneId))
      layer.append(button)
    }
    if (open) place()
    // While a card is being written the layer stays where it is: moving it takes the focus from the card, and the rest of what
    // is typed would go nowhere. It is on top again once the card is closed.
    if (layer.parentNode !== root || (!open && root.lastChild !== layer)) root.append(layer)
    if (held) toButton(held)
    if (!closing) openBack()
  }
  /** The keyboard's place, once a card is closed: its column's button (a full column has none: the next one). */
  const toButton = (laneId) => ([...layer.querySelectorAll('[data-add-card]')].find((one) => one.getAttribute('data-add-card') === laneId) ?? layer.querySelector('[data-add-card]'))?.focus({ preventScroll: true })

  // ─── The empty card ──────────────────────────────────────────────

  function place() {
    const slot = room(slotOf(open.laneId))
    if (slot) for (const key of ['x', 'y', 'width', 'height']) open.box.setAttribute(key, px(slot[key]))
  }
  /**
   * The card being written, with the line under it, stands on the screen: above a phone's keyboard, and clear of what lies over the
   * canvas (on a phone the line ended under the zoom bar). Where it does not, the view moves just enough.
   */
  function inSight() {
    const seen = open && canvasSeen(host, page.defaultView)
    if (!seen) return
    const edge = ROOM - CLEAR, { left, top, right, bottom } = open.card.getBoundingClientRect()
    const note = { left, top, right, bottom: open.say.textContent ? open.say.getBoundingClientRect().bottom : bottom }
    const room = roomFor(clearRooms({ left: seen.left + edge, top: seen.top + edge, right: seen.right - edge, bottom: seen.bottom - edge }, canvasReserve.taken()), { note, words: note, line: note })
    if (!room) return
    const a = engine.clientToWorld({ x: 0, y: 0 }), b = engine.clientToWorld({ x: 100, y: 0 }), { x, y } = moveInto(room, { note }), world = (b.x - a.x) / 100
    if (Math.abs(x) >= 1 || Math.abs(y) >= 1) engine.panBy({ x: -x * world, y: -y * world })
  }
  /** Where a card of a column is written: its next place, or the foot of a column that shows none. */
  const room = (at) => at?.slot ?? (at ? { x: at.column.x + 8, y: at.column.y + at.column.height - 84, width: at.column.width - 16, height: 76 } : null)
  /** `given`: the words of a card the board did not take, opened again whether or not the column has room now. */
  function openIn(laneId, first = '', given = false, why = null) {
    // the one that is open and cannot be added comes first
    if (open && !keep(false, false)) { open.card.focus({ preventScroll: true }); return false }
    const at = slotOf(laneId), made = at?.slot && !at.reason ? withNewCard(board.value, laneId, 'New card') : null
    if (!made?.workshop && !given) { if (at) refuse(laneId, at.reason ?? made?.reason); return false }
    const note = (made?.workshop && look(made.workshop, names.card(made.cardId))) ?? {}
    const box = make('foreignObject', { style: 'overflow:visible' }), card = page.createElement('div'), say = page.createElement('div')
    say.className = 'sb-new-card-say'
    say.setAttribute('role', 'status')
    card.className = EDITOR + ' sb-new-card'
    card.setAttribute('contenteditable', 'true')
    card.setAttribute('role', 'textbox')
    card.setAttribute('aria-label', `New card in ${laneName(laneId)}`)
    card.setAttribute('data-hint', 'New card')
    card.setAttribute('enterkeyhint', 'done')
    Object.assign(card.style, { fontFamily: `${note.fontFamily ?? 'Manrope'}, sans-serif`, fontSize: `${note.fontSize ?? 16}px`, color: note.fontColor ?? note.foregroundColor ?? '#1d2b2a',
      backgroundColor: note.backgroundColor ?? '#fffdf6' })
    card.textContent = first
    tint(card, laneId)
    box.append(card, say)
    open = { laneId, box, card, say }
    count(why)
    listen(card)
    layer.append(box)
    draw()
    // (a card given back while the person writes somewhere else on the page waits there for them)
    if (given && page.activeElement && page.activeElement !== page.body && !host.contains(page.activeElement)) return true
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
    closing = true
    draw()
    closing = false
    return was
  }
  const wordsNow = () => cardWords(open.card.innerText ?? open.card.textContent)
  /** What stands under the card: how much of its room is used, or why it was not added. */
  function count(reason = null) {
    const left = wordsLeft(wordsNow())
    open.say.toggleAttribute('data-over', Boolean(reason || left?.over))
    const text = left?.over ? left.text : reason ?? left?.text ?? ''
    if (open.say.textContent !== text) open.say.textContent = text
  }
  /**
   * Keep what was typed as a card; `next`: then open the one after it. Nothing typed leaves nothing. → whether it is closed: a
   * card the board does not take stays open with every word and says why, however it was left.
   */
  function keep(next = false, more = true) {
    if (!open || keeping) return !open
    const { laneId } = open, words = wordsNow(), long = wordsLeft(words)
    keeping = true
    let reason = null
    try { reason = words ? (long?.over ? long.text : add(laneId, words)) : null } finally { keeping = false }
    // (said under the card alone: the column's own sentence would stand half behind it)
    if (reason) { count(reason); return false }
    shut()
    if (next && words && !slotOf(laneId)?.reason) openIn(laneId)
    else if (more) openBack()
    return true
  }
  /** The next card that was given back, once nothing is being written. */
  function openBack() {
    if (open || keeping || !on || !back.length || !slots.length) return
    const [laneId, words, why] = back.shift()
    openIn(slotOf(laneId) ? laneId : slots[0]?.laneId, words, true, why)
  }
  function listen(card) {
    const mine = () => open?.card === card
    card.addEventListener('keydown', (event) => {
      event.stopPropagation()
      // Enter and Escape of an input method choose or drop its words
      if (event.isComposing || event.keyCode === 229) return
      const { laneId } = open ?? {}
      if (event.key === 'Escape') { event.preventDefault(); if (mine()) { shut(); toButton(laneId); openBack() } }
      if (event.key === 'Tab') { event.preventDefault(); if (mine() && keep(false, false)) { toButton(laneId); openBack() } }
      if (event.key === 'Enter') { event.preventDefault(); if (mine() && !event.repeat) keep(true) }
    })
    card.addEventListener('input', () => { if (mine()) { count(); inSight() } })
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
  /** On the drawing itself: what lies over it (a bar that asks to keep or discard, the zoom buttons, Undo) stands in the canvas too, and its presses are its own. */
  const bare = (event) => within(event) && (root.contains(event.target) || event.target.contains(root))
  /** The column whose free room (under its name) is at a press on the bare canvas, or null. */
  function roomAt(event) {
    if (!on || !bare(event) || inHand() || event.target.closest('[data-node-id], [data-connection-id], [data-lane-add], [role="button"], [data-rule-controls]')) return null
    // With something else selected a press on the canvas lets it go, as anywhere on the slate (the card just written is done with).
    const lanes = new Set(board.value.lanes.map((lane) => names.lane(lane.id)))
    if (engine.getSelectedLine?.() || (engine.getSelectedNodes?.() ?? []).some((node) => !lanes.has(node.id) && node.id !== typed)) return null
    const { x, y } = engine.clientToWorld({ x: event.clientX, y: event.clientY })
    const at = { x: x - board.origin.x, y: y - board.origin.y }
    return slots.find(({ column }) => at.x >= column.x && at.x <= column.x + column.width && at.y >= column.top && at.y <= column.y + column.height)?.laneId ?? null
  }
  function onDown(event) {
    press = null
    written = null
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
    if (drawing()) return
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
  const hold = (event) => { if (drawing()) return; if (event.target.closest?.('[data-add-card]') || again(event.touches?.[0] ?? event)) { event.stopPropagation(); if (event.type !== 'touchstart') event.preventDefault() } }
  const onKeyOnButton = (event) => {
    const button = event.target.closest?.('[data-add-card]')
    // (each board on the slate hears every key: a button is its own board's)
    if (!layer.contains(button) || (event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    event.stopPropagation()
    openIn(button.getAttribute('data-add-card'))
  }

  // ─── Typing ──────────────────────────────────────────────────────

  // Heard before the engine's own keys (it adds a key to the end of the selected note's words).
  function onKey(event) {
    written = null
    // a card that stayed open without the focus (it could not be added) goes with Escape too
    if (open && event.key === 'Escape' && [page.body, page.documentElement, host, root].includes(event.target)) { const { laneId } = open; shut(); toButton(laneId); openBack(); return }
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
  // A card whose words are written after a press on it is not on its way anywhere: it is put down as the writing starts, so the
  // press that ends the writing finds none in hand. With the focus back on it the engine would pick it up again (for the
  // keyboard), so the focus goes on to the page in that same moment.
  const cardOf = (event) => { const id = event.target.classList?.contains(EDITOR) && event.target.closest('[data-node-id]')?.getAttribute('data-node-id'); return isCard(id) ? id : null }
  function onEditorIn(event) {
    const id = cardOf(event)
    if (!id) return
    typed = id
    if (nameOf === id && noteOf(id)) putDown(noteOf(id))
  }
  const onEditorOut = (event) => { const id = cardOf(event); if (id && nameOf === id) written = id }
  const onBackOnCard = (event) => { if (written && event.target.closest?.('[data-node-id]')?.getAttribute('data-node-id') === written && !event.target.classList.contains(EDITOR)) event.target.blur() }

  // Presses are heard on the window, before an editor that ends with them closes.
  const listeners = [[page.defaultView, 'pointerdown', onDown], [page, 'pointermove', onMove], [page, 'pointerup', onUp], [page, 'pointercancel', onUp], [page, 'keydown', onKey],
    [host, 'mousedown', hold], [host, 'touchstart', hold], [host, 'dblclick', hold], [host, 'keydown', onKeyOnButton], [host, 'focusin', onEditorIn], [host, 'focusout', onEditorOut]]
  for (const [target, type, run] of listeners) target.addEventListener(type, run, { capture: true, passive: false })
  page.addEventListener('focusin', onBackOnCard) // after the engine's own
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => setTimeout(() => { if (layer.parentNode) draw() }, 60)) : null
  sized?.observe(host)
  const view = page.defaultView.visualViewport
  view?.addEventListener('resize', inSight)

  return {
    draw,
    /** The server did not take a card that was added here: it opens again with its words, after the one being written. */
    giveBack(laneId, words, reason = null) {
      back.push([laneId, words, reason])
      if (open && !wordsNow()) shut()
      openBack()
    },
    /** The column says for a moment why it took no card (the engine's own sentence): its button is not written over it. */
    refused(laneId) {
      clearTimeout(hushed.get(laneId))
      const show = (hush) => { for (const button of layer.querySelectorAll('[data-add-card]')) if (button.getAttribute('data-add-card') === laneId) button.toggleAttribute('data-hushed', hush) }
      hushed.set(laneId, setTimeout(() => { hushed.delete(laneId); show(false) }, 1600))
      show(true)
    },
    /** The card being written is kept, then everything goes. */
    destroy() {
      back.length = 0
      for (const timer of hushed.values()) clearTimeout(timer)
      if (open) keep()
      for (const [target, type, run] of listeners) target.removeEventListener(type, run, { capture: true })
      page.removeEventListener('focusin', onBackOnCard)
      sized?.disconnect()
      view?.removeEventListener('resize', inSight)
      layer.remove()
    },
  }
}
