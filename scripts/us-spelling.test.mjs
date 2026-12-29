// US spelling in what the start conversation shows a visitor (copy rule, 2026-12-05): the start.talk prompts ask for
// American English, and the turn passes through usSpelling before the visitor sees it or a board is drafted from it.
// The person's own words and their site's are kept (a name such as the Centre Pompidou). The turn over stand-ins.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usSpelling, usSpellingTurn } from '../web/app/imports/api/common/us-spelling.mjs'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { CODE_PROMPTS, promptText } from '../web/app/server/ai-control/prompts/index.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'

test('the common UK spellings become US ones, in the same case', () => {
  const cases = [
    ['The centre of the map', 'The center of the map'],
    ['Centred on the team, two centres, centring it', 'Centered on the team, two centers, centering it'],
    ['our favourite colours, a colourful favourite', 'our favorite colors, a colorful favorite'],
    ['Favourites and FAVOURITES', 'Favorites and FAVORITES'],
    ['Organise the organisers; organised, organising', 'Organize the organizers; organized, organizing'],
    ['the organisation and its visualisations', 'the organization and its visualizations'],
    ['Prioritise, customise, summarise, recognise, optimise, categorise, personalise', 'Prioritize, customize, summarize, recognize, optimize, categorize, personalize'],
    ['modernisation, globalisation', 'modernization, globalization'],
    ['behaviour, neighbours, in favour, honourable', 'behavior, neighbors, in favor, honorable'],
    ['a catalogue, catalogued; travelling travellers', 'a catalog, cataloged; traveling travelers'],
    ['a centrepiece', 'a centerpiece'],
  ]
  for (const [uk, us] of cases) assert.equal(usSpelling(uk), us, uk)
})

test('words that only look alike stay as they are', () => {
  const same = 'Exercise, advise, promise, enterprise, otherwise, surprise, emphasis, analysis, concentrate, eccentric, colorful, center, favorite, organize, AI-free'
  assert.equal(usSpelling(same), same)
  assert.equal(usSpelling(''), '')
  assert.equal(usSpelling(null), null)
})

test('the person’s own words and their site’s are kept: a name is not respelled', () => {
  assert.equal(usSpelling('A tour of the Centre Pompidou', { keep: 'Plan a visit to the Centre Pompidou' }), 'A tour of the Centre Pompidou')
  assert.equal(usSpelling('Your Organisation chart, in our colours', { keep: 'Map our Organisation' }), 'Your Organisation chart, in our colors')
  // the same word in the agent's own lowercase is still respelled
  assert.equal(usSpelling('The Garden Centre sits at the centre', { keep: 'our Garden Centre' }), 'The Garden Centre sits at the center')
})

test('a turn: the question and its chips, or every line of the plan, in US spelling', () => {
  const ask = usSpellingTurn({ kind: 'ask', question: 'What should the map centre on?', suggestions: ['Our favourites', 'Colour scheme'] })
  assert.deepEqual(ask, { kind: 'ask', question: 'What should the map center on?', suggestions: ['Our favorites', 'Color scheme'] })
  const plan = usSpellingTurn({
    kind: 'plan', summary: 'They want to organise an offsite.',
    plan: { title: 'Offsite favourites', blurb: 'Pick favourites together.', icon: 'plan', read: 'The centre is open.', next: 'Which colour?',
      boards: [{ kind: 'slate', name: 'Idea centre', brief: 'Draw the ideas around a centre note, one colour per theme.', why: 'You want to prioritise.' }] },
  })
  assert.equal(plan.summary, 'They want to organize an offsite.')
  assert.deepEqual(plan.plan, { title: 'Offsite favorites', blurb: 'Pick favorites together.', icon: 'plan', read: 'The center is open.', next: 'Which color?',
    boards: [{ kind: 'slate', name: 'Idea center', brief: 'Draw the ideas around a center note, one color per theme.', why: 'You want to prioritize.' }] })
  // no read or next: none added
  const bare = usSpellingTurn({ kind: 'plan', summary: 's', plan: { title: 't', blurb: 'b', icon: 'plan', boards: [] } })
  assert.deepEqual(bare.plan, { title: 't', blurb: 'b', icon: 'plan', boards: [] })
})

