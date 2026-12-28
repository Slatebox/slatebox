// "No music or 3D": two switches in one sentence, read by code (switched-off.mjs). Everything else goes on to its own reader.
// Run: node --test scripts/switched-off.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liftAsk, liftUnsure } from '../web/app/imports/api/common/lift-ask.mjs'
import { refineSound } from '../web/app/imports/api/common/slate-sound.mjs'
import { switchedOff, takesBack } from '../web/app/imports/api/common/switched-off.mjs'

const NOW = { on: true, music: 'own', level: 0, effects: { set: 'wood', soft: 0, dark: 0, short: 0 }, made: null }

test('both are switched off, in the ways people say it', () => {
  for (const words of ['no music or 3D', 'No 3D or music please', 'no music, no 3D', 'no 3D and no music', 'no music and no 3D', 'without music or 3D', 'turn off the music and the 3D', 'turn off 3D and music', 'stop the 3D and the music',
    'stop the music and the 3D', 'music and 3D off', 'turn the music and the 3D off', 'turn the 3D off and the music off', 'music off, 3D off', '3D off and music off', 'please turn off the 3-D and the background music', "I don't want music or 3D", 'neither music nor 3D', 'remove the music and the 3D']) {
    assert.deepEqual(switchedOff(words, NOW), { lift: { want: 'off' }, change: { music: 'none' } }, words)
  }
  for (const words of ['no sound or 3D', 'turn off the sound and the 3D', 'no music, no sound effects, no 3D']) assert.deepEqual(switchedOff(words, NOW)?.change, { on: false }, words)
  assert.equal(switchedOff('no sound effects or 3D', NOW).change.effects.set, 'none')
})

test('nothing else is: what may want one of them, or is about something else too', () => {
  for (const words of ['no music and 3D', 'no 3D and calm music', 'no 3D, music', 'music and 3D', 'turn on the music and the 3D', 'no music but keep the 3D', '3D and no music', 'no 3D music', 'no music or 3D on step 3', 'no 3D and no pictures', 'shorten it, no music or 3D', 'turn the music down and the 3D off',
    'turn the music and the 3D on', 'no music', 'no 3D', 'stop talking about music and 3D printing', 'remove the music and the 3D step', "don't stop the music or the 3D", '']) assert.equal(switchedOff(words, NOW), null, words)
})

test('each alone is a switch of its own reader', () => {
  for (const words of ['no 3D', '3D off', 'turn off the 3D', 'turn the 3D off', 'stop the 3D', 'stop 3D', 'disable the 3D', 'without 3D', 'no 3D please', 'kill the 3D', 'remove the 3D', 'I do not want 3D', 'switch 3D off']) assert.deepEqual(liftAsk(words, { presenting: true }), { want: 'off' }, words)
  for (const words of ['no music', 'music off', 'stop the music', 'turn off the music', 'without music', 'remove the music', 'mute the music', 'switch the music off', 'no music please', "I don't want music"]) assert.deepEqual(refineSound(words, NOW), { change: { music: 'none' } }, words)
  // what stands between two readings is asked back about, and makes no new plan
  for (const words of ['no music and 3D', 'no music but keep the 3D', 'keep the 3D, not the music']) assert.equal((liftAsk(words, { presenting: true }) ?? liftUnsure(words))?.unsure, true, words)
  for (const words of ['no slide about music and 3D', 'add a step on our 3D printer, no music department', 'make the music department bigger']) assert.equal(liftUnsure(words), null, words)
})

test('what puts the sound back is what it was, and there is none where nothing changed', () => {
  assert.deepEqual(takesBack(NOW, { music: 'none' }), { music: 'own' })
  assert.deepEqual(takesBack({ ...NOW, music: 'bank', piece: 'amber' }, { music: 'none' }), { piece: 'amber' })
  assert.deepEqual(takesBack({ ...NOW, music: 'made', made: { id: 'm1' } }, { music: 'none' }), { music: 'made' })
  assert.deepEqual(takesBack(NOW, { on: false }), { on: true })
  assert.deepEqual(takesBack(NOW, { effects: { ...NOW.effects, set: 'none' } }), { effects: NOW.effects })
  for (const [was, change] of [[{ ...NOW, on: false }, { music: 'none' }], [{ ...NOW, music: 'none' }, { music: 'none' }], [NOW, { level: -1 }], [NOW, { piece: 'fits' }], [null, { music: 'none' }]]) assert.equal(takesBack(was, change), null)
})
