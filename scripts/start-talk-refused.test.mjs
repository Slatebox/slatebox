// A guest's message that today's free amount refused, in the start talk: it is said in the language they wrote in, and goes again by itself, once,
// as soon as they have saved their work, also when the page was loaded again in between or another tab is open.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/start-talk-refused.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// the road to the server, answered here
registerHooks({ resolve: (specifier, context, next) => (/api\/client\/chatFiles\.js$/.test(specifier) ? { url: 'data:text/javascript,' + encodeURIComponent('export const attachFile = (...args) => globalThis.__attach(...args); export const removeAttachment = () => {}'), shortCircuit: true } : next(specifier, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'MutationObserver'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) }
let made = 0
globalThis.URL.createObjectURL = () => `blob:${made += 1}`
globalThis.URL.revokeObjectURL = () => {}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
process.env.SLATEBOX_DESIGN = '1'
const calls = [], answers = {}
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push([name, ...args]); return answers[name]?.(...args) } }

const React = (await import('app:react')).default
const { act, useRef, useState } = React
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { default: StartTalkPanel } = await import('../web/app/imports/ui/components/start/StartTalkPanel.jsx')
const { keepRefused, readRefused } = await import('../web/app/imports/ui/components/start/keptTalk.mjs')
const h = React.createElement
let who = { _id: 'ada', isAnonymous: true, profile: { name: 'Ada' } }
Object.assign(globalThis.__paySheetTest, { user: () => who, userId: () => who?._id ?? null })
const TURN = 'start.interview.turn', asked = () => calls.filter(([name]) => name === TURN).map(([, given]) => given.message)
const BRIEF = 'Plane den Umzug unseres Teams von Jira zu Linear', REASON = "You've used today's free talk with Slatebox as a guest. Save your work with a free account to keep going. Everything you made comes with you."
const later = (ms = 30) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
const settle = async (ok) => { for (let i = 0; i < 100; i += 1) { if (ok()) return; await later() } assert.fail(`never came: ${ok}\n${document.body.textContent}`) }
const page = async (t, shareId, brief = BRIEF) => {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), render = () => root.render(h(MemoryRouter, null, h(StartTalkPanel, { shareId, startTalk: { brief }, onClose() {}, onBuilt() {} }))), draw = () => act(async () => render())
  let open = true
  const close = async () => { if (!open) return; open = false; await act(async () => root.unmount()); host.remove() }
  t.after(close)
  await draw()
  return { host, render, draw, close, words: () => host.textContent }
}
const begin = (t) => {
  calls.length = 0
  localStorage.clear()
  who = { _id: 'ada', isAnonymous: true, profile: { name: 'Ada' } }
  // the server: a guest is refused, a member is answered
  answers[TURN] = async () => { if (who.isAnonymous) throw Object.assign(new Error('guest'), { error: 'guest', reason: REASON, details: { guest: true } }); return { reply: 'Wer zieht zuerst um?', suggestions: [] } }
  t.after(() => { delete answers[TURN] })
}
const saves = () => { who = { ...who, isAnonymous: false } }

test('refused: said in their language; saved: it goes again by itself, once', async (t) => {
  begin(t)
  const one = await page(t, 'talk1')
  await settle(() => /aufgebraucht/.test(one.words()))
  assert.match(one.words(), /Dein kostenloses Gespräch mit Slatebox als Gast ist für heute aufgebraucht\. Speichere deine Arbeit/)
  assert.doesNotMatch(one.words(), /You've used/)
  await one.draw()
  await later(100)
  assert.deepEqual(asked(), [BRIEF], 'nothing is asked while they are a guest')
  saves()
  await one.draw()
  await settle(() => /Wer zieht zuerst um/.test(one.words()))
  await one.draw()
  await later(100)
  assert.deepEqual(asked(), [BRIEF, BRIEF])
  assert.equal(one.words().split(BRIEF).length, 2, one.words())
  assert.equal(readRefused('talk1', 'ada'), null)
})

test('the page is loaded again in between: the refusal stands there and nothing is asked; saved: once', async (t) => {
  begin(t)
  const one = await page(t, 'talk2')
  await settle(() => /aufgebraucht/.test(one.words()))
  await one.close()
  const two = await page(t, 'talk2')
  await settle(() => /aufgebraucht/.test(two.words()))
  await later(100)
  assert.deepEqual(asked(), [BRIEF])
  await two.close()
  // saved, and only then loaded again: their first words and what was refused are the same message
  saves()
  const three = await page(t, 'talk2')
  await settle(() => /Wer zieht zuerst um/.test(three.words()))
  await later(100)
  assert.deepEqual(asked(), [BRIEF, BRIEF])
})

test('two tabs: whoever comes second sends nothing', async (t) => {
  begin(t)
  const one = await page(t, 'talk3')
  await settle(() => /aufgebraucht/.test(one.words()))
  const two = await page(t, 'talk3')
  saves()
  await act(async () => { one.render(); two.render() })
  await settle(() => /Wer zieht zuerst um/.test(one.words() + two.words()))
  await later(200)
  assert.deepEqual(asked(), [BRIEF, BRIEF])
})

test('what goes again leaves the box, so nobody sends it a second time; other words they wrote there meanwhile stay', async (t) => {
  const more = 'Bitte nimm auch die Schulung für das neue Team mit hinein'
  for (const [share, typed, left] of [['box1', null, ''], ['box2', 'Und einen Termin im März', 'Und einen Termin im März']]) {
    begin(t)
    const refuses = answers[TURN]
    answers[TURN] = async () => ({ reply: 'Wer zieht zuerst um?', suggestions: [] })
    const one = await page(t, share), box = () => one.host.querySelector('textarea')
    const type = (words) => act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), words); box().dispatchEvent(new win.Event('input', { bubbles: true })) })
    await settle(() => /Wer zieht zuerst um/.test(one.words()))
    answers[TURN] = refuses
    await type(more)
    await act(async () => { box().closest('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) })
    await settle(() => /aufgebraucht/.test(one.words()) && box().value === more)
    if (typed) await type(typed)
    saves()
    await one.draw()
    await settle(() => asked().length === 3 && !/aufgebraucht/.test(one.words()))
    await later(100)
    assert.deepEqual([box().value, asked()], [left, [BRIEF, more, more]])
    await one.close()
  }
})

