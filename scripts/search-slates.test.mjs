import './pay-sheet-render-hooks.mjs'
import test, { after, afterEach, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { edgeNGrams } from '../web/app/server/slate-search-fields.mjs'

// Search slates (design walk 2026-12-21): "Filter" was on a wide screen only, and did nothing until Enter. The field
// itself, rendered with the app's React and MUI in jsdom.
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { hereNote, slatesHere } = await import('../web/app/imports/ui/common/slatesHere.mjs')
const { default: SearchSlates, LIVE_FROM } = await import('../web/app/imports/ui/components/SearchSlates.jsx')

let root = null
let asked = []
let here = []
const draw = () => act(async () => { asked = []; here = []; root = createRoot(document.getElementById('root')); root.render(React.createElement(SearchSlates, { onSearch: (w) => asked.push(w), onHere: (w) => here.push(w), after: 150 })) })
// the field's pause runs on a clock of the test's own: it is over when the test says so, however busy the machine is
beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
afterEach(async () => { await act(async () => root.unmount()); mock.timers.reset() })
after(() => dom.window.close())
const field = () => document.querySelector('input')
const type = (value) => act(async () => {
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(field(), value)
  field().dispatchEvent(new dom.window.Event('input', { bubbles: true }))
})
const key = (name) => act(async () => { field().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
const wait = (ms = 230) => act(async () => mock.timers.tick(ms))

test('it searches as the person types, once they pause', async () => {
  await draw()
  assert.equal(field().getAttribute('aria-label'), 'Search slates')
  await type('lau'); await type('laun')
  assert.deepEqual(asked, [], 'not on every letter')
  await wait(149)
  assert.deepEqual(asked, [], 'not before the pause is over')
  await wait(1)
  assert.deepEqual(asked, ['laun'])
})

test('"the" on the way to a name never says that nothing matches: the slates on the page answer until there is more', async () => {
  await draw()
  await type('the'); await wait()
  assert.deepEqual([asked, here.at(-1)], [[], 'the'])
  await type('the budget'); await wait()
  assert.deepEqual(asked, ['the budget'])
  await type('theme'); await wait()
  assert.equal(asked.at(-1), 'theme')
})

test('one or two letters filter the slates on the page at once, and Enter asks the server; taken back to them, every slate is asked for again', async () => {
  await draw()
  await type('q'); await type('q4')
  assert.deepEqual(here, ['q', 'q4'], 'on every letter, with no wait')
  await wait()
  assert.deepEqual(asked, [])
  await key('Enter')
  assert.deepEqual(asked, ['q4'])
  await type('q4 plan'); await wait()
  assert.deepEqual(here, ['q', 'q4'], 'from three letters on the server answers')
  await type('q'); await wait()
  assert.deepEqual([asked, here.at(-1)], [['q4', 'q4 plan', ''], 'q'])
  await key('Escape')
  assert.equal(here.at(-1), '')
})

test('what one or two letters find: the start of a word in a name, and anywhere in one written without spaces', () => {
  const slates = ['Q4 plan', 'Team Q4', 'FAQ 4', '来年の計画', 'Réunion'].map((name) => ({ options: { name } }))
  const find = (words) => slatesHere(slates, words).map((s) => s.options.name)
  assert.deepEqual(find('q4'), ['Q4 plan', 'Team Q4'])
  assert.deepEqual(find('計画'), ['来年の計画'])
  assert.deepEqual(find('ré'), ['Réunion'])
  assert.deepEqual(find('zz'), [])
  assert.equal(slatesHere(slates, ' '), slates)
  assert.deepEqual(slatesHere([{ options: { name: 'x', description: 'For HR' } }, {}], 'hr').length, 1)
  // what it tells people to do finds the slate: the index holds "Tea" of "Team", never "Te", so Enter there finds nothing
  const held = edgeNGrams('Team plan').split(' ')
  assert.deepEqual([held.includes('Te'), held.includes('Tea')], [false, true])
  assert.equal(hereNote(40), 'Showing matches on this page. Type more letters to search all 40 slates.')
  const list = readFileSync(new URL('../web/app/imports/ui/components/DisplaySlates.jsx', import.meta.url), 'utf8')
  // Select all, then Delete, takes only slates that are shown
  assert.match(list, /const here = shownSlates\.map\(\(slate\) => \(\{ slateId/)
  assert.match(list, /onSelectAll\(shownSlates\.map/)
})

test('Escape and the X clear it at once; the same words are not asked twice', async () => {
  await draw()
  await type('retro'); await key('Enter'); await wait()
  assert.deepEqual(asked, ['retro'])
  await key('Escape')
  assert.deepEqual([field().value, asked.at(-1)], ['', ''])
  await type('retro'); await wait()
  await act(async () => document.querySelector('button[aria-label="Clear the search"]').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })))
  assert.deepEqual([field().value, asked], ['', ['retro', '', 'retro', '']])
})

test('it starts at the letters the index holds, and an earlier answer never replaces a later one', () => {
  assert.ok(edgeNGrams('Launch').split(' ').includes('Launch'.slice(0, LIVE_FROM)))
  const list = readFileSync(new URL('../web/app/imports/ui/components/DisplaySlates.jsx', import.meta.url), 'utf8')
  assert.match(list, /const turn = \+\+asking\.current/)
  assert.match(list, /if \(turn !== asking\.current\) return/)
  assert.doesNotMatch(list, /\.\.\.slateFilter,\s*totalSlates/, 'an answer never puts back the words it was asked with')
  // gone back to one or two letters while the answer was on its way: they still filter what is shown
  assert.match(list, /if \(address\.words && typed\.current === address\.words\) setHereWords\(''\)/)
})

test('drawn again over a list still searched (a tablet turned), the field holds the words, and Enter asks only for others', async () => {
  await act(async () => { asked = []; here = []; root = createRoot(document.getElementById('root')); root.render(React.createElement(SearchSlates, { onSearch: (w) => asked.push(w), onHere: (w) => here.push(w), words: 'retro', after: 150 })) })
  assert.equal(field().value, 'retro')
  await key('Enter')
  assert.deepEqual(asked, [])
  await key('Escape')
  assert.deepEqual([asked, here, field().value], [[''], [''], '']) // cleared: every slate again
})

test('Back, a tag or Clear filters change the words elsewhere: the field follows, and asks for nothing by itself', async () => {
  const list = (words) => act(async () => root.render(React.createElement(SearchSlates, { words, onSearch: (w) => asked.push(w), onHere: (w) => here.push(w), after: 150 })))
  await act(async () => { asked = []; here = []; root = createRoot(document.getElementById('root')) })
  await list('')
  await type('bud'); await wait()
  await list('bud') // the page's address, once it was asked
  await type('budget')
  await list('bud')
  assert.equal(field().value, 'budget', 'what is being typed stays')
  await wait(); await list('budget')
  assert.deepEqual(asked, ['bud', 'budget'])
  await type('budget p')
  await list('') // Back, before the pause was over
  await wait()
  assert.deepEqual([field().value, asked, here.at(-1)], ['', ['bud', 'budget'], ''])
  await list('retro') // Forward
  assert.deepEqual([field().value, asked], ['retro', ['bud', 'budget']])
})

test('the words are in the address, one step back for a whole search; another list starts with an empty field', () => {
  const list = readFileSync(new URL('../web/app/imports/ui/components/DisplaySlates.jsx', import.meta.url), 'utf8')
  assert.match(list, /change\(\{ words \}, \{ replace: Boolean\(words && address\.words\) \}\)/)
  assert.match(list, /const list = \[type, userId, projectId\]\.join\('\|'\)/)
  assert.match(list, /if \(searched\.current !== list\) clearField\(\)/)
  assert.match(list, /const clearField = \(\) => \{ typed\.current = ''; setHereWords\(''\); setTitleKey\(\(k\) => k \+ 1\) \}/)
  assert.match(list, /const clearFilter = \(\) => \{ clearField\(\); cleared\(/, 'one or two letters are never in the address')
  // the field's own last words, whichever of the two heard them (a third letter's answer may be on its way)
  assert.match(list, /onHere=\{\(words\) => \{ typed\.current = words; setHereWords\(words\) \}\}/)
  assert.match(list, /const search = \(words\) => \{\s*if \(words\) typed\.current = words/)
  const title = readFileSync(new URL('../web/app/imports/ui/components/Title.jsx', import.meta.url), 'utf8')
  assert.equal(title.match(/<SearchSlates words=\{words\} onSearch=\{onWords\} onHere=\{onHere\} /g).length, 2, 'at every size')
})
