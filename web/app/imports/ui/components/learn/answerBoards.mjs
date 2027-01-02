// A course's questions on the page (Slatebox Learn): what the engine's board does not do by itself for a board drawn as
// answers to choose (api/common/learn/answer-view.mjs). Both course players use it, the learner's and the builder's
// preview. For every such board it keeps
//   its style      the waiting column out of sight, the open marks, the accent edge on the chosen answer (answerStyle)
//   its names      what a screen reader hears, written again after each redraw: the engine counts the open marks as cards
//   its presses    a press on an answer (under 6 px of movement, one finger) chooses it; a drag or a pan never does
//   its station    as tall as the board draws now (the presenter's fit)
//   its place      over its station's plate: a column that stands past the plate's foot (the waiting one, a phone's second
//                  row of answers before the plate has grown) is left behind the plate by the engine, which puts a frame
//                  behind only what it holds, and the board's own line of words, drawn just before its first note, went
//                  with it, out of sight
import { answerLayout, answerNames, answerStyle, drawnAsAnswers, unusedRoom } from '../../../api/common/learn/answer-view.mjs'

const STILL = 6

/**
 * `host` the stage's element; `current()` the component being answered; `onPress(laneId)` its answer pressed.
 * → { show(ctl, spec, view), dress(spec, view), moved(), destroy() }
 */
export function answerBoards(host, { current = () => null, onPress = () => {} } = {}) {
  const doc = host.ownerDocument
  const win = doc.defaultView
  const sheet = doc.createElement('style')
  sheet.setAttribute('data-answer-boards', '')
  host.appendChild(sheet)
  // by component: { spec, scope, view, css, names, columns }, and every note's words by the id it is drawn with
  const worn = new Map()
  const names = new Map()
  const paint = () => { const css = [...worn.values()].map((one) => one.css).join('\n'); if (sheet.textContent !== css) sheet.textContent = css }
  const nameOne = (g) => {
    const id = g?.getAttribute?.('data-node-id')
    if (!names.has(id)) return
    const words = names.get(id)
    if (words === null) { if (g.getAttribute('aria-hidden') !== 'true') g.setAttribute('aria-hidden', 'true'); return }
    g.removeAttribute('aria-hidden')
    if (g.getAttribute('aria-label') !== words) g.setAttribute('aria-label', words)
  }
  const named = (id) => host.querySelector(`g[data-node-id="${id}"]`)
  const stack = (one) => {
    const plate = one?.spec.plate && named(one.spec.plate)
    const under = plate ? one.columns.map(named).filter((g) => g && g.parentNode === plate.parentNode && g.compareDocumentPosition(plate) & 4) : []
    if (!under.length) return
    const words = [...plate.parentNode.children].find((g) => g.hasAttribute('data-board-chrome') && !g.hasAttribute('data-board-badges') && g.getAttribute('data-board-scope') === one.scope)
    plate.after(...(words ? [words, ...under] : under))
  }
  // only what a redraw touched is looked at: a course's slate has thousands of notes
  const watch = typeof win?.MutationObserver === 'function' ? new win.MutationObserver((records) => {
    if (!names.size) return
    for (const record of records) {
      if (record.type === 'attributes') { nameOne(record.target); continue }
      for (const added of record.addedNodes) {
        if (added.nodeType !== 1) continue
        nameOne(added)
        const id = added.getAttribute?.('data-node-id')
        if (id) for (const one of worn.values()) if (one.columns.includes(id) || id === one.spec.plate) stack(one)
        for (const g of added.querySelectorAll?.('g[data-node-id]') || []) nameOne(g)
      }
    }
  }) : null
  watch?.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] })

  function dress(spec, view) {
    const was = worn.get(spec.id)
    for (const note of was?.names.keys() || []) names.delete(`${was.scope}:${note}`)
    const css = drawnAsAnswers(view) && spec.scope ? answerStyle(view, spec.scope) : ''
    if (css) {
      const words = answerNames(view, spec.model)
      const one = { spec, scope: spec.scope, view, css, names: words, columns: view.lanes.map((lane) => `${spec.scope}:column-${lane.id}`) }
      worn.set(spec.id, one)
      stack(one)
      for (const [note, one] of words) names.set(`${spec.scope}:${note}`, one)
      for (const g of host.querySelectorAll(`g[data-node-id^="${spec.scope}:"]`)) nameOne(g)
    } else worn.delete(spec.id)
    paint()
  }

  let press = null
  let boardMoved = false
  const onDown = (event) => {
    boardMoved = false
    press = press || !event.isPrimary || event.button > 0 ? null : { id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target }
  }
  const onMove = (event) => { if (press && press.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= (event.pointerType === 'touch' ? 8 : STILL)) press = null }
  const onUp = (event) => {
    const was = press
    press = null
    const one = worn.get(current())
    if (!was || !one || was.id !== event.pointerId || event.type === 'pointercancel') return
    if (was.target?.closest?.('button,a,input,textarea,[data-learn-controls],[data-learn-gate]')) return
    const lane = one.view.lanes.find(({ id }) => {
      if (id === one.view.quiz.tray) return false
      const box = host.querySelector(`g[data-node-id="${one.scope}:column-${id}"]`)?.getBoundingClientRect()
      return box && was.x >= box.left && was.x <= box.right && was.y >= box.top && was.y <= box.bottom
    })
    // after the engine has heard the same press (a chip it picked up, a place it was put): its own move stands
    if (lane) setTimeout(() => { if (!boardMoved) onPress(lane.id) }, 0)
  }
  host.addEventListener('pointerdown', onDown, true)
  host.addEventListener('pointermove', onMove, true)
  host.addEventListener('pointerup', onUp, true)
  host.addEventListener('pointercancel', onUp, true)

  const laid = new Set()
  return {
    dress,
    /** The board of `spec` drawn as `view` in the presenter `ctl`, and its station as tall as that. */
    show(ctl, spec, view) {
      const board = ctl?.board?.(spec.id)
      if (!board) return
      const layout = answerLayout(spec, view)
      // (a check of several questions may turn from answers to choose to pieces to place, and back)
      if (drawnAsAnswers(view)) laid.add(spec.id)
      if (laid.has(spec.id)) board.setLayout?.(layout || {})
      board.update(view)
      dress(spec, view)
      ctl.fit?.(spec.id, unusedRoom(spec, view, layout))
    },
    /** The engine moved a card itself: the press that did it chooses nothing more. */
    moved() { boardMoved = true },
    destroy() {
      watch?.disconnect()
      host.removeEventListener('pointerdown', onDown, true)
      host.removeEventListener('pointermove', onMove, true)
      host.removeEventListener('pointerup', onUp, true)
      host.removeEventListener('pointercancel', onUp, true)
      sheet.remove()
    },
  }
}
