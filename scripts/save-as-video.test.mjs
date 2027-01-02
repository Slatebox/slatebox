// "Save as video (MP4)", easy to find (owner, 2027-01-01: it was under Export alone, and nobody found it): beside Present, in the
// presenter and where a presentation is published, always the same words and the same dialog. The dialog itself is a stand-in here
// (presentation-video-page.test.mjs opens the real one).
// Run: node --import ./scripts/one-engine.mjs --test scripts/save-as-video.test.mjs
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { act, automatic, button, closeAll, present, press, settle, until } from './lib/presenter-page.mjs'

registerHooks({ resolve: (what, context, next) => (what.endsWith('/video/open.jsx')
  ? { url: 'data:text/javascript,export const openVideo = (given) => globalThis.__video(given); export const closeVideo = () => globalThis.__given?.onClose?.()', shortCircuit: true } : next(what, context)) })
const { NOT_LOADED, NOT_OPEN, ONE_IS_MADE, SAVE_VIDEO, saveAsVideo } = await import('../web/app/imports/ui/components/presentations/saveAsVideo.mjs')
const { videoOf } = await import('../web/app/imports/ui/components/presentations/video/source.mjs')
const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')

const saved = { _id: 'p1', presentationId: 'p1', version: 1, automatic: true, name: 'The shop', showNarrative: true, ...automatic }
const ESCAPE = 'slatebox:presenter-escape'
afterEach(async () => { await closeAll(); delete globalThis.Meteor.user; globalThis.Meteor.user = () => null; globalThis.__given = null })

async function open({ more = true, making = false, own = saved, ...options } = {}) {
  const given = []
  globalThis.__video = (ask) => { if (making) return false; given.push(ask); globalThis.__given = ask; return true }
  globalThis.Meteor.callAsync = async (name) => (/update/i.test(name) ? { updated: [], deleted: [] } : /analyze/i.test(name) ? structuredClone(own) : { presentations: [structuredClone(own)] })
  const talk = await present(options)
  await settle(60)
  if (more) await press(await until(() => button('More presenter options'), 'More'))
  return { ...talk, given }
}

test('the words are the same everywhere', () => {
  assert.equal(SAVE_VIDEO, 'Save as video (MP4)')
  for (const path of ['components/CanvasToolbar.jsx', 'components/PresentSlate.jsx', 'components/slate/ExportCards.jsx', 'components/chat-cards/VideoCard.jsx', 'components/presentations/video/VideoSheet.jsx']) {
    assert.match(ui(path), /\bSAVE_VIDEO\b/, path)
    assert.doesNotMatch(ui(path), /name="Video"|>\s*Make a video\s*</, path)
  }
})

test('in the presenter it stands behind More: the talk pauses, and the dialog gets this slate and this version', async () => {
  const talk = await open()
  await talk.at(2)
  await act(async () => { talk.set((was) => ({ ...was, isPlaying: true })) })
  await press(await until(() => button(SAVE_VIDEO), 'the row'))
  const [ask] = await until(() => talk.given.length && talk.given, 'the dialog')
  assert.deepEqual([ask.shareId, ask.title, ask.presentationId], ['abc123', 'The shop', 'p1'])
  assert.ok(JSON.parse(ask.slateJSON).nodes.length > 3)
  assert.equal(talk.now().isPlaying, false)
  assert.equal(button(SAVE_VIDEO), undefined, 'the sheet it was pressed in has closed')
})

test('while the dialog is open no key reaches the talk, and leaving full screen closes the dialog first; then the talk stands where it was', async () => {
  const talk = await open(), heard = []
  const listen = (event) => heard.push(event.key)
  window.addEventListener('keydown', listen)
  const key = (name) => document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  const leaves = () => document.dispatchEvent(new window.CustomEvent(ESCAPE, { cancelable: true }))
  try {
    await talk.at(2)
    key('ArrowRight')
    assert.deepEqual(heard, ['ArrowRight'])
    await press(await until(() => button(SAVE_VIDEO), 'the row'))
    await until(() => talk.given.length, 'the dialog')
    await settle()
    key('ArrowRight'); key(' ')
    assert.deepEqual(heard, ['ArrowRight'])
    await act(async () => { assert.equal(leaves(), false, 'the presenter stays') })
    await settle()
    assert.equal(talk.now().currentView, 2)
    key('ArrowLeft')
    assert.deepEqual(heard, ['ArrowRight', 'ArrowLeft'])
    assert.equal(leaves(), true, 'the next one ends the talk, as always')
  } finally { window.removeEventListener('keydown', listen) }
})

