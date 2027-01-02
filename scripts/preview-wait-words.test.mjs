// While Ask Slatebox drafts a preview, the words above the box move on (launch walk 2026-12-07 on PROD: the welcome
// slate's URL shortener chip took 28 s, then 65 s, and the reader saw only "Preparing the preview… / Cancel" the whole
// time, which reads as stuck to someone arriving from Show HN).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { infographicAsk } from '../web/app/imports/api/common/start-goals.mjs'
import { askMaking } from '../web/app/imports/ui/components/infographics/making.mjs'
import { PREVIEW_WAIT_STEPS, drawingWaitWords, eitherWaitWords, infographicWaitWords, landingWaitWords, previewWaitWords } from '../web/app/imports/api/common/chat-words.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('the words say what is happening, then that a big drawing takes longer, then how to stop', () => {
  assert.equal(previewWaitWords(0), 'Working on it…') // Restated (a human back and forth, 2026-12-27): no words of the machine room
  assert.equal(previewWaitWords(7999), 'Working on it…')
  assert.match(previewWaitWords(8000), /You can write the next thing meanwhile/)
  // Restated (the owner, PROD 2027-01-02: an infographic took 138 s under "up to a minute", then was told to ask for something smaller)
  assert.match(previewWaitWords(30000), /a minute or two/)
  assert.match(previewWaitWords(65000), /up to three minutes/)
  assert.match(previewWaitWords(150000), /longer than usual.*Press Stop/) // Restated (chat that flows, 2026-12-26): the button in the box is called Stop
  assert.equal(previewWaitWords(undefined), 'Working on it…')
  const said = [0, ...PREVIEW_WAIT_STEPS].map(previewWaitWords)
  assert.equal(new Set(said).size, said.length, 'each step says something new')
  for (const words of said) assert.doesNotMatch(words, /\bAI\b/, 'agent, not AI')
})

test('nothing under the three minutes a request is given is called longer than usual, and nobody is told to ask for less', () => {
  for (const words of [previewWaitWords, eitherWaitWords, drawingWaitWords, infographicWaitWords]) {
    for (const ms of [0, 9000, 26000, 51000, 108000, 149999]) assert.doesNotMatch(words(ms), /longer than usual|smaller|simpler/, `${words.name} at ${ms}`)
    assert.match(words(150000), /longer than usual/, words.name)
  }
})

test('an infographic says the step the server says it is at, and how long one takes', () => {
  assert.equal(infographicWaitWords(0), 'Making your infographic. Usually under a minute.')
  assert.equal(infographicWaitWords(30000, 'facts'), 'Finding the facts… Usually under a minute.')
  assert.equal(infographicWaitWords(30000, 'plan'), 'Planning the page… Usually under a minute.')
  assert.equal(infographicWaitWords(90000, 'draw'), 'Drawing it… This one takes a little longer.')
  assert.equal(infographicWaitWords(1000, 'something new'), infographicWaitWords(1000), 'a step this page does not know is not said')
})

test('a goal picked and then answered is an infographic too: the words sent count, not the words typed', () => {
  const turn = { message: 'global warming', sent: 'Make an infographic about global warming' }
  assert.equal(infographicAsk(turn.message), false)
  assert.equal(infographicAsk(turn.sent ?? turn.message), true)
  assert.match(read('imports/ui/components/NativeCanvasConversation.jsx'), /infographicAsk\(pending\?\.sent \?\? pending\?\.message\)/)
})

test('the step is asked for until it is stopped, keeps the last one named, and a server without it is asked once', async () => {
  const run = (answers) => {
    const steps = [], due = [], cleared = []
    let asked = 0
    const stop = askMaking({ call: async () => { const a = answers[Math.min(asked++, answers.length - 1)]; if (a instanceof Error) throw a; return a }, onStep: (s) => steps.push(s), wait: (f) => due.push(f), clear: (t) => cleared.push(t) })
    return { steps, due, cleared, stop, asked: () => asked, next: async () => due.shift()?.() }
  }
  const going = run([{ step: 'facts' }, null, { step: 'draw' }, new Error('a slow line'), { step: 'draw' }])
  for (let i = 0; i < 5; i++) await going.next()
  assert.deepEqual(going.steps, ['facts', 'draw', 'draw'])
  assert.equal(going.due.length, 1, 'still asking')
  going.stop()
  assert.equal(going.cleared.length, 1)
  await going.next()
  assert.equal(going.steps.length, 3, 'an answer after the stop says nothing')
  assert.equal(going.due.length, 0, 'and asks no more')
  const older = run([Object.assign(new Error('no such method'), { error: 404 })])
  await older.next()
  assert.equal(older.due.length, 0)
  assert.deepEqual(older.steps, [])
})