test('it does not go this time either: the words are in the box, and are not sent again', async (t) => {
  begin(t)
  const one = await page(t, 'talk4')
  await settle(() => /aufgebraucht/.test(one.words()))
  answers[TURN] = async () => { throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not answer.' }) }
  saves()
  await one.draw()
  await settle(() => one.host.querySelector('textarea').value === BRIEF)
  await one.draw()
  await later(200)
  assert.deepEqual(asked(), [BRIEF, BRIEF])
})

test('somebody else\'s, or one older than a day, is never sent', async (t) => {
  begin(t)
  keepRefused('talk5', { id: 'm1', who: 'ben', message: 'from ben', error: 'guest', reason: REASON })
  saves()
  const one = await page(t, 'talk5', '')
  await later(150)
  const now = Date.now
  t.after(() => { Date.now = now })
  Date.now = () => now() - 25 * 60 * 60_000
  keepRefused('talk6', { id: 'm2', who: 'ada', message: 'from yesterday', error: 'guest', reason: REASON })
  Date.now = now
  const two = await page(t, 'talk6', '')
  await later(150)
  assert.deepEqual(asked(), [])
  assert.doesNotMatch(one.words() + two.words(), /from ben|from yesterday/)
})

test('Build it was refused: the day\'s reason in their language and that it goes on; saved: it is built by itself, once', async (t) => {
  begin(t)
  const BUILD = 'start.talk.build', built = () => calls.filter(([name]) => name === BUILD).length
  const plan = { title: 'Umzug zu Linear', blurb: 'Wer wann umzieht.', boards: [{ kind: 'component', name: 'Umzug', brief: 'Spalten', why: 'Für das Team' }] }
  answers[TURN] = async () => ({ plan })
  answers[BUILD] = async () => { if (who.isAnonymous) throw Object.assign(new Error('guest'), { error: 'guest', reason: "You've used today's free build as a guest. Save your work with a free account to keep going. Everything you made comes with you.", details: { guest: true } }); return { boards: 1, drawBrief: null } }
  t.after(() => { delete answers[BUILD] })
  const one = await page(t, 'talk7')
  await settle(() => one.host.querySelector('[data-start-talk-build]'))
  await act(async () => { one.host.querySelector('[data-start-talk-build]').click() })
  await settle(() => /aufgebraucht/.test(one.words()))
  assert.match(one.words(), /Danach macht Slatebox mit dem weiter, worum du gebeten hast\./)
  assert.doesNotMatch(one.words(), /Dein Board ist da|You've used|Save your account/)
  assert.ok(one.host.querySelector('[data-guest-save-action]'))
  // loaded again in between: it stands there still
  await one.close()
  const two = await page(t, 'talk7')
  await settle(() => /aufgebraucht/.test(two.words()))
  await later(100)
  assert.equal(built(), 1)
  saves()
  await two.draw()
  await settle(() => built() === 2)
  await two.draw()
  await later(100)
  assert.equal(built(), 2)
  assert.equal(readRefused('talk7', 'ada'), null)
  assert.deepEqual(asked(), [BRIEF])
})

test('the agent gives no answer and nothing can be made of the words: it is said, and Try again sends the same words', async (t) => {
  begin(t)
  let ok = false
  answers[TURN] = async () => { if (!ok) throw Object.assign(new Error('no'), { error: 'reply-unavailable', reason: 'Slatebox couldn\'t answer just now.' }); return { reply: 'Wer zieht um?', suggestions: ['Alle'] } }
  const again = (one) => one.host.querySelector('[data-start-talk-retry]')
  const one = await page(t, 'talk8', 'Was meinst du?')
  await settle(() => again(one))
  assert.match(one.words(), /couldn't answer just now/)
  ok = true
  await act(async () => { again(one).click() })
  await settle(() => /Wer zieht um/.test(one.words()))
  assert.deepEqual([asked(), again(one)], [['Was meinst du?', 'Was meinst du?'], null])
  // later in the talk: an answer tapped, never in the box
  ok = false
  await act(async () => { one.host.querySelector('[data-start-talk-chip]').click() })
  await settle(() => again(one))
  ok = true
  await act(async () => { again(one).click() })
  await settle(() => asked().length === 4 && !again(one))
  assert.deepEqual(asked().slice(2), ['Alle', 'Alle'])
})
