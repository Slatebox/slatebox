// The agent details popover's focus on close (AgentDetails, AgentPresenceListener.jsx), in a real MUI Popover in jsdom.
// Its own file: MUI picks its layout effects when it first loads, so it must load after the page exists (in
// agent-mention-picker.test.mjs it is loaded first for the server render, and its transitions would not run).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire, registerHooks } from 'node:module'

// canvasKeys.js is an ES module in a package Node reads as CommonJS (as in canvas-keys.test.mjs)
registerHooks({
  load(url, context, next) {
    if (url.includes('/imports/api/client/canvasKeys.js')) return { ...next(url, { ...context, format: 'module' }), format: 'module' }
    return next(url, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const React = appRequire('react')

// Review of r2w2-1213: focus given back inside onClose, while the popover is still open, is taken straight back by its
// focus trap and ends on the page body. A real MUI Popover, set up as AgentDetails' is: Escape gives focus back to the
// trigger; closed the way "Ask in chat" closes it (open goes false), it gives nothing back.
test('a real Popover set up as the agent details: Escape returns focus to the trigger, Ask in chat\'s close gives none back', async () => {
  const { agentDetailsClosed } = await import('../web/app/imports/ui/components/presence/agentDetailsFocus.mjs')
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><button id="trigger">Agents</button><textarea id="box"></textarea><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  // The DOM's constructors and the window's own globals MUI and React read (not jsdom's internals, events or element ids)
  const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
  const keys = [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { flushSync } = appRequire('react-dom')
    const Popover = appRequire('@mui/material/Popover').default
    const doc = dom.window.document
    const trigger = doc.getElementById('trigger')
    const box = doc.getElementById('box')
    const root = createRoot(doc.getElementById('host'))
    const details = (open, onClose = () => {}) => React.createElement(Popover, { open, anchorEl: trigger, transitionDuration: 0, disableRestoreFocus: true, onClose },
      React.createElement('button', { type: 'button' }, 'Ask in chat'))
    const inDetails = () => Boolean(doc.querySelector('.MuiPopover-paper')?.contains(doc.activeElement))
    // Escape: onClose as AgentDetails' (the details close, then agentDetailsClosed)
    trigger.focus()
    flushSync(() => root.render(details(true, () => { root.render(details(false)); agentDetailsClosed(trigger) })))
    await wait(20)
    assert.ok(inDetails(), 'open: focus is in the details')
    doc.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await wait(50)
    assert.equal(doc.activeElement, trigger, 'Escape: back to the agent trigger, not the page body')
    // Ask in chat: the details close (open false) and the chat box takes focus; nothing pulls it back to the trigger
    trigger.focus()
    flushSync(() => root.render(details(true)))
    await wait(20)
    assert.ok(inDetails(), 'open again: focus is in the details')
    flushSync(() => root.render(details(false)))
    box.focus()
    await wait(50)
    assert.equal(doc.activeElement, box, 'Ask in chat: the chat box keeps focus')
    root.unmount()
    // Let the popover's last timers (transitions, the focus trap's sentinel checks) run while the page still exists:
    // with the 12-13 dependency update they fire after unmount and would find no window.
    await wait(100)
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

// One page for the tests below (MUI loads once, after the page exists): a canvas, the agent trigger beside it (a pressed
// button, which canvasKeys.js hands the keyboard back from) and Ask Slatebox's box.
async function withPage(run) {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="slateCanvas"><div id="note" tabindex="0">A note</div></div><button id="trigger">Agents</button><textarea id="box"></textarea><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
  const keys = [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  try {
    await run(dom)
    // the popover's last timers run while the page still exists
    await new Promise((resolve) => setTimeout(resolve, 100))
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// r2w3-1213 walk B: opened with the mouse, Escape or a click outside put focus back on the agent trigger, and ~244 ms
// later canvasKeys.js blurred it (the pointer rule hands the keyboard back from a pressed button), so it ended on the
// page body. Escape is a key, so a keyboard return; a click outside gives focus back on purpose (returnFocus). Both stay.
test('opened with the mouse, the agent details closed with Escape or a click outside leave focus on the trigger while canvasKeys watches', async () => {
  const { agentDetailsClosed } = await import('../web/app/imports/ui/components/presence/agentDetailsFocus.mjs')
  const { watchCanvasKeys } = await import('../web/app/imports/api/client/canvasKeys.js')
  await withPage(async (dom) => {
    const { createRoot } = appRequire('react-dom/client')
    const { flushSync } = appRequire('react-dom')
    const Popover = appRequire('@mui/material/Popover').default
    const doc = dom.window.document
    const trigger = doc.getElementById('trigger')
    const plain = doc.createElement('button')
    plain.textContent = 'Share'
    doc.body.append(plain)
    const stop = watchCanvasKeys(() => doc.getElementById('slateCanvas'))
    const root = createRoot(doc.getElementById('host'))
    // set up as AgentDetails' popover (disableRestoreFocus, onClose then agentDetailsClosed), with its exit transition
    const details = (open) => React.createElement(Popover, {
      open, anchorEl: trigger, disableRestoreFocus: true, transitionDuration: { enter: 0, exit: 150 },
      onClose: () => { root.render(details(false)); agentDetailsClosed(trigger) },
    }, React.createElement('button', { type: 'button', id: 'chip' }, 'Walk Ideas'))
    const fire = (target, type, init = {}) => {
      const Kind = type.startsWith('key') ? dom.window.KeyboardEvent : type.startsWith('pointer') ? (dom.window.PointerEvent || dom.window.MouseEvent) : dom.window.MouseEvent
      target.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, ...init }))
    }
    // a press of the mouse on the trigger opens the details, as a browser orders it
    const openByMouse = async () => {
      fire(trigger, 'pointerdown')
      trigger.focus()
      fire(trigger, 'pointerup')
      fire(trigger, 'click')
      flushSync(() => root.render(details(true)))
      await wait(30)
      assert.ok(doc.querySelector('.MuiPopover-paper')?.contains(doc.activeElement), 'open: focus is in the details')
    }
    try {
      // Escape
      await openByMouse()
      fire(doc.activeElement, 'keydown', { key: 'Escape' })
      await wait(300)
      assert.equal(doc.activeElement, trigger, 'Escape, 300 ms: on the trigger, not the page body')
      await wait(700)
      assert.equal(doc.activeElement, trigger, 'Escape, 1000 ms: still on the trigger')

      // a click outside (the popover's invisible backdrop)
      await openByMouse()
      const backdrop = doc.querySelector('.MuiPopover-root .MuiBackdrop-root')
      assert.ok(backdrop, 'the popover has its click-outside backdrop')
      fire(backdrop, 'pointerdown')
      fire(backdrop, 'mousedown')
      fire(backdrop, 'pointerup')
      fire(backdrop, 'mouseup')
      fire(backdrop, 'click')
      await wait(300)
      assert.ok(!doc.querySelector('.MuiPopover-root'), 'closed')
      assert.equal(doc.activeElement, trigger, 'click outside, 300 ms: on the trigger, not the page body')
      await wait(700)
      assert.equal(doc.activeElement, trigger, 'click outside, 1000 ms: still on the trigger')

      // the pointer rule still holds for everything else: the next press on a button hands the keyboard back
      fire(plain, 'pointerdown')
      plain.focus()
      fire(plain, 'pointerup')
      fire(plain, 'click')
      await wait(20)
      assert.equal(doc.activeElement, doc.body, 'a press on another button beside the canvas: handed back as before')
    } finally {
      stop()
      root.unmount()
    }
  })
})

// r2w3-1213 walk B: after "Ask in chat" focus went to the box, was taken into the closing details (their focus trap),
// and fell to the page body when the popover left the page (~180 ms) until a 600 ms retry. focusChatBox gives it to the
// box as soon as the popover has gone: at no moment is focus on the body, and it ends in the box.
test('Ask in chat: the chat box takes focus once the details have closed, never leaving it on the page body', async () => {
  const { focusChatBox } = await import('../web/app/imports/ui/components/presence/agentDetailsFocus.mjs')
  await withPage(async (dom) => {
    const { createRoot } = appRequire('react-dom/client')
    const { flushSync } = appRequire('react-dom')
    const Popover = appRequire('@mui/material/Popover').default
    const doc = dom.window.document
    const trigger = doc.getElementById('trigger')
    const box = doc.getElementById('box')
    const root = createRoot(doc.getElementById('host'))
    const details = (open) => React.createElement(Popover, { open, anchorEl: trigger, disableRestoreFocus: true, transitionDuration: { enter: 0, exit: 180 } },
      React.createElement('button', { type: 'button', id: 'ask' }, 'Ask in chat'))
    try {
      trigger.focus()
      flushSync(() => root.render(details(true)))
      await wait(30)
      assert.ok(doc.querySelector('.MuiPopover-paper')?.contains(doc.activeElement), 'open: focus is in the details')
      // Ask in chat: the conversation focuses its box (with the details still open) and the details close
      const stop = focusChatBox(() => box)
      flushSync(() => root.render(details(false)))
      const seen = []
      let goneAt = -1
      for (let t = 0; t < 800; t += 10) {
        await wait(10)
        if (goneAt < 0 && !doc.querySelector('.MuiPopover-root')) goneAt = t
        seen.push(doc.activeElement === box ? 'box' : doc.activeElement === doc.body ? 'body' : 'other')
      }
      stop()
      assert.ok(goneAt >= 0, 'the details closed')
      assert.ok(!seen.includes('body'), 'focus never sat on the page body: ' + seen.join(' '))
      assert.equal(seen.at(-1), 'box')
      assert.ok(seen.slice(goneAt / 10).every((where) => where === 'box'), 'in the box from the moment the details had gone: ' + seen.join(' '))
    } finally {
      root.unmount()
    }
  })
})

test('focusChatBox: the box may still be mounting; a person\'s own press or focus elsewhere ends it', async () => {
  const { focusChatBox } = await import('../web/app/imports/ui/components/presence/agentDetailsFocus.mjs')
  await withPage(async (dom) => {
    const doc = dom.window.document
    const note = doc.getElementById('note')
    // not on the page yet: it takes focus once it is
    let box = null
    let stop = focusChatBox(() => box)
    box = doc.createElement('textarea')
    doc.body.append(box)
    await wait(0)
    assert.equal(doc.activeElement, box, 'mounted after the request: it takes focus')
    // the person tabs on: theirs; the page changing later does not pull focus back
    note.focus()
    doc.body.append(doc.createElement('div'))
    await wait(0)
    assert.equal(doc.activeElement, note)
    stop()
    // a press on something that takes no focus ends it too
    stop = focusChatBox(() => box)
    assert.equal(doc.activeElement, box)
    doc.body.dispatchEvent(new (dom.window.PointerEvent || dom.window.MouseEvent)('pointerdown', { bubbles: true }))
    box.blur()
    doc.body.append(doc.createElement('div'))
    await wait(0)
    assert.equal(doc.activeElement, doc.body, 'after a press it no longer takes focus')
    stop()
    // after `within` it stops by itself
    stop = focusChatBox(() => box, { within: 20 })
    await wait(40)
    box.blur()
    doc.body.append(doc.createElement('div'))
    await wait(0)
    assert.equal(doc.activeElement, doc.body)
    stop()
  })
})

// r2w3-1213 walk B: an agent removed from the slate had its "Show <agent> in your menus?" card hidden, and it came back
// after a reload (the removal lived only in memory). It is kept in this browser for this person now; invited again, it
// is forgotten and the card returns.
test('a removed agent\'s menus card stays gone after a reload, per person, until the agent is invited again', async () => {
  const { removedAgentCards, rememberRemovedAgentCard, forgetRemovedAgentCards } = await import('../web/app/imports/ui/components/presence/removedAgentCards.mjs')
  const { placeCardsShown } = await import('../enterprise/common/custom-places.mjs')
  const store = new Map()
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  const servers = [{ integrationId: 'i-walk', name: 'Walk Ideas' }, { integrationId: 'i-acme', name: 'Acme' }]
  assert.deepEqual(removedAgentCards('u1', storage), [])
  // Remove: kept (the page's own memory, removedIntegrationsAtom, is empty again after a reload)
  rememberRemovedAgentCard('u1', 'i-walk', storage)
  rememberRemovedAgentCard('u1', 'i-walk', storage)
  const afterReload = removedAgentCards('u1', storage)
  assert.deepEqual(afterReload, ['i-walk'], 'once, and read back after a reload')
  assert.deepEqual(placeCardsShown(servers, [...[], ...afterReload], []).map((s) => s.name), ['Acme'], 'after a reload: the card stays gone')
  assert.deepEqual(removedAgentCards('u2', storage), [], 'another person on this browser: not theirs')
  // invited again: on the roster the card is back, and the removal is forgotten
  assert.deepEqual(placeCardsShown(servers, afterReload, [{ agentId: 'a', integrationId: 'i-walk' }]).map((s) => s.name), ['Walk Ideas', 'Acme'])
  forgetRemovedAgentCards('u1', ['i-walk'], storage)
  assert.deepEqual(removedAgentCards('u1', storage), [])
  assert.equal(store.size, 0, 'nothing left behind')
  // no person, no storage, broken data: nothing, never a throw
  assert.deepEqual(removedAgentCards(null, storage), [])
  rememberRemovedAgentCard('u1', 'i-x', null)
  store.set('sb.removedAgentCards.u1', '{not json')
  assert.deepEqual(removedAgentCards('u1', storage), [])
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem: () => {} }
  assert.doesNotThrow(() => rememberRemovedAgentCard('u1', 'i-walk', full))
})

test('the menus card\'s removal is kept on Remove and read with the page\'s own, forgotten when invited again', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const agents = read('enterprise/client/AgentsOnSlate.jsx')
  assert.match(agents, /setRemovedIntegrations\(\(ids\) => \(ids\.includes\(c\.integrationId\) \? ids : \[\.\.\.ids, c\.integrationId\]\)\)\n[^\n]*\n\s+rememberRemovedAgentCard\(Meteor\.userId\(\), c\.integrationId\)/)
  const places = read('enterprise/client/places/CustomPlaces.jsx')
  assert.match(places, /useEffect\(\(\) => \{ forgetRemovedAgentCards\(userId, onRoster\) \}, \[userId, onRoster\.join\(','\)\]\)/)
  assert.match(places, /const removed = \[\.\.\.removedHere, \.\.\.removedAgentCards\(userId\)\]\n\s+const servers = placeCardsShown\(all, removed, roster\)/)
  // both conversations hold the box's focus with focusChatBox, not a fixed retry
  for (const file of ['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'web/app/imports/ui/components/workshop/WorkshopConversation.jsx']) {
    const src = read(file)
    assert.match(src, /requestAnimationFrame\(\(\) ?=> ?\{ ?holdFocus\.current\?\.\(\); ?holdFocus\.current ?= ?focusChatBox\(\(\) ?=> ?input\.current\) ?\}\)/, file)
    assert.match(src, /useEffect\(\(\) => \(\) => holdFocus\.current\?\.\(\), \[\]\)/, file)
    assert.doesNotMatch(src, /refocus\.current/, file)
  }
})