test('a request tried again starts without the step the first try was at', async () => {
  // useMaking.js's own lines, React's two hooks played by hand: one component, effects run after each render
  const body = read('imports/ui/components/infographics/useMaking.js').replace(/^import.*$/gm, '').replace('export default ', '')
  const timers = [], box = {}
  let answer = null
  const useState = (first) => { if (!('state' in box)) box.state = first; return [box.state, (v) => { box.state = v }] }
  const useEffect = (run, deps) => { box.effect = [run, deps] }
  const hook = new Function('useState', 'useEffect', 'Meteor', 'askMaking', `${body}; return useMaking`)(useState, useEffect, { callAsync: async () => answer },
    (given) => askMaking({ ...given, wait: (f) => { timers.push(f); return f }, clear: (f) => { const i = timers.indexOf(f); if (i >= 0) timers.splice(i, 1) } }))
  const render = (request) => {
    hook('s', request)
    if (!box.deps || box.effect[1].some((v, i) => v !== box.deps[i])) { box.off?.(); box.off = box.effect[0](); box.deps = box.effect[1] }
    return hook('s', request)
  }
  render(1); answer = { step: 'draw' }; await timers.shift()()
  assert.equal(render(1), 'draw')
  answer = null
  assert.equal(render(null), null, 'stopped')
  assert.equal(render(2), null, 'tried again, at once')
  await timers.shift()()
  assert.equal(render(2), null, 'and while the server has no step yet')
  assert.match(read('imports/ui/components/NativeCanvasConversation.jsx'), /useMaking\(shareId,[^\n]*pending \? asked\.current : null\)/, 'the count of requests, never the turn')
})

test('Slatebox waits with its own mark, not three dots', () => {
  const turn = read('imports/ui/components/ChatTurn.jsx')
  assert.equal(turn.match(/<Tiles \/>/g)?.length, 2, 'with words and without')
  assert.match(turn, /<TileLoader size=\{24\} snug \/>/)
  assert.doesNotMatch(turn, /Dots|bounce/)
})

test('Ask Slatebox says the words for how long it has waited, not one fixed line', () => {
  const chat = read('imports/ui/components/NativeCanvasConversation.jsx')
  // Restated (chat that flows, 2026-12-26): nothing holds the box any more; the words stand in the talk, as the turn being answered.
  assert.match(chat, /const doing = [\s\S]{0,600}: previewWaitWords\)\(waited\)\)/)
  assert.match(chat, /<ChatWait words=\{doing \|\| landingWaitWords\(lastWait\.current,\{turn:turn\.id,busy\}\) \|\| previewWaitWords\(waited\)\}/)
  assert.doesNotMatch(chat, />Working on it…|reason:'Working on it…'/)
  assert.match(chat, /PREVIEW_WAIT_STEPS\.map\(ms=>setTimeout\(/)
})

test('what is done goes on the slate: the words of its last step stay until its reply stands, never back to the first ones', () => {
  const at = { turn: 'a', words: infographicWaitWords(30000, 'draw') }
  assert.equal(landingWaitWords(at, { turn: 'a', busy: 'keeping' }), 'Drawing it… Usually under a minute.')
  // another turn's words are never said for this one, nor when nothing goes on the slate
  assert.equal(landingWaitWords(at, { turn: 'b', busy: 'keeping' }), null)
  assert.equal(landingWaitWords(at, { turn: 'a', busy: null }), null)
  assert.equal(landingWaitWords(null, { turn: 'a', busy: 'keeping' }), null)
  const pane = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(pane, /useEffect\(\(\) => \{if\(pending && doing\) lastWait\.current=\{turn:pending\.id,words:doing\}\}\)/)
  assert.match(pane, /<ChatWait words=\{doing \|\| landingWaitWords\(lastWait\.current,\{turn:turn\.id,busy\}\) \|\| previewWaitWords\(waited\)\}/)
})
