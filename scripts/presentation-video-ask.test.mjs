// "Make a TikTok of this": which words open the Video card, in which shape, and which stay with something else.
import test from 'node:test'
import assert from 'node:assert/strict'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { musicFor } from '../web/app/imports/ui/components/presentations/video/source.mjs'
import { loadScore, SCORE_IDS } from '../web/app/imports/ui/components/presentations/sound/scores/index.mjs'
import { PIECES } from '../web/app/imports/api/common/bank-pieces.mjs'

test('words that ask for a video of this, and the shape they mean', () => {
  for (const [said, shape] of [
    ['make a TikTok of this', 'tall'], ['Make a video of this presentation', 'wide'], ['turn this into a video', 'wide'], ['download as MP4', 'wide'], ['export this as an mp4', 'wide'],
    ['can you make a reel from this slate?', 'tall'], ['turn my presentation into a YouTube video', 'wide'], ['make a YouTube short of this', 'tall'], ['create a square video of the slides', 'square'],
    ['please make a video of this for Instagram', 'wide'], ['convert this to a vertical video', 'tall'], ['i want this as a video', 'wide'], ['save the presentation as a movie', 'wide'],
  ]) {
    const found = matchChatIntent(said, {})
    assert.equal(found?.intent, 'export.video', said)
    assert.equal(found.args.shape, shape, said)
    assert.equal(found.card, 'video')
  }
})
test('a video of anything else is not this', () => {
  for (const said of ['make a video about cats', 'add a video of a lighthouse', 'add a note that says make a video', 'draw a plan for our TikTok campaign', 'make a flowchart for making a video', 'make a short list of this', 'show the video column', 'make this shorter', 'put a film strip on the left', 'download as PDF', 'make a presentation of this']) assert.notEqual(matchChatIntent(said, {})?.intent, 'export.video', said)
})
test('a piece made with a model stays in Slatebox, and the one of ours that goes along is named', async () => {
  for (const piece of PIECES) {
    const { score, name, instead } = musicFor({ on: true, music: piece.by === 'made' ? 'bank' : 'own', piece: piece.id })
    assert.ok(SCORE_IDS.includes(score) && await loadScore(score), `${piece.id} → ${score}`)
    assert.equal(instead, piece.by === 'made' ? piece.name : null)
    if (piece.by !== 'made') assert.equal(name, piece.name)
  }
  assert.deepEqual(musicFor({ on: true, music: 'made', made: { id: 'abc', name: 'Rain on tin' } }).instead, 'Rain on tin')
  assert.ok(SCORE_IDS.includes(musicFor(null).score))
})
