// While the slate's call is on, a note's words are never written under it. A new note opens where the call leaves room
// (slate.duringCall.spot, asked by newNote.mjs and addNote.js), and the view moves for the note a person writes in: when
// they start, as its words grow, when the call starts, grows or turns to video, and when the phone's keyboard comes. Where
// a phone has no room for all of it, the line about the microphone and the circles wait until the person is done with the
// note; the call's buttons always stay. The places themselves are api/common/clear-room.mjs's.
import { useEffect, useState } from 'react'
import { DOCK_MOVE } from '../../../api/common/corner-dock.mjs'
import { barBeside, clearRooms, moveInto, newNoteAt, placeForNote, seenCanvas } from '../../../api/common/clear-room.mjs'

const EDITOR = 'sb-inline-editor'
const TOOLS = '.sb-undo-redo, [data-people-open], .slatebox-zoom-slider, [data-corner-dock-item], [data-facilitation-bars] > *'
const PARTS = { bar: '[data-call-controls]', line: '[data-call-hint]', people: '[data-call-people]' }
const GLIDE = 160

const boxOf = (element) => {
  const box = element?.getClientRects?.().length ? element.getBoundingClientRect() : null
  return box && box.width > 0 && box.height > 0 ? box : null
}

/** The words in an open editor, and the line with its cursor. An empty one: the line its first word will be on. */
function wordsBox(box, node) {
  const all = box.getBoundingClientRect()
  const scale = all.height / (box.offsetHeight || all.height)
  const size = (parseFloat(getComputedStyle(box).fontSize) || 18) * 1.3 * scale
  const range = document.createRange()
  range.selectNodeContents(box)
  const words = box.textContent.trim() ? range.getBoundingClientRect() : null
  if (!words?.height) {
    const side = { top: all.top, bottom: all.bottom - size }[node?.options?.textYAlign] ?? (all.top + all.bottom - size) / 2
    const line = { left: all.left, right: all.right, top: side, bottom: side + size }
    return { words: line, line, size }
  }
  const picked = window.getSelection()
  const cursor = picked?.rangeCount && box.contains(picked.focusNode) ? [...picked.getRangeAt(0).getClientRects()].at(-1) : null
  return { words, size, line: cursor?.height ? cursor : { left: words.left, right: words.right, top: words.bottom - size, bottom: words.bottom } }
}

