import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mock, test } from 'node:test'
import { pathToFileURL } from 'node:url'

// The agent's first question waits 20 seconds and stops counting for good once the person touches it, points at it or
// brings the keyboard to it (2026-12-21). The real hook, rendered, with the clock moved by hand.
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { default: useTalkAuto } = await import('../web/app/imports/ui/components/start/useTalkAuto.js')
const h = React.createElement

const you = { id: 'u1', role: 'user', content: 'Plan our week' }
const ask = (id) => ({ id, role: 'assistant', content: 'How many people?' })

function talk(turns) {
  mock.timers.enable({ apis: ['setInterval'] })
  const went = []
  let shown
  function Talk({ all }) {
    const { auto, reach } = useTalkAuto({ turns: all, go: (step) => went.push(step.kind) })
    shown = auto
    return h('div', { ...reach }, h('textarea'), h('button', null, 'Six'))
  }
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const show = (all) => { flushSync(() => root.render(h(Talk, { all }))); flushSync(() => {}) }
  show(turns)
  return {
    went, show, shown: () => shown,
    pass: (seconds) => { for (let i = 0; i < seconds; i++) flushSync(() => mock.timers.tick(1000)) },
    fire: async (selector, type, more = {}) => { host.querySelector(selector).dispatchEvent(Object.assign(new win.Event(type, { bubbles: true }), more)); await new Promise((done) => setTimeout(done, 20)); flushSync(() => {}) },
    done: () => { flushSync(() => root.unmount()); host.remove(); mock.timers.reset() },
  }
}

test('nobody reaches for the question: it goes ahead after 20 seconds, not before', () => {
  const t = talk([you, ask('a1')])
  try {
    t.pass(19)
    assert.deepEqual(t.went, [])
    t.pass(1)
    assert.deepEqual(t.went, ['plan'])
  } finally { t.done() }
})

test('a press, a moving pointer or the keyboard stops it for good, for later questions too', async () => {
  for (const [selector, type, more] of [
    ['textarea', 'pointerdown', {}], ['button', 'pointermove', { movementX: 3, movementY: 0 }],
    ['textarea', 'keydown', { key: 'a' }], ['textarea', 'keyup', { key: 'Tab' }], ['button', 'focusin', {}],
  ]) {
    const t = talk([you, ask('a1')])
    try {
      t.pass(5)
      await t.fire(selector, type, more)
      assert.equal(t.shown(), null, type)
      t.pass(60)
      t.show([you, ask('a1'), { ...you, id: 'u2' }, ask('a2')])
      t.pass(60)
      assert.deepEqual(t.went, [], type)
    } finally { t.done() }
  }
})

test('the page focusing the answer box, or a pointer that only lies there, is nobody reaching for it', async () => {
  const t = talk([you, ask('a1')])
  try {
    await t.fire('textarea', 'focusin')
    await t.fire('button', 'pointermove', { movementX: 0, movementY: 0 })
    await t.fire('textarea', 'keyup', { key: 'Enter' })
    t.pass(20)
    assert.deepEqual(t.went, ['plan'])
  } finally { t.done() }
})
