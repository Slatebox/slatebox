// A board that names a connected tool holds that tool's real items or is empty and says why (owner, 2026-12-26): which
// tool some words are about, the lanes, the draft without its cards, and the sentences (tool-boards.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { EXAMPLE_WORDS, WORK_TOOLS, exampleSource, itemLabel, lanesBoard, readsLine, sourceOf, sourceWords, toolOfBoard, toolSource, untouched } from '../web/app/imports/api/common/tool-boards.mjs'
import { withoutCards, withoutExamples } from '../web/app/server/tool-boards/board.mjs'
import { boardFor, describedBoard } from '../web/app/server/tool-boards/draft.mjs'
import { draftBy, decided } from '../web/app/server/own-facts.mjs'
import { createTalkBuild, draftBoards } from '../web/app/server/start/talk-build.mjs'
import { createComponentDrafts } from '../web/app/server/library/component-draft.mjs'
import { matchToolBoard } from '../web/app/imports/api/common/chat-intents/tool-board.mjs'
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
  const { workshop, gone } = withoutExamples(mine, source)
  assert.deepEqual([workshop.cards.map((card) => card.label), gone], [['Mine now', 'New'], ['c2']])
  assert.equal(exampleSource({ cards: [] }), null)
})

test('examples: one somebody has worked on since stays, whatever they did to it', () => {
  const card = (n, laneId = 'a') => ({ id: `c${n}`, label: `Card ${n}`, laneId })
  const board = validateWorkshop({ version: 1, title: 'B', lanes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], cards: [card(1), card(2), card(3), card(4, 'b')] }), source = exampleSource(board)
  const left = (cards, more = {}, from = source) => untouched(from, validateWorkshop({ ...board, ...more, cards }))
  const [one, two, three, four] = board.cards
  assert.deepEqual(left(board.cards), ['c1', 'c2', 'c3', 'c4'])
  // (as a database may give it back, its fields in another order; and beside cards of their own)
  assert.deepEqual(left([{ laneId: 'a', label: 'Mine', id: 'm1' }, ...board.cards.map(({ id, label, laneId }) => ({ laneId, label, id }))]), ['c1', 'c2', 'c3', 'c4'])
  assert.deepEqual(left([one, { ...two, label: 'Ours' }, three, four]), ['c1', 'c3', 'c4'], 'renamed')
  assert.deepEqual(left([one, three, four, { ...two, laneId: 'b' }]), ['c1', 'c3', 'c4'], 'moved to another lane')
  assert.deepEqual(left([one, { ...two, look: { backgroundColor: '#ffd966' } }, three, four]), ['c1', 'c3', 'c4'], 'given a color')
  assert.deepEqual(left(board.cards, { lines: [{ id: 'l1', parentId: 'c2', childId: 'note-7' }] }), ['c1', 'c3', 'c4'], 'joined by a line')
  assert.deepEqual(left([two, one, three, four]), ['c3', 'c4'], 'another order in their lane: which of them was moved nobody can say')
  assert.deepEqual(left([one, three, four]), ['c1', 'c3', 'c4'], 'one taken off by hand')
  // kept before each was known by how it stood: by its words, as then
  const { drafted: _drafted, ...before } = source
  assert.deepEqual(left([one, three, four, { ...two, laneId: 'b' }], {}, before), ['c1', 'c3', 'c4', 'c2'])
  assert.deepEqual([sourceOf(source, []), Object.keys(sourceOf(source, ['c2']).cards), sourceOf(source, ['c2']).drafted.map(({ id }) => id), 'drafted' in sourceOf(before, ['c2'])], [null, ['c2'], ['c2'], false])
  assert.deepEqual([1, 7].map(EXAMPLE_WORDS.cleared), ['1 example card cleared.', '7 example cards cleared.'])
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
  assert.match(readsLine({ title: 'GitHub release checklist', brief: 'The tasks before each release.', tools: ['GitHub'] }), /no cards/)
})

