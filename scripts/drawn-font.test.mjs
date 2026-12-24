// Drawn notes named "Roboto Sans", a font nobody has: every reader saw them in the browser's own serif (2026-12-24).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'
import { READERS_HAVE, drawnFont } from '../web/app/imports/api/common/drawn-font.mjs'
import { NOTE_FONT } from '../web/app/imports/ui/common/noteStyle.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const SYSTEM = ['Arial', 'Georgia', 'Times New Roman']

test('the fonts a drawn note may keep are the ones the app serves, and three every device has', () => {
  const sheet = app('client/main.html').match(/\/fonts\/(fonts\.[\w.]*css)/)[1]
  const served = new Set([...app(`public/fonts/${sheet}`).matchAll(/font-family:\s*['"]([^'"]+)/g)].map((m) => m[1]))
  assert.deepEqual([...READERS_HAVE].sort(), [...served, ...SYSTEM].sort())
})

test('a font readers have is kept, by its own name; any other gives the font of a note made by hand', () => {
  assert.equal(drawnFont('caveat'), 'Caveat')
  assert.equal(drawnFont('"IBM Plex Mono", monospace'), 'IBM Plex Mono')
  for (const none of [undefined, null, '', 'Roboto Sans', 'Bangers', 'Permanent Marker', {}, 7]) assert.equal(drawnFont(none), NOTE_FONT)
  assert.equal(drawnFont('Bangers', undefined, 'Lora'), 'Lora')
})

test('every font the kinds name to the agent is one readers have or becomes the note font', () => {
  const named = [...JSON.stringify(KINDS).matchAll(/Use varied fonts \(([^)]+)\)/g)].flatMap((m) => m[1].split(', '))
  assert.ok(named.length > 0)
  for (const font of named) assert.ok(READERS_HAVE.includes(drawnFont(font)), font)
})

test('the drawing road and a kind\'s own first note name no font of their own', () => {
  const code = (path) => app(path).replace(/^\s*\/\/.*$/gm, '')
  for (const path of ['imports/api/common/ai.js', 'imports/api/common/initAIConversation.js']) assert.doesNotMatch(code(path), /Roboto/, path)
  assert.match(code('imports/api/common/ai.js'), /drawnFont\(nodeToCreate\.fontFamily/)
})
