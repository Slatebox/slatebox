// What a person typed is shown letter for letter, signs included ("if x < 3 and y > 5"), and never becomes live HTML: nothing
// is taken out on the way in, everything is escaped or set as text on the way out.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/typed-words.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { poll, rating } from '../web/app/imports/api/common/rooms/activity.mjs'
import { cleanQuestion } from '../web/app/imports/api/common/rooms/questions.mjs'
import { seatNickname } from '../web/app/imports/api/common/rooms/lifetime.mjs'
import { askCardPlan, resultsPlan } from '../web/app/imports/api/common/rooms/layout.mjs'
import { ideaRefusal, ideaRoundSettings, plainWords, withIdea } from '../web/app/imports/api/common/private-ideas.mjs'
import { noteLabel } from '../web/app/imports/api/common/voting.mjs'
import { whatChanged } from '../web/app/imports/api/common/what-changed.mjs'
import { plain as solidName } from '../web/app/imports/api/common/solids/page.mjs'
import { outlineOfSlate, outlineToMarkdown } from '../web/app/imports/api/common/markdown/outline-md.mjs'
import { boardOfChart } from '../web/app/imports/api/common/mermaid/boards.mjs'
import { canvasShellBoard, canvasShellBoardHtml } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { slateSvg } from '../web/app/server/attestations/render.mjs'
import { docRequests, slateOutline } from '../enterprise/server/google/docs.mjs'
import { parseVtt } from '../enterprise/server/live/zoom/import.mjs'

const TYPED = ['if x < 3 and y > 5', '<3', 'a <b> c', '<script>alert(1)</script>', 'a < b > c', '3 > 2']
const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const note = (id, text, more = {}) => ({ options: { id, text, x: 5000, y: 5000, width: 400, height: 120, fontSize: 14, shape: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#111111', ...more } })
// (words drawn over several lines are read back as one)
const drawnWords = (html) => html.replace(/<[^>]*>/g, ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replace(/\s+/g, ' ')

for (const text of TYPED) {
  test(`kept as typed: ${text}`, () => {
    assert.equal(plainWords(text, 200), text)
    const asked = poll.validatePublic({ question: text, options: [text, 'other'] })
    assert.deepEqual([asked.value.question, asked.value.options[0]], [text, text], 'a poll')
    const rated = rating.validatePublic({ question: text, low: text, high: 'much' })
    assert.deepEqual([rated.value.question, rated.value.low], [text, text], 'a rating')
    assert.deepEqual(cleanQuestion(text), { ok: true, text }, 'a question from a phone')
    assert.equal(seatNickname({ identity: 'nickname', typed: text.slice(0, 20) }), text.slice(0, 20).trim(), 'a nickname')
    assert.equal(ideaRoundSettings({ prompt: text }).prompt, text, 'the question of a private round')
    const round = { id: 'r', status: 'open', anonymous: true, ideas: [] }
    assert.equal(ideaRefusal(round, 'ada', { text }), null, 'an idea of signs alone is an idea')
    assert.equal(withIdea(round, 'ada', { id: 'i', text, at: 1 }).ideas[0].text, text)
    assert.equal(noteLabel(note('a', text)), text, 'a note named in a vote')
    assert.equal(solidName(text), text, 'a note named in 3D')
    assert.match(JSON.stringify(whatChanged([note('a', 'before')], [note('a', text)])), new RegExp(JSON.stringify(text).slice(1, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'what a change says')
    const board = boardOfChart({ type: 'kanban', title: text, warnings: [], columns: ['c', 'd'].map((id) => ({ id, text, cards: [{ id: `${id}1`, text }] })) })
    assert.ok(JSON.stringify(board).includes(text), 'a board read from Mermaid')
  })

  test(`and it goes out as text, never as HTML: ${text}`, () => {
    // the results of a poll are notes: their words are set as text by the canvas, and escaped on the first paint
    const slate = { nodes: [note('a', text)] }
    const shell = canvasShellBoardHtml(canvasShellBoard({ options: { id: 's1', name: 'Plan', isPublic: true }, nodes: [{ options: { id: 'n', xPos: 0, yPos: 0, width: 400, height: 120, text, fontSize: 14 } }] }))
    assert.ok(drawnWords(shell).includes(text), 'the first paint shows it')
    assert.doesNotMatch(shell, /<(?:b|script)>/, 'the first paint')
    const svg = slateSvg(slate)
    assert.ok(drawnWords(typeof svg === 'string' ? svg : svg.svg).includes(text), 'the picture of a signed-off version shows it')
    assert.doesNotMatch(typeof svg === 'string' ? svg : svg.svg, /<(?:b|script)>/, 'the picture of a signed-off version')
    const md = outlineToMarkdown(outlineOfSlate({ options: { name: text }, ...slate }))
    assert.ok(md.includes(escaped(text)), 'the outline kept in a repository')
    assert.doesNotMatch(md, /[<>]/, 'no HTML in the repository')
    const said = docRequests(slateOutline({ options: { name: 'Plan' }, ...slate })).map((request) => request.insertText?.text ?? '').join('')
    assert.ok(said.includes(text), 'a Google Doc takes plain text')
  })
}

test('a question on the slate and its results keep the signs', () => {
  const text = 'if x < 3 and y > 5'
  const publicPart = poll.validatePublic({ question: text, options: ['x < 3', 'y > 5'] }).value
  const card = JSON.stringify(askCardPlan({ askId: 'ask1', kind: 'poll', publicPart }))
  const results = JSON.stringify(resultsPlan({
    activity: { id: 'ask1', kind: 'poll', publicPart },
    results: poll.resultRows(poll.recount([{ choices: [0] }, { choices: [1] }], publicPart), publicPart),
  }))
  for (const words of [text, 'x < 3', 'y > 5']) assert.ok(card.includes(words), words)
  for (const words of ['x < 3', 'y > 5']) assert.ok(results.includes(words), words)
})

test('a Zoom transcript loses its own marks and nothing else', () => {
  const said = (cue) => parseVtt(`WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n${cue}`)[0]
  assert.equal(said('Ada: if x < 3 and y > 5').text, 'if x < 3 and y > 5')
  assert.equal(said('Ada: we <3 this').text, 'we <3 this')
  assert.equal(said('Ada: the <head> goes first').text, 'the <head> goes first')
  assert.deepEqual([said('<v Ada>Hello <i>all</i> <00:00:01.500><c.loud>there</c></v>').speaker, said('<v Ada>Hello <i>all</i> <00:00:01.500><c.loud>there</c></v>').text], ['Ada', 'Hello all there'])
})

test('the pages that show typed words set them as text', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  for (const path of ['private/rooms/phone-client.js', 'private/rooms/phone-logic.mjs', 'imports/ui/components/rooms/RoomChrome.jsx', 'imports/ui/components/rooms/room-chrome.mjs',
    'imports/ui/components/ideas/ideas-bar-model.mjs', 'imports/ui/components/voting/voting-bar-model.mjs', 'imports/ui/components/solid/SolidSize.jsx'])
    assert.doesNotMatch(read(path), /innerHTML|insertAdjacentHTML|outerHTML|document\.write|createContextualFragment/, path)
})
