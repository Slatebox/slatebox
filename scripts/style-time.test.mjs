// What a browser pays for the style sheet while a slate is drawn. A rule that asks a whole slate (or every note) for what is inside it
// (":has()") is asked again for each thing that is drawn: with 2.72.0's rules for pages of designs, opening an ordinary slate took
// twice the time for styles. Such rules hang on a mark instead (data-has-page), or are asked of the rare part itself.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { themeCanvas } from '../web/app/imports/ui/common/canvasTheme.mjs'

const css = readFileSync(new URL('../web/app/imports/ui/common/main.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(([, head]) => head.trim()).filter((head) => head && !head.startsWith('@'))
const page = '<g data-node-id="page"><path data-node-background-path="1" stroke="none"/><g data-sb-page-label=""><rect/><text>Post</text></g></g>'
const note = '<g data-node-id="note"><path data-node-background-path="1" stroke="none"/><text><tspan>Hello</tspan></text></g>'
const NS = 'xmlns="http://www.w3.org/2000/svg"'
const drawn = (inner, id = 'slateCanvas') => new JSDOM(`<!doctype html><body><div id="${id}"><svg ${NS}>${inner}</svg></div>`, { pretendToBeVisual: true }).window
const frames = (window) => new Promise((done) => window.requestAnimationFrame(() => window.requestAnimationFrame(done)))

test('no rule asks every note, the canvas or the body what is inside, unless a page is marked there', () => {
  assert.ok(selectors.length > 100, 'the style sheet was read')
  const asked = selectors.filter((s) => /(\[data-node-id[^\]]*\]|#slateCanvas(\[[^\]]*\])*):has\(/.test(s) || /body:has\([^)]*(#slateCanvas|\baside\b)/.test(s))
  assert.deepEqual(asked, [])
  const ofPages = selectors.filter((s) => s.includes('[data-sb-page-label]') && s.includes(':has('))
  assert.ok(ofPages.length && ofPages.every((s) => s.includes('[data-has-page]')), ofPages.join('\n'))
})

test('a slate with a page is marked, and the body with it; one without is not', async () => {
  for (const [inner, has] of [[note, false], [note + page, true]]) {
    const { document } = drawn(inner), el = document.getElementById('slateCanvas')
    const stop = themeCanvas(el, { mode: 'light' })
    assert.deepEqual([el, document.body].map((one) => one.hasAttribute('data-has-page')), [has, has])
    stop()
    assert.deepEqual([el, document.body].map((one) => one.hasAttribute('data-has-page')), [false, false], 'gone with the slate')
  }
})

test('the mark comes with the first page and goes with the last one', async () => {
  const window = drawn(note), { document } = window, el = document.getElementById('slateCanvas'), svg = el.firstChild
  const stop = themeCanvas(el, { mode: 'light' }), marks = () => [el, document.body].map((one) => one.hasAttribute('data-has-page'))
  assert.deepEqual(marks(), [false, false])
  svg.insertAdjacentHTML('beforeend', page)
  await frames(window)
  assert.deepEqual(marks(), [true, true])
  svg.lastChild.remove()
  await frames(window)
  assert.deepEqual(marks(), [false, false])
  stop()
})

test('a small picture of a slate marks itself, never the page it stands on', () => {
  const { document } = drawn(page, 'picture'), el = document.getElementById('picture')
  const stop = themeCanvas(el, { mode: 'light' })
  assert.equal(el.hasAttribute('data-has-page'), true)
  assert.equal(document.body.hasAttribute('data-has-page'), false)
  stop()
})

test('a place for a picture hides its mark when it has words, whichever was drawn first, and shows it again without', async () => {
  const rules = selectors.filter((s) => s.includes('[data-empty-slot]')), [rule] = rules
  assert.ok(rules.length === 1 && !rule.includes(':has('), 'asked of the mark alone')
  const mark = '<path data-empty-slot=""/>'
  const words = '<text><tspan>Your picture</tspan></text>', none = '<text><tspan></tspan></text>'
  for (const [inner, hidden] of [[words + mark, true], [mark + words, true], [none + mark, false], [mark + none, false], [mark, false], [words + none + mark, true]]) {
    const { document } = drawn(`<g data-node-id="slot">${inner}</g><g data-node-id="other">${words}</g>`)
    assert.equal(document.querySelector('[data-empty-slot]').matches(rule), true, 'a view nobody marks (Present, a published deck, a version\'s picture) never has it over the words')
    const stop = themeCanvas(document.getElementById('slateCanvas'), { mode: 'light' })
    assert.equal(document.querySelector('[data-empty-slot]').matches(rule), hidden, inner)
    stop()
  }
  const window = drawn(`<g data-node-id="slot">${words}${mark}</g>`), { document } = window, line = document.querySelector('tspan')
  const stop = themeCanvas(document.getElementById('slateCanvas'), { mode: 'light' }), hidden = () => document.querySelector('[data-empty-slot]').matches(rule)
  assert.equal(hidden(), true)
  line.textContent = ''
  await frames(window)
  assert.equal(hidden(), false, 'the words taken away')
  line.textContent = 'Add a photo'
  await frames(window)
  assert.equal(hidden(), true, 'and written again')
  stop()
})
