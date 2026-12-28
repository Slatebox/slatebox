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
test('a video asked for without saying of what is one of this slate, in German and Spanish too', () => {
  for (const [said, shape] of [
    ['export video', 'wide'], ['make a video', 'wide'], ['make a video for tiktok', 'tall'], ['can I download the video', 'wide'], ['make a vertical video for tiktok of this', 'tall'], ['Make a video.', 'wide'],
    ['make a short video of this', 'wide'], ['make YouTube Shorts', 'tall'], ['turn this into a short video version', 'wide'],
    ['Mach ein Video daraus', 'wide'], ['Erstelle ein Video', 'wide'], ['Video exportieren', 'wide'], ['als MP4 exportieren', 'wide'], ['Kannst du ein Video für TikTok machen?', 'tall'], ['Mach ein TikTok davon', 'tall'],
    ['Kann ich das Video herunterladen?', 'wide'], ['Mach bitte ein kurzes Video aus dieser Präsentation', 'wide'], ['Lade das als Video herunter', 'wide'], ['Erstelle ein quadratisches Video davon', 'square'], ['verwandle das in ein Video', 'wide'],
    ['Haz un video de esto', 'wide'], ['Haz un vídeo', 'wide'], ['exportar video', 'wide'], ['Descargar en MP4', 'wide'], ['¿Puedes hacer un video para TikTok?', 'tall'], ['Convierte esto en un video vertical', 'tall'],
    ['¿Puedo descargar el video?', 'wide'], ['Haz un video corto de esta presentación', 'wide'], ['Crea un video cuadrado de esto', 'square'], ['Haz un TikTok de esto', 'tall'],
  ]) {
    const found = matchChatIntent(said, {})
    assert.equal(found?.intent, 'export.video', said)
    assert.equal(found.args.shape, shape, said)
  }
})
test('whoever wants the slate shorter gets a shorter slate, never a video', () => {
  for (const said of [
    'make a short version of this', 'turn this into a short version', 'give me a short version of the slate', 'make a short file of this', 'make a short of this', 'make a quick version of this', 'make this a short version', 'save a short version of this',
    'Mach eine kurze Version davon', 'Erstelle eine kurze Fassung dieser Präsentation', 'Mach das kürzer', 'Gib mir eine kurze Version der Tafel', 'Mach eine kurze Datei daraus',
    'Haz una versión corta de esto', 'Convierte esto en una versión corta', 'Dame una versión corta de la pizarra', 'Hazlo más corto', 'Haz un archivo corto de esto',
  ]) assert.equal(matchChatIntent(said, {}), null, said)
})
test('a video of anything else is not this', () => {
  for (const said of ['make a video about cats', 'add a video of a lighthouse', 'add a note that says make a video', 'draw a plan for our TikTok campaign', 'make a flowchart for making a video', 'make a short list of this', 'show the video column', 'make this shorter', 'put a film strip on the left', 'download as PDF', 'make a presentation of this',
    'make a video column', 'export the video notes', 'make a film festival plan', 'make a video about our launch for TikTok', 'Mach ein Video über Katzen', 'Füge ein Video ein', 'Mach einen Plan für unser Video', 'Haz un video sobre gatos', 'Haz un video de gatos', 'Añade un video', 'Haz un plan para el video']) assert.notEqual(matchChatIntent(said, {})?.intent, 'export.video', said)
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