test('the state is the server’s: no page save writes it; the card loads only with a slate that has one', () => {
  assert.ok(protectedOptions.has('boardSource'))
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /const BoardSourceCard = lazy\(\(\) => import\('\.\.\/components\/source\/BoardSourceCard'\)\)/)
  assert.match(canvas, /nativeBoard\.options\?\.boardSource && !asEmbed && \(/)
})

test('no tool is read for a student of any class, nor on a class’s slate, one a student wrote on or a copy of one', () => {
  const server = readFileSync(new URL('../web/app/server/tool-boards/meteor.js', import.meta.url), 'utf8')
  assert.match(server, /'teams\.role': 1, 'teams\.disabled': 1/)
  assert.match(server, /isStudentAnywhere\(user\) \|\| \(await classCopyMark\(\{ slateId: slate\._id \}\)\)\.classCopy\) return false/)
})

test('in a chat: the one sentence that can only mean their items on a board needs no agent; any other goes to it', () => {
  for (const words of ['a board of my open PRs', 'Make a board of my open pull requests', 'can you build a kanban of my Linear tickets', 'put my open PRs on a board', 'board of my open PRs', 'I would like a board of our Jira issues here, please'])
    assert.deepEqual(matchToolBoard(words), { message: words }, words)
  // the agent says by their meaning what these want (own-facts.mjs), examples and items they write out included
  for (const words of ['Add a card for my PR review', 'How do I see my open PRs?', 'Make a presentation about my open PRs', 'a board that explains pull requests to new people', 'a board of my tasks', 'a board of my issues', 'Make a sprint board',
    'a board of my open PRs, fake ones are fine', 'a board of my Jira issues: login loops, late mail', 'Build a board to improve our PR reviews', 'Haz notas con mis PRs abiertos', 'connect GitHub', 'Add an issues lane'])
    assert.equal(matchToolBoard(words), null, words)
})

const LANES = { version: 1, title: 'Work', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: [] }
// a drafting agent that says what the board needs is theirs alone (own-facts.mjs)
const lacks = (from) => { decided({ kind: 'missing', from, say: 'Paste them here.' }); return structuredClone(LANES) }

test('the start page’s doors: a plan’s board of their own pull requests is their tool’s, by what its draft says it needs', async () => {
  const saved = [], asked = []
  const ids = await draftBoards({
    connectedTools: async () => [{ name: 'GitHub', cardId: 'github' }], draft: async (input) => { asked.push(input); return lacks('GitHub pull requests') },
    library: { saveMade: async (_principal, input) => { saved.push(input); return { itemId: `i${saved.length}` } } },
  }, { principal: { userId: 'mira' }, user: { _id: 'mira' }, summary: 'I want to see what can ship.', madeFor: { kind: 'tile', tileId: 't' },
    boards: [{ kind: 'component', name: 'What can ship', why: 'You ship twice a week.', brief: 'Lanes for my pull requests: draft, in review and ready.' }, { kind: 'component', name: 'A board of my open PRs', why: 'For the wall.', brief: 'Mine.' }] })
  assert.deepEqual([ids, asked.length], [['i1', 'i2'], 1], 'the one sentence needs no draft')
  assert.deepEqual(saved.map((item) => [item.title, item.workshop.cards.length, item.source.from, item.source.subject]), [['What can ship', 0, 'tool', 'prs'], ['A board of my open PRs', 0, 'tool', 'prs']])
})

test('the start page: their own items asked for open on the board at once; never from a link somebody else wrote', () => {
  const methods = readFileSync(new URL('../web/app/server/methods/first-slate.js', import.meta.url), 'utf8')
  assert.match(methods, /const ofTool = answer\.via === 'brief' \? null : await toolBoardSlate\(user, answer\)/)
  assert.match(methods, /const ofTool = answer\.welcome \? null : await toolBoardSlate\(user, answer\)/)
})

