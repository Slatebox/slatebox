// The canvas's keys after a control beside it is pressed (web/app/imports/api/client/canvasKeys.js), in a jsdom
// page (posture-1213 coverage P2-7: no test named it). Delete, Backspace, the arrows and Escape reach the canvas
// only while the keyboard is on it or nowhere, so a press that leaves the keyboard on a button, a tab or a pane
// control hands it back (blur); a field, a dialog, an open menu, the side panels and anything reached with the
// keyboard keep it. A person who picks a color in the note pane and presses Delete still deletes the note.
import { strict as assert } from 'node:assert'
import { registerHooks } from 'node:module'
import { afterEach, beforeEach, test } from 'node:test'
import { JSDOM } from 'jsdom'

registerHooks({
  load(url, context, next) {
    if (url.includes('/imports/api/client/canvasKeys.js')) return { ...next(url, { ...context, format: 'module' }), format: 'module' }
    return next(url, context)
  },
})

const PAGE = `<!doctype html><body>
  <div id="slateCanvas"><div id="note" tabindex="0">A note</div><button id="canvasButton">+</button><input id="zoom" type="range"></div>
  <button id="plain">Share</button>
  <div role="tab" id="tab" tabindex="0">Tab</div>
  <input id="text" type="text"><input id="check" type="checkbox"><input id="range" type="range"><input id="color" type="color">
  <input id="search" type="search"><textarea id="area"></textarea><select id="pick"><option>a</option></select>
  <div id="editable" contenteditable="true">x</div><div id="notEditable" contenteditable="false" tabindex="-1">x</div>
  <div id="textbox" role="textbox" tabindex="0"></div>
  <div class="MuiDrawer-root"><div id="swatch" tabindex="0">red</div><input id="paneField" type="text"><button id="paneButton">Bold</button></div>
  <div class="sb-board-toolbar"><span id="toolbarItem" tabindex="0">Shape</span></div>
  <div role="dialog" id="dialog"><button id="dialogButton">OK</button></div>
  <aside aria-label="Ask Slatebox"><button id="askButton">Send</button></aside>
  <div role="complementary" aria-label="Slate settings"><button id="settingsButton">Grid</button></div>
  <div role="complementary" aria-label="Outline"><button id="outlineButton">Approve</button></div>
  <div id="holder" tabindex="-1"><span id="inside">text</span></div>
  <div id="ownSlider" role="slider" tabindex="-1"></div>
  <div id="reachable" tabindex="0">reachable</div>
</body>`

let dom
let keys
let stop = () => {}
beforeEach(async () => {
  dom = new JSDOM(PAGE, { pretendToBeVisual: true })
  globalThis.document = dom.window.document
  keys ??= await import('../web/app/imports/api/client/canvasKeys.js')
})
afterEach(() => { stop(); stop = () => {}; dom.window.close() })

const $ = (id) => document.getElementById(id)
const canvas = () => $('slateCanvas')
const settle = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms))
const fire = (target, type, init = {}) => {
  const { window } = dom
  const Kind = type.startsWith('key') ? window.KeyboardEvent : type.startsWith('pointer') ? (window.PointerEvent || window.MouseEvent) : window.MouseEvent
  target.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, ...init }))
}
// a press of the mouse on an element that takes focus, as a browser orders it
async function press(target) {
  fire(target, 'pointerdown')
  target.focus()
  fire(target, 'pointerup')
  fire(target, 'click')
  await settle()
}

test('keepsKeyboard: fields, dialogs and the side panels keep the keyboard', () => {
  for (const id of ['text', 'search', 'area', 'pick', 'editable', 'textbox', 'paneField', 'dialogButton', 'askButton', 'settingsButton', 'outlineButton', 'reachable']) {
    assert.equal(keys.keepsKeyboard($(id), canvas()), true, id)
  }
  assert.equal(keys.keepsKeyboard(null, canvas()), true, 'nothing focused')
  assert.equal(keys.keepsKeyboard(document.body, canvas()), true, 'the body')
  assert.equal(keys.keepsKeyboard(document.documentElement, canvas()), true, 'the page')
})

test('keepsKeyboard: pressed controls and the style panes hand it back', () => {
  for (const id of ['plain', 'tab', 'check', 'range', 'color', 'notEditable', 'swatch', 'paneButton', 'toolbarItem']) {
    assert.equal(keys.keepsKeyboard($(id), canvas()), false, id)
  }
})

test('keepsKeyboard: on the canvas its own notes and buttons keep it; its zoom slider (an input) does not', () => {
  assert.equal(keys.keepsKeyboard($('note'), canvas()), true)
  assert.equal(keys.keepsKeyboard($('canvasButton'), canvas()), true)
  assert.equal(keys.keepsKeyboard($('zoom'), canvas()), false)
})

