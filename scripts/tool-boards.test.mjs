// A board that names a connected tool holds that tool's real items or is empty and says why (owner, 2026-12-26): which
// tool some words are about, the lanes, the draft without its cards, and the sentences (tool-boards.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { WORK_TOOLS, exampleSource, lanesBoard, readsLine, sourceWords, toolOfBoard, toolSource } from '../web/app/imports/api/common/tool-boards.mjs'
import { withoutCards, withoutExamples } from '../web/app/server/tool-boards/board.mjs'
import { boardFor } from '../web/app/server/tool-boards/draft.mjs'
import { protectedOptions } from '../web/app/imports/api/common/protected-options.mjs'

const tools = [{ name: 'GitHub', cardId: 'github' }, { name: 'Linear', cardId: 'linear' }, { name: 'Jira, Confluence and Loom', cardId: 'atlassian' }, { name: 'Notion', cardId: 'notion' }]
const about = (words, extra = {}) => { const found = toolOfBoard({ tools, words: [].concat(words), ...extra }); return found && [found.ref, found.subject, found.connected] }

test('which connected tool a board is about, and what of it', () => {
  assert.deepEqual(about('GitHub PRs ready to ship'), ['github', 'prs', true])
  assert.deepEqual(about(['Ready to merge', 'Which GitHub pull requests can ship']), ['github', 'prs', true])
  assert.deepEqual(about('Bugs from GitHub to triage'), ['github', 'issues', true])
  assert.deepEqual(about('Monday sprint planning in Linear'), ['linear', 'issues', true])
  assert.deepEqual(about('My jira tickets'), ['atlassian', 'issues', true])
  assert.deepEqual(about('Review Confluence pages', { uses: ['Jira, Confluence and Loom'] }), ['atlassian', null, true])
  assert.deepEqual(about('Notion pages to tidy'), ['notion', null, true])
  assert.deepEqual(about('Weekly plan', { uses: ['GitHub'] }), ['github', null, true])
})

test('ordinary words are not a tool: a linear process, the notion of a plan, a general board', () => {
  for (const words of ['A linear process with five steps', 'The notion of a good plan', 'Morning bug queue triage', 'A board about pull requests, to teach new people']) assert.equal(about(words), null, words)
})

test('a person asking for their own: pull requests are GitHub’s, connected or not; a general ask stays general', () => {
  assert.deepEqual(about('a board of my open PRs', { asked: true }), ['github', 'prs', true])
  assert.deepEqual(toolOfBoard({ tools: [], words: ['a board of my open PRs'], asked: true }), { ref: 'github', name: 'GitHub', subject: 'prs', connected: false })
  assert.equal(toolOfBoard({ tools: [], words: ['a board of my open PRs'] }), null)
  assert.equal(about('a board that explains pull requests to new people', { asked: true }), null)
  assert.equal(about('my tasks for the week', { asked: true }), null)
})

test('its lanes stand as a board on their own, for every subject', () => {
  for (const [ref, tool] of Object.entries(WORK_TOOLS)) for (const subject of Object.keys(tool.subjects)) {
    const board = validateWorkshop(lanesBoard({ ref, subject }, 'Mine'))
    assert.ok(board.lanes.length >= 2 && board.lanes.length <= 5 && board.cards.length === 0, ref + subject)
  }
})

test('a tool that can be read asks for no draft; one that cannot keeps the draft’s lanes and drops its cards', async () => {
  const draft = { version: 1, title: 'Pages', lanes: [{ id: 'a', label: 'New' }, { id: 'b', label: 'Tidy', capacity: 2 }], cards: [{ id: 'c1', label: 'Made up', laneId: 'a', allowedLaneIds: ['a', 'b'] }] }
  let asked = 0
  const made = (words) => boardFor({ tools, words: [words], title: 'T', draft: async () => { asked += 1; return structuredClone(draft) } })
  const prs = await made('GitHub PRs ready to ship')
  assert.deepEqual([asked, prs.board.cards.length, prs.source.state], [0, 0, 'unread'])
  const notion = await made('Notion pages to tidy')
  assert.deepEqual([asked, notion.board.cards.length, notion.board.lanes.map((lane) => lane.capacity ?? null), notion.source.state], [1, 0, [null, 2], 'unsupported'])
  const general = await made('Morning bug queue')
  assert.deepEqual([general.board.cards.length, general.source.from], [1, 'examples'])
  // a draft of a map, or one that does not stand without its cards, still gives lanes
  assert.equal(withoutCards({ version: 1, title: 'M', lanes: [{ id: 'a', label: 'A', station: { column: 0, row: 0, next: [], outcome: 'x' } }], cards: [] }).lanes.length, 3)
})

test('examples: known by what the agent wrote; the board without them keeps the person’s own', () => {
  const board = validateWorkshop({ version: 1, title: 'B', lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], cards: [{ id: 'c1', label: 'One', laneId: 'a' }, { id: 'c2', label: 'Two', laneId: 'a' }] })
  const source = exampleSource(board)
  const mine = validateWorkshop({ ...board, cards: [{ ...board.cards[0], label: 'Mine now' }, board.cards[1], { id: 'c3', label: 'New', laneId: 'b' }] })
  assert.deepEqual(withoutExamples(mine, source).cards.map((card) => card.label), ['Mine now', 'New'])
  assert.equal(exampleSource({ cards: [] }), null)
})

test('the words: plain, American, no "AI", and never "you have none" for a read that failed', () => {
  const source = toolSource({ ref: 'github', name: 'GitHub', subject: 'prs' })
  const said = Object.fromEntries(['filled', 'none', 'failed', 'connect', 'sign_in', 'not_allowed', 'unsupported', 'unread'].map((state) => [state, sourceWords({ ...source, state, count: 24, more: 12 }).text]))
  assert.equal(said.filled, '24 pull requests from your GitHub, and 12 more on GitHub.')
  assert.equal(said.failed, 'Slatebox could not read your GitHub just now, so this board is empty.')
  assert.match(said.none, /^You have no open pull requests/)
  for (const [state, words] of Object.entries(said)) {
    assert.doesNotMatch(words, /\bAI\b|\btalk\b/, state)
    if (state !== 'none') assert.doesNotMatch(words, /You have no/, state)
  }
  assert.equal(readsLine({ title: 'GitHub PRs ready to ship', tools: ['GitHub'] }), 'Reads your open pull requests from GitHub')
  assert.match(readsLine({ title: 'Tidy pages', tools: ['Notion'] }), /no cards/)
  assert.equal(readsLine({ title: 'Morning bugs', tools: [] }), null)
})

test('the state is the server’s: no page save writes it; the card loads only with a slate that has one', () => {
  assert.ok(protectedOptions.has('boardSource'))
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /const BoardSourceCard = lazy\(\(\) => import\('\.\.\/components\/source\/BoardSourceCard'\)\)/)
  assert.match(canvas, /nativeBoard\.options\?\.boardSource && !asEmbed && \(/)
})