test('an outside agent’s door: the same board, filled on the person’s own slate, and the outline counts what is really there', async () => {
  const built = []
  let asked = 0
  const drafts = createComponentDrafts({
    draft: async () => { asked += 1; return lacks('GitHub pull requests') }, connectedTools: async () => [{ name: 'GitHub', cardId: 'github' }],
    library: { canBuildDrafted: async () => {}, buildDrafted: async (_principal, input) => { built.push(input); return { shareId: 's1', revision: 1, boardId: 'main' } } },
    fill: async () => ({ sources: { main: { from: 'tool', state: 'filled', count: 3 } }, revision: 2 }),
  })
  const made = await drafts.draft({ userId: 'mira', kind: 'agent' }, { description: 'A board of my open pull requests by state' })
  assert.deepEqual([asked, built[0].workshop.cards.length, built[0].source.subject], [1, 0, 'prs'])
  assert.deepEqual([made.revision, made.kind, made.outline.cards, made.outline.lanes.length], [2, 'component', 3, 5])
  // and why, where it is empty: the agent hears what its person reads
  const refused = createComponentDrafts({
    draft: async () => lacks('GitHub pull requests'), connectedTools: async () => [], library: { canBuildDrafted: async () => {}, buildDrafted: async () => ({ shareId: 's1', revision: 1, boardId: 'main' }) },
    fill: async () => ({ sources: { main: { from: 'tool', name: 'GitHub', ref: 'github', subject: 'prs', state: 'connect' } }, revision: 1 }),
  })
  assert.match((await refused.draft({ userId: 'mira', kind: 'agent' }, { description: 'A board of my open pull requests by state' })).note, /^GitHub is not connected, so this board is empty\./)
})

test('the board builder: a board of what a tool holds has its lanes, no cards, and says what Keep does', () => {
  const workshop = { version: 1, title: 'Pages', lanes: [{ id: 'a', label: 'New' }, { id: 'b', label: 'Tidy' }], cards: [{ id: 'c1', label: 'Made up', laneId: 'a' }] }
  const said = (kind, from) => ({ kind, from, say: 'Paste them here.' })
  const bugs = describedBoard({ tools, message: 'What we are fixing, in lanes', own: said('missing', 'GitHub issues'), workshop })
  assert.deepEqual([bugs.workshop.cards.length, bugs.source.subject], [0, 'issues'])
  assert.match(bugs.said, /Slatebox puts your own issues from GitHub on it\.$/)
  const pages = describedBoard({ tools, message: 'Lanes for the Notion pages we tidy', own: said('missing', 'Notion'), workshop })
  assert.deepEqual([pages.workshop.cards.length, pages.workshop.lanes.length, pages.source.state], [0, 2, 'unsupported'])
  assert.match(pages.said, /Nothing was made up\.$/)
  // (as the draft hands it on: what they did not give, and does not say it is an example, is off before)
  const none = describedBoard({ tools, message: 'Our customers by region', own: said('missing'), workshop: draftBy(said('missing'), workshop) })
  assert.deepEqual([none.workshop.cards.length, none.source, none.said], [0, null, 'Paste them here.'])
  assert.equal(describedBoard({ tools, message: 'Lanes for my GitHub bugs: login loops, late mail and a wrong total', own: said('not_needed'), workshop }), null, 'the bugs they wrote out are the board’s')
  assert.equal(describedBoard({ tools, message: 'a board of my open PRs' }).source.subject, 'prs', 'the one sentence needs no draft')
})

test('what is said is about what was asked for: one organization, a board with no room, a pull request from years ago', () => {
  const source = toolSource({ ref: 'github', name: 'GitHub', subject: 'prs' })
  assert.equal(sourceWords({ ...source, state: 'none', scope: 'northwind' }).text, 'No open pull requests for you in northwind on GitHub.')
  assert.equal(sourceWords({ ...source, state: 'filled', scope: 'northwind', count: 1, more: 0 }).text, '1 pull request from your GitHub in northwind.')
  const now = Date.parse('2026-12-26T00:00:00Z')
  const at = (on) => itemLabel({ title: 'T', where: 'a#1', by: 'b', on }, now)
  assert.deepEqual([at('2026-12-20T00:00:00Z'), at('2024-03-03T00:00:00Z')], ['T · a#1 · b · Dec 20', 'T · a#1 · b · Mar 2024'])
})