/** slate: the open slate. corner: the call's section, once it is on the page. → what waits: 'line', 'people', both or '' */
export default function useWordsInSight(slate, corner) {
  const [waits, setWaits] = useState('')
  useEffect(() => {
    const v2 = slate?.v2
    if (!corner || !v2?.element || !v2.panBy || !v2.worldToClient) return undefined
    let typing = null // the open editor's box
    let active = null // the id of the note the person writes in, until they are done with it
    let expecting = 0 // a note was just made (when): the next one selected is it
    let frame = null
    let glide = null // { x, y } still to go, in px on the screen
    let said = ''

    const zoom = () => { const [a, b] = [v2.worldToClient({ x: 0, y: 0 }), v2.worldToClient({ x: 100, y: 0 })]; return (b.x - a.x) / 100 || 1 }
    const around = () => ({
      canvas: seenCanvas(v2.element.getBoundingClientRect(), window.visualViewport),
      call: Object.fromEntries(Object.entries(PARTS).map(([part, selector]) => [part, boxOf(corner.querySelector(selector))])),
      tools: [...document.querySelectorAll(TOOLS)].map(boxOf).filter(Boolean),
    })
    const nodeOf = (id) => (id ? v2.getNode?.(id) ?? null : null)
    const measure = () => {
      const node = nodeOf(active)
      if (typing?.isConnected) return { note: typing.getBoundingClientRect(), ...wordsBox(typing, node) }
      const own = node?.options
      if (![own?.x, own?.y, own?.width, own?.height].every(Number.isFinite)) return null
      const [a, b] = [v2.worldToClient({ x: own.x, y: own.y }), v2.worldToClient({ x: own.x + own.width, y: own.y + own.height })]
      const note = { left: a.x, top: a.y, right: b.x, bottom: b.y }
      const middle = (a.y + b.y) / 2
      const words = (own.text && boxOf(node.textElement?.node)) || { left: a.x, right: b.x, top: middle - 12, bottom: middle + 12 }
      return { note, words, line: words, size: 24 }
    }
    // Where the note is read now, what waits for it, and where its bar stands when the note has no room to spare for it.
    const plan = (at, bar = null) => {
      const now = around()
      const found = placeForNote({ ...now, at })
      if (!found) return { ...now, room: null, waits: [], bar: null }
      if (found.room.whole || !bar) return { ...now, ...found, bar: null }
      for (const [wait, call] of [[found.waits, now.call], [['line', 'people'], { bar: now.call.bar }]]) {
        const left = Object.entries(call).filter(([part]) => !wait.includes(part)).map(([, box]) => box).filter(Boolean)
        const place = barBeside({ canvas: now.canvas, tools: [...now.tools, ...left], room: found.room, bar })
        if (place) return { ...now, room: found.room, waits: wait.filter((part) => now.call[part]), bar: place }
      }
      return { ...now, ...found, bar: 'none' }
    }
    const say = (list) => { const next = list.join(' '); if (next !== said) { said = next; setWaits(next) } }

    const move = (x, y) => { const z = zoom(); v2.panBy({ x: -x / z, y: -y / z }) }
    const finish = () => { if (glide) { cancelAnimationFrame(glide.frame); const { x, y } = glide; glide = null; move(x, y) } }
    const go = ({ x, y }) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || Math.hypot(x, y) < 12) { move(x, y); return }
      const mine = glide = { x, y, frame: 0 }
      const from = performance.now()
      const step = () => {
        if (glide !== mine) return
        const part = Math.min(1, (performance.now() - from) / GLIDE)
        const left = (1 - part) * (1 - part)
        const [toX, toY] = [mine.x - x * left, mine.y - y * left]
        mine.x -= toX
        mine.y -= toY
        move(toX, toY)
        if (part < 1) mine.frame = requestAnimationFrame(step)
        else glide = null
      }
      mine.frame = requestAnimationFrame(step)
    }
    let barSize = null
    /** The words of the note being written stand clear of the call: where they don't, the view moves. */
    const look = () => {
      finish()
      const at = active || typing ? measure() : null
      if (!at) { say([]); return }
      const { canvas, call, tools, room, waits: wait } = plan(at, barSize)
      say(wait)
      if (!room) return
      // Readable already, with a line's room over and under the words: the view stays as the person has it.
      const words = { left: at.words.left, right: at.words.right, top: at.words.top - at.size, bottom: at.words.bottom + at.size }
      const taken = [...tools, ...Object.entries(call).filter(([part]) => !wait.includes(part)).map(([, box]) => box)]
      if (clearRooms(canvas, taken).some((one) => words.left >= one.left && words.right <= one.right && words.top >= one.top && words.bottom <= one.bottom)) return
      const by = moveInto(room, at)
      if (Math.abs(by.x) >= 1 || Math.abs(by.y) >= 1) go(by)
    }
    const soon = () => { if (frame === null) frame = requestAnimationFrame(() => { frame = null; look() }) }

    const mine = (target) => (target?.classList?.contains(EDITOR) && v2.element.contains(target) ? target : null)
    const opened = (box) => { typing = box; active = box.closest('[data-node-id]')?.getAttribute('data-node-id') ?? active; expecting = 0; soon() }
    const onFocus = ({ target }) => { if (mine(target)) opened(target) }
    const onInput = ({ target }) => { if (mine(target)) soon() }
    const onBlur = ({ target }) => { if (typing && target === typing) { typing = null; soon() } }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('input', onInput)
    document.addEventListener('focusout', onBlur)
    window.addEventListener(DOCK_MOVE, soon)
    window.addEventListener('resize', soon)
    const view = window.visualViewport
    view?.addEventListener?.('resize', soon)
    view?.addEventListener?.('scroll', soon)
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null
    watch?.observe(v2.element)

    slate.duringCall = {
      /** Where a new note of this size (on the slate) goes: its middle, and the place it goes in, in viewport px. */
      spot({ width, height }) {
        const z = zoom()
        const size = { width: width * z, height: height * z }
        const box = v2.element.getBoundingClientRect()
        const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
        const note = { left: x - size.width / 2, right: x + size.width / 2, top: y - size.height / 2, bottom: y + size.height / 2 }
        const { room } = plan({ note, words: { ...note, top: y - 12, bottom: y + 12 } })
        expecting = performance.now()
        return room && { ...newNoteAt(room, size), room }
      },
      /** The selection's bar: where it stands clear of the words being written and of the call, 'none' for no such place, or null (where it always stands). */
      bar(selection, size) {
        const ids = selection?.ids ?? []
        if (typing && !ids.includes(active)) return null
        if (!typing && ids.length === 1 && expecting && performance.now() - expecting < 2000) { active = ids[0]; expecting = 0; soon() }
        if (!typing && (ids.length !== 1 || ids[0] !== active)) { if (active) { active = null; soon() } return null }
        if (selection.moving) return null
        if (barSize?.height !== size.height || barSize?.width !== size.width) { barSize = { width: size.width, height: size.height }; soon() }
        const at = measure()
        const { bar } = at ? plan(at, barSize) : {}
        return bar === 'none' && !typing ? null : bar ?? null
      },
    }
    window.dispatchEvent(new Event(DOCK_MOVE)) // (the selection's bar asks its place again)
    // The call has just started: a note they are writing in, or have selected, is one they are looking at.
    const open = v2.element.querySelector(`.${EDITOR}`)
    const chosen = v2.getSelectedNodes?.() ?? []
    if (open) opened(open)
    else if (chosen.length === 1) { active = chosen[0].id ?? chosen[0].options?.id ?? null; soon() }
    return () => {
      if (frame !== null) cancelAnimationFrame(frame)
      finish()
      delete slate.duringCall
      watch?.disconnect()
      view?.removeEventListener?.('resize', soon)
      view?.removeEventListener?.('scroll', soon)
      window.removeEventListener('resize', soon)
      window.removeEventListener(DOCK_MOVE, soon)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('input', onInput)
      document.removeEventListener('focusout', onBlur)
      window.dispatchEvent(new Event(DOCK_MOVE))
    }
  }, [slate, corner])
  return waits
}