test('Escape closes the dialog also while the focus is on nothing, as just after a press in the settings, which went with their panel', async () => {
  const talk = await open(), heard = [], listen = (event) => heard.push(event.key)
  window.addEventListener('keydown', listen)
  const key = (name) => act(async () => { document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
  try {
    await press(await until(() => button(SAVE_VIDEO), 'the row'))
    await until(() => talk.given.length, 'the dialog')
    await settle()
    await key('Escape')
    await settle()
    assert.deepEqual(heard, [], 'the talk does not hear it')
    await key('ArrowLeft')
    assert.deepEqual(heard, ['ArrowLeft'], 'the dialog has gone')
  } finally { window.removeEventListener('keydown', listen) }
})

test('a video on its way already: nothing opens, and its own card says so; a second notice would lie behind that card (walk of door-2)', async () => {
  const talk = await open({ making: true }), heard = [], listen = (event) => heard.push(event.key)
  window.addEventListener('keydown', listen)
  try {
    await press(await until(() => button(SAVE_VIDEO), 'the row'))
    await settle()
    await settle()
    assert.deepEqual(talk.given, [])
    assert.ok(!document.body.textContent.includes(ONE_IS_MADE))
    await act(async () => { document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })) })
    assert.deepEqual(heard, ['ArrowLeft'], 'the talk hears its keys again')
  } finally { window.removeEventListener('keydown', listen) }
  assert.match(ui('components/CanvasToolbar.jsx'), /if \(why !== ONE_IS_MADE\) setTold\(why\)/)
})

test('the presentation\'s settings have it where they say who can see it', async () => {
  const talk = await open()
  await press(await until(() => button('Presentation settings'), 'the settings'))
  const line = await until(() => document.querySelector('[data-present-video="settings"]'), 'the line')
  assert.equal(line.textContent, SAVE_VIDEO)
  await press(line)
  await until(() => talk.given.length, 'the dialog')
})

test('who may not export the slate does not see it: somebody who only watches, and a guest before their work is saved', async () => {
  await open({ more: false, canAuthor: false })
  assert.equal(button('More presenter options'), undefined)
  await closeAll()
  globalThis.Meteor.user = () => ({ _id: 'g', isAnonymous: true })
  await open()
  assert.ok(button('Presentation settings'), 'the sheet is open')
  assert.equal(button(SAVE_VIDEO), undefined)
})

test('beside Present: for whoever has Export, a guest is asked to save first as Export asks', () => {
  const toolbar = ui('components/CanvasToolbar.jsx'), from = toolbar.indexOf('const presentItems = ['), list = toolbar.slice(from, toolbar.indexOf('].filter(Boolean)', from))
  assert.match(list, /manage && slate && \{ key: 'video', label: SAVE_VIDEO, icon: <MovieOutlined \/>, run: saveVideo \}/)
  assert.match(toolbar, /const saveVideo = async \(\) => \{\s+if \(guest\) \{ onOutput\('export'\); return \}/)
})

test('one helper: nothing opens and a sentence comes back when one is being made or the code does not come', async () => {
  const engine = { nodes: { allNodes: [] }, exportJSON: () => '{"options":{},"nodes":[]}' }
  globalThis.__video = () => true
  assert.equal(await saveAsVideo({ engine, shareId: 's' }), '')
  globalThis.__video = () => false
  assert.equal(await saveAsVideo({ engine, shareId: 's' }), ONE_IS_MADE)
  globalThis.__video = () => { throw new Error('offline') }
  assert.equal(await saveAsVideo({ engine, shareId: 's' }), NOT_LOADED)
})

test('without an engine it takes the slate that is open; a copy that cannot be drawn is never said to have no presentation (walk of door-1)', async () => {
  const given = [], was = window.slate
  globalThis.__video = (ask) => given.push(ask)
  try {
    // (what the page keeps of the slate: its fields, and no engine; the toolbar has only this)
    for (const copy of [{ shareId: 's', options: { name: 'Order desk' }, nodes: [] }, null]) {
      window.slate = copy
      assert.equal(await saveAsVideo({ shareId: 's', title: 'Order desk' }), NOT_OPEN)
    }
    assert.deepEqual(given, [])
    window.slate = { v2: { nodes: { allNodes: [] }, exportJSON: () => '{"options":{"name":"Order desk"},"nodes":[{"options":{"id":"a","text":"Order comes in"}}]}' } }
    assert.equal(await saveAsVideo({ shareId: 's' }), '')
    assert.match(given[0].slateJSON, /Order comes in/)
    assert.equal(given[0].title, 'Order desk')
  } finally { window.slate = was }
  assert.doesNotMatch(ui('components/CanvasToolbar.jsx'), /saveAsVideo\(\{[^}]*engine/)
})

test('the version the presenter shows is the one filmed; without one, the newest as before', async () => {
  const two = [{ ...saved, _id: 'new', name: 'New' }, { ...saved, _id: 'old', name: 'Old' }]
  const call = async (name, { asPublished } = {}) => (name === 'presentations.forPlayer' && !asPublished ? { presentations: structuredClone(two) } : null)
  const nodesOf = (await import('./lib/presenter-page.mjs')).nodes, json = JSON.stringify({ options: {}, nodes: nodesOf })
  assert.equal((await videoOf({ shareId: 's', slateJSON: json, call, presentationId: 'old' })).name, 'Old')
  assert.equal((await videoOf({ shareId: 's', slateJSON: json, call, presentationId: 'gone' })).name, 'New')
  assert.equal((await videoOf({ shareId: 's', slateJSON: json, call })).name, 'New')
})