test('keepsKeyboard: something reached only by a press hands it back, unless it works with the keys itself', () => {
  assert.equal(keys.keepsKeyboard($('holder'), canvas()), false)
  assert.equal(keys.keepsKeyboard($('ownSlider'), canvas()), true)
})

test('watchCanvasKeys: a press on a button beside the canvas leaves the keyboard nowhere', async () => {
  stop = keys.watchCanvasKeys(canvas)
  await press($('plain'))
  assert.equal(document.activeElement, document.body)
  // a color picked in the note pane: the keyboard comes back, so Delete still means the note
  await press($('swatch'))
  assert.equal(document.activeElement, document.body)
})

test('watchCanvasKeys: a press on a field or a canvas note keeps the keyboard there', async () => {
  stop = keys.watchCanvasKeys(canvas)
  await press($('text'))
  assert.equal(document.activeElement, $('text'))
  await press($('note'))
  assert.equal(document.activeElement, $('note'))
  await press($('dialogButton'))
  assert.equal(document.activeElement, $('dialogButton'))
})

test('watchCanvasKeys: a control reached with the keyboard keeps it (Tab, arrows, Enter)', async () => {
  stop = keys.watchCanvasKeys(canvas)
  for (const key of ['Tab', 'ArrowRight', 'Enter', ' ']) {
    await press($('note'))
    fire(document.body, 'keydown', { key })
    $('plain').focus()
    fire($('plain'), 'click')
    await settle()
    assert.equal(document.activeElement, $('plain'), key)
  }
})

test('watchCanvasKeys: an open menu keeps the keyboard until it closes, then it is handed back', async () => {
  stop = keys.watchCanvasKeys(canvas)
  const menu = document.createElement('div')
  menu.className = 'MuiPopover-root'
  document.body.append(menu)
  await press($('plain'))
  assert.equal(document.activeElement, $('plain'), 'still on the control while its menu is open')
  menu.remove()
  await settle(300)
  assert.equal(document.activeElement, document.body)
})

test('watchCanvasKeys: a dialog opened by a press gives the keyboard back blurred when it returns focus', async () => {
  stop = keys.watchCanvasKeys(canvas)
  fire($('plain'), 'pointerdown')
  fire($('plain'), 'pointerup')
  $('dialogButton').focus()
  fire($('plain'), 'click')
  await settle()
  assert.equal(document.activeElement, $('dialogButton'), 'the dialog has it')
  // the dialog closes and puts the keyboard back on the control that opened it
  $('plain').focus()
  await settle()
  assert.equal(document.activeElement, document.body)
})

test('watchCanvasKeys: the function it returns stops watching', async () => {
  const off = keys.watchCanvasKeys(canvas)
  off()
  await press($('plain'))
  assert.equal(document.activeElement, $('plain'))
})

test('watchCanvasKeys: with no canvas on the page nothing is blurred', async () => {
  stop = keys.watchCanvasKeys(() => null)
  await press($('plain'))
  assert.equal(document.activeElement, $('plain'))
})

// r2w3-1213 walk B: a menu opened by a press and closed with Escape gives the keyboard back to its control, and the
// pointer rule then blurred it (~244 ms later), leaving it on the page body. Escape is a key: a keyboard return keeps it.
test('watchCanvasKeys: a menu opened by a press and closed with Escape leaves the keyboard on the control that opened it', async () => {
  stop = keys.watchCanvasKeys(canvas)
  const menu = document.createElement('div')
  menu.className = 'MuiPopover-root'
  document.body.append(menu)
  await press($('plain'))
  const item = document.createElement('button')
  menu.append(item)
  item.focus()
  fire(item, 'keydown', { key: 'Escape' })
  menu.remove()
  $('plain').focus()
  await settle(300)
  assert.equal(document.activeElement, $('plain'))
})

// Focus a part of the page gives back on purpose as it closes (returnFocus: the agent details, closed with a click
// outside) stays where it was given; the next press clears that, and the pointer rule applies again.
test('watchCanvasKeys: focus given back with returnFocus stays; the next press hands the keyboard back as before', async () => {
  const { returnFocus } = await import('../web/app/imports/api/client/focusReturn.mjs')
  stop = keys.watchCanvasKeys(canvas)
  const menu = document.createElement('div')
  menu.className = 'MuiPopover-root'
  document.body.append(menu)
  await press($('plain'))
  // a click outside closes it, and it gives focus back on purpose
  fire(menu, 'pointerdown')
  fire(menu, 'pointerup')
  fire(menu, 'click')
  menu.remove()
  assert.equal(returnFocus($('plain')), true)
  await settle(300)
  assert.equal(document.activeElement, $('plain'), 'given back: it stays')
  await press($('plain'))
  assert.equal(document.activeElement, document.body, 'pressed again: handed back')
  assert.equal(returnFocus(null), false)
})
