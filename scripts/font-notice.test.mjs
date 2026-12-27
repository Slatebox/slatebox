// A slate's font that cannot be had is drawn in a similar one, and the person is told which
// (imports/api/common/font-notice.mjs; the engine's events.onFontStandIn).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createFontNotice, fontNotice } from '../web/app/imports/api/common/font-notice.mjs'

const standIn = (family, drawnIn = 'Arial') => ({ family, drawnIn, notes: ['n1'] })

test('the sentence names the fonts and what the words are shown in', () => {
  assert.equal(fontNotice([]), null)
  assert.equal(fontNotice([standIn('Poppins')]), 'Poppins could not be loaded, so its words are shown in Arial.')
  assert.equal(fontNotice([standIn('Poppins'), standIn('Rubik')]), 'Poppins and Rubik could not be loaded, so their words are shown in Arial.')
  assert.equal(fontNotice([standIn('Poppins'), standIn('Rubik'), standIn('EB Garamond', 'Georgia')]),
    'Poppins, Rubik and EB Garamond could not be loaded, so their words are shown in similar fonts.')
  assert.equal(fontNotice(['A', 'B', 'C', 'D'].map((family) => standIn(family))), '4 fonts could not be loaded, so their words are shown in Arial.')
})

test('fonts found missing one after another are said together, and each once a visit', async () => {
  const said = new Set()
  const heard = []
  const open = () => createFontNotice((text) => heard.push(text), { said, waitMs: 5 })
  const pause = () => new Promise((resolve) => setTimeout(resolve, 20))
  const first = open()
  first(standIn('Poppins'))
  first(standIn('Rubik'))
  first(standIn('Poppins'))
  await pause()
  assert.deepEqual(heard, ['Poppins and Rubik could not be loaded, so their words are shown in Arial.'])
  const next = open()
  next(standIn('Poppins'))
  await pause()
  assert.equal(heard.length, 1)
  next(standIn('EB Garamond', 'Georgia'))
  await pause()
  assert.equal(heard[1], 'EB Garamond could not be loaded, so its words are shown in Georgia.')
})

test('the canvas says it in its own notice, and an embedded slate does not', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /onFontStandIn: asEmbed \|\| slateBase\.options\?\.isEmbedded \? undefined : createFontNotice\(\(text\) => setMediaNotice\(\{ key: Date\.now\(\), text \}\)\),/)
  assert.match(canvas, /<Snackbar data-media-notice [^>]*message=\{mediaNotice\?\.text\}/)
})
