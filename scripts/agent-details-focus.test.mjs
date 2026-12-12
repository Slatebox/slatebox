// The agent details popover's focus on close (AgentDetails, AgentPresenceListener.jsx), in a real MUI Popover in jsdom.
// Its own file: MUI picks its layout effects when it first loads, so it must load after the page exists (in
// agent-mention-picker.test.mjs it is loaded first for the server render, and its transitions would not run).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'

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