// (2026-12-29: it asked for American English whatever the person wrote, and "Unser Umzug ins neue Büro" got an English board)
test('the start talk answers in the person\'s language, and in English with US spelling and agent, not AI', () => {
  const { body } = CODE_PROMPTS['start.talk.system']
  assert.match(body, /Write in the language the person writes in, or the one they ask for \("in English please"\): what you ask, the choices, the plan and every title in it\. A name or a word from another language in their sentence changes nothing\. Each brief says which language it is/)
  assert.match(body, /In English, use US spelling \(color, center, favorite, organize\) and say 'agent', not 'AI', for Slatebox's assistant\./)
  assert.doesNotMatch(body, /Write in American English/)
})

test('an answer in another language keeps its own spelling', () => {
  const french = { kind: 'ask', question: 'Quel est le centre de votre projet ?', suggestions: ['Le centre', 'Le programme'] }
  assert.deepEqual(usSpellingTurn(french), french)
  const german = { kind: 'plan', summary: 'Der Umzug ins neue Büro.', plan: { title: 'Umzug', blurb: 'Aufgaben und Termine', icon: 'plan', boards: [{ kind: 'lanes', name: 'Programme', brief: 'Auf Deutsch: die Aufgaben für den Umzug, mit Programme und Terminen.', why: 'Wer macht was' }] } }
  assert.deepEqual(usSpellingTurn(german), german)
  for (const [question, chip, said] of [['Quel centre choisir ?', 'Centre commercial', 'Un plan pour notre centre'], ['Quel programme ?', 'Centre commercial', ''], ['Welches Programme?', 'Centre Berlin', 'Plane den Umzug'],
    ['Welk centre is het?', 'Centre', 'Maak een plan voor de verhuizing'], ['Jaki programme?', 'Centre', ''], ['どの centre ですか', 'Centre', '']]) {
    assert.deepEqual(usSpellingTurn({ kind: 'ask', question, suggestions: [chip] }, { keep: said }), { kind: 'ask', question, suggestions: [chip] })
  }
  // (too short to tell by itself: as the person wrote)
  assert.equal(usSpellingTurn({ kind: 'ask', question: 'Favourite colour?' }, { keep: 'Make a poster for the school fair' }).question, 'Favorite color?')
  assert.equal(usSpellingTurn({ kind: 'ask', question: 'Which centre for São Paulo?' }, { keep: 'Plan our move to the new office in São Paulo' }).question, 'Which center for São Paulo?')
  assert.equal(usSpellingTurn({ kind: 'ask', question: 'Van colour per driver?' }, { keep: 'Plan the routes for our vans' }).question, 'Van color per driver?')
  assert.equal(usSpellingTurn({ kind: 'ask', question: 'Los Angeles and Las Vegas: one color per centre?' }).question, 'Los Angeles and Las Vegas: one color per center?')
  assert.equal(usSpellingTurn({ kind: 'ask', question: 'Should the café be the centre of it?' }).question, 'Should the café be the center of it?')
})

test('the start conversation on a new slate: the visitor sees US spelling, and the slate keeps it; their own words stay', async () => {
  const sent = []
  const answers = []
  const saved = []
  const interview = createStartInterview({
    loadUser: async (userId) => (userId ? { _id: userId, isAnonymous: true } : null),
    profile: { getSettings: async () => ({}), forPrompt: async () => '' },
    connectedTools: async () => [],
    surfaceOff: async () => null,
    modelMissing: async () => false,
    allowed: async () => {},
    lock: async () => async () => {},
    run: (userId, fn) => fn(),
    request: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true } },
    siteReader: { read: async (host) => ({ ok: false, host, pages: [], text: '', reason: 'timeout' }) },
    talk: { canWrite: async () => true, savePlan: async (user, shareId, kept) => { saved.push({ shareId, ...kept }) }, event: () => {} },
    tiles: { full: async () => false, revisable: async () => {}, saveFromTalk: async () => { throw new Error('never a tile') } },
    text: promptText,
  })
  const turn = (input) => interview.turn({ userId: 'gus', address: '203.0.113.9' }, input)
  answers.push({ toolCall: { name: 'ask', arguments: { question: 'Should the map centre on your favourite ideas?', suggestions: ['Favourites first', 'Organise by theme'] } } })
  const first = await turn({ shareId: 'talk1', message: 'Mind map for our Garden Centre offsite', history: [] })
  assert.equal(first.reply, 'Should the map center on your favorite ideas?')
  assert.deepEqual(first.suggestions, ['Favorites first', 'Organize by theme'])
  answers.push({ toolCall: { name: 'propose_plan', arguments: {
    title: 'Garden Centre offsite', blurb: 'Your favourite ideas, organised.', icon: 'plan', summary: 'An offsite for the Garden Centre team.',
    boards: [{ kind: 'slate', name: 'Offsite idea map', brief: 'Draw a mind map with the offsite at the centre and one colour per theme of ideas.', why: 'You want a map of favourites.' }],
  } } })
  const history = [{ role: 'user', content: 'Mind map for our Garden Centre offsite' }, { role: 'assistant', content: first.reply }]
  const second = await turn({ shareId: 'talk1', message: 'Favourites first', history })
  // their own words as they typed them (Garden Centre) are kept; the agent's own words are respelled
  assert.equal(second.plan.title, 'Garden Centre offsite')
  assert.equal(second.plan.blurb, 'Your favorite ideas, organized.')
  assert.equal(second.plan.boards[0].brief, 'Draw a mind map with the offsite at the center and one color per theme of ideas.')
  assert.equal(saved[0].plan.boards[0].brief, second.plan.boards[0].brief)
  assert.equal(saved[0].plan.boards[0].why, 'You want a map of favorites.')
  assert.equal(saved[0].summary, 'An offsite for the Garden Centre team.')
  assert.match(sent[0].system, /In English, use US spelling/)
})
