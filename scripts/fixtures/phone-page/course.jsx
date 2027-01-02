// One slate of a library course as a learner plays it on a phone: the app's presenter in learn mode with the engine's own
// boards (CourseSlatePlayer.jsx does the same, over the server). The course bar and the check's strip are two plain bands,
// as tall as the test says. window.answer({ stop, note, words, bar, strip, grown, controls }): lands on a question and hands
// over its explanation, which makes the strip `grown` tall, and presses Next where it has a view of its own; `controls`: the size of the words on Back and Next.
import 'slateboxjs/workshops/behaviour'
import { Slatebox } from 'slateboxjs'
import { attachWorkshop } from 'slateboxjs/workshops/model'
import { kitFor } from 'slateboxjs/boards'
import 'slateboxjs/boards/axis'
import 'slateboxjs/boards/nest'
import { mountPresentation } from '@app/imports/ui/components/presentations/liveDeckStack.mjs'
import { phoneSlate, phoneStep } from '@app/imports/api/common/learn/course-phone-play.mjs'
import { isGraded } from '@app/imports/api/common/learn/component-taking.mjs'

const { json, boards, tour } = window.world
const root = document.getElementById('root')
root.innerHTML = `<div id="stage" style="position:fixed;inset:0;background:#10231c"></div><div id="bar" style="position:fixed;top:0;left:0;right:0;background:#223"></div><div id="strip" style="position:fixed;left:0;right:0;background:#445"></div>`
let room = 0
let live = null
const laid = phoneSlate(json, boards)
const steps = tour.steps.map((step) => (laid.stops[step.id] ? phoneStep(step, laid.stops[step.id]) : { ...step }))
const graded = (step) => { const id = step?.gate?.component || step?.boards?.[0]; const board = laid.specs.find((one) => one.id === id); return Boolean(board && isGraded(board.model)) }
window.ready = mountPresentation({
  host: document.getElementById('stage'), Slatebox, slateJSON: laid.json, deck: { ...tour, steps }, start: 0, mode: 'learn', name: 'Course', reduced: true,
  learn: { boards: () => laid.specs, attach: attachWorkshop, kitFor, onAnswer: () => true, isMet: () => true, topFor: (step) => (graded(step) ? room + 8 : 0) },
}).then((ctl) => { live = ctl; return true })

const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
// the presenter frames the stop anew once all an answer brings is in (livePresenter.mjs settle)
const rested = async () => { await new Promise((done) => { setTimeout(done, 260) }); await frame() }
const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
const bands = (bar, strip) => {
  room = strip
  document.getElementById('bar').style.height = `${bar}px`
  Object.assign(document.getElementById('strip').style, { top: `${bar}px`, height: `${strip}px` })
}
window.answer = async ({ stop, note, words, bar, strip, grown, controls }) => {
  bands(bar, strip)
  document.querySelector('[data-learn-controls]').style.fontSize = `${controls}px`
  live.setTop(bar)
  live.resize()
  await frame()
  const index = steps.findIndex((step) => step.id === stop)
  await live.goTo(index, { instant: true, beat: 'rest' })
  await frame()
  live.fill([{ id: note, text: words }])
  // what the check says about the answer makes its strip taller, a moment later
  bands(bar, grown)
  live.settle?.()
  await rested()
  const g = document.querySelector(`g[data-node-id="${note}"]`)
  const text = g.querySelector('text')
  // (too long to stand under its question: one press of Next shows it)
  const sight = () => text.getBoundingClientRect().bottom <= document.querySelector('[data-learn-controls]').getBoundingClientRect().top
  const pressed = !sight()
  if (pressed) { document.querySelector('[data-learn-next]').click(); await rested() }
  // the frame is the note's own shape (its group's box would hold the words too)
  const size = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height }
  const shape = [...g.querySelectorAll('path, rect')].filter((el) => !el.closest('text, defs')).sort((a, b) => size(b) - size(a))[0]
  return { pressed, here: live.index() === index, text: box(text), frame: box(shape), shape: shape.outerHTML.slice(0, 160), said: text.textContent, controls: box(document.querySelector('[data-learn-controls]')), strip: box(document.getElementById('strip')),
    size: text.getBoundingClientRect().height / Math.max(1, text.querySelectorAll('tspan').length) / 1.3 }
}
