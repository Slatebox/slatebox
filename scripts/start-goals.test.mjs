// What you can make, in the same conversation pane (owner 2026-12-06: "i have no notion of an infographic here? if i
// wanted to build an infographic...? seems it should be in the same conversation pane?"). The empty slate's first turn
// offers Make an infographic (only where infographics are on), Make a presentation and Build a course beside its board
// goals, six shown and the rest behind More…; each ask goal opens the conversation with its question, and the answer is
// sent as words Ask Slatebox routes to the right flow. Free text names the same kinds ("a one-pager", "a poster",
// "a fact sheet", "slides", "a deck", "a course"), and describe lists them for agents (makes).
// Run: node --test scripts/start-goals.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { readMake } from '../web/app/imports/api/common/make/read.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

// The app's root paths ('/imports/...') as Meteor resolves them, and meteor/tracker (the library's guest sign-in reads
// it; nothing here runs it).
const appDir = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/tracker') return { url: 'data:text/javascript,' + encodeURIComponent('export const Tracker = { autorun() { return { stop() {} } }, nonreactive: (f) => f() }'), shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) {
        const file = appDir + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})

const goals = await import('../web/app/imports/api/common/start-goals.mjs')
const { SOLID_MAKE } = goals
const { START_GOALS, SHOWN_GOALS, startGoals, startGoal, goalMessage, infographicAsk, makeRequest, MAKES, listedMakes, DOC_QUESTIONS } = goals
const { MESSAGE_MAX, WORDS_MAX } = await import('../web/app/imports/api/common/words-limit.mjs')
const { matchChatIntent, intentReply } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
const { courseBuilderLink } = await import('../web/app/imports/api/common/chat-intents/course.mjs')
const { matchSharePresent } = await import('../web/app/imports/api/common/chat-intents/share-present.mjs')
const { nativeRequestKind } = await import('../web/app/imports/api/common/native-canvas-conversation.mjs')
const execChat = await import('../web/app/server/methods/ai/exec-chat.mjs')
const { routeImport } = await import('../web/app/imports/api/common/chat-intents/route.mjs')
const { matchFacilitationIntent } = await import('../web/app/imports/api/common/chat-intents/facilitation-match.mjs')
// the routes Ask Slatebox tries before the drawing (NativeCanvasConversation ask()): none takes a goal's words
const earlierRoute = (said) => Boolean(routeImport(said, { importSources: [], importUnavailable: [], acceptImportCard: () => true })?.match) || Boolean(matchFacilitationIntent(said))

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ids = (list) => list.map((goal) => goal.id)

test('the first turn: six goals, the rest behind More…; Make an infographic only where infographics are on', () => {
  const on = startGoals({ infographics: true })
  assert.equal(on.shown.length, SHOWN_GOALS)
  assert.deepEqual(ids(on.shown), ['plan', 'retro', 'infographic', 'presentation', 'flow', 'course'])
  assert.deepEqual(ids(on.more), ['decide', 'own'])
  assert.deepEqual(on.shown.map((goal) => goal.label).slice(2, 4), ['Make an infographic', 'Make a presentation'])
  const off = startGoals({ infographics: false })
  assert.ok(!ids([...off.shown, ...off.more]).includes('infographic'), 'no infographic chip where infographics are off')
  // a lone extra shows: More… never hides one chip
  assert.deepEqual(ids(off.shown), ['plan', 'retro', 'presentation', 'flow', 'course', 'decide', 'own'])
  assert.deepEqual(ids(off.more), [], 'seven goals all show')
  assert.ok(!ids(startGoals().shown).includes('infographic'), 'off unless told it is on')
  // nothing is lost: every old goal is still offered
  for (const label of ['Plan work', 'Run a retro', 'Weigh a decision', 'Draw a flow', 'Build a board of my own']) assert.ok(START_GOALS.some((goal) => goal.label === label), label)
})

test('each ask goal asks a short, specific question; nothing is made before the answer', () => {
  for (const id of ['infographic', 'presentation', 'course']) {
    const goal = startGoal(id)
    assert.equal(goal.kind, 'ask', id)
    assert.ok(goal.question.length > 20 && goal.question.length < 140, id)
    assert.match(goal.question, /\?/, id)
    assert.ok(goal.placeholder, id)
  }
  assert.equal(startGoal('infographic').question, 'What\'s it about? Paste facts, a link or a doc, or just name the topic.')
  assert.match(DOC_QUESTIONS.infographic, /document/)
  assert.match(DOC_QUESTIONS.presentation, /document/)
  assert.equal(goalMessage('infographic', '   '), '')
})

test('an infographic answer is an infographic ask: the server makes it with infographics.create', () => {
  for (const answer of ['remote work in 2026', 'Miro vs Slatebox for teams', 'https://blog.slatebox.com/a-post/', 'Coffee facts:\n\n- 2 billion cups a day\n- grown in 70 countries']) {
    const said = goalMessage('infographic', answer)
    assert.ok(infographicAsk(said), said)
    assert.equal(execChat.infographicAsk(said), true, 'the server reads the same words')
    assert.equal(nativeRequestKind(said), 'draw', 'it goes to the canvas conversation, where exec-chat makes it')
    assert.equal(matchChatIntent(said), null, said)
    assert.equal(matchSharePresent(said), null, said)
    assert.equal(earlierRoute(said), false, said)
  }
  assert.equal(goalMessage('infographic', 'https://example.com/report'), 'Make an infographic from https://example.com/report')
  assert.equal(goalMessage('infographic', 'an infographic comparing tea and coffee'), 'an infographic comparing tea and coffee', 'said whole, it goes as typed')
  const call = execChat.infographicCall({ shareId: 's1', message: goalMessage('infographic', 'Coffee facts\n\n2 billion cups a day') })
  assert.match(call.brief, /^Make an infographic about Coffee facts$/)
  assert.match(call.text, /2 billion cups/)
})

test('free text: infographic, one-pager, poster and fact sheet reach the infographic; changing one does not', () => {
  for (const yes of ['make an infographic about sleep', 'Make a one-pager about our onboarding', 'create a one pager on the Q3 results', 'design a poster for the science fair',
    'make me a fact sheet on solar panels', 'turn this into a one-pager', 'Draft a factsheet about vaccines', 'a comparison infographic of Miro and Slatebox']) {
    assert.equal(infographicAsk(yes), true, yes)
    assert.equal(execChat.infographicAsk(yes), true, yes)
  }
  for (const no of ['show the fact sheet', 'update the poster title', 'change the infographic colors', 'shorten the one-pager heading', 'draw our onboarding flow', 'put the poster on the wall']) {
    assert.equal(infographicAsk(no), false, no)
  }
})

test('a presentation of a topic on an empty slate is drawn first, then presented; on a slate with notes the present card answers', () => {
  const said = goalMessage('presentation', 'our Q3 plan')
  assert.equal(said, 'Make a presentation about our Q3 plan')
  const made = makeRequest(said, { empty: true })
  assert.equal(made.kind, 'presentation')
  assert.equal(made.brief, 'our Q3 plan')
  assert.match(made.draw, /^Draw a slate to present about our Q3 plan:/)
  assert.equal(nativeRequestKind(made.draw), 'draw')
  assert.equal(earlierRoute(said), false)
  for (const words of ['make slides about photosynthesis', 'Create a deck on our hiring plan', 'build a slide deck about the launch', 'make a pitch deck for Slatebox'])
    assert.equal(makeRequest(words, { empty: true })?.kind, 'presentation', words)
  // with notes to present, the present card makes it (presentations.create), as before
  assert.equal(makeRequest(said, { empty: false }), null)
  assert.equal(matchSharePresent(said)?.intent, 'present.create')
  assert.equal(matchSharePresent('make slides about photosynthesis')?.intent, 'present.create')
  // "present this slate", Google Slides and Gamma keep their own routes
  for (const no of ['make a presentation of this slate', 'make a presentation', 'make Google Slides about cats', 'make a Gamma deck about cats', 'present to everyone'])
    assert.equal(makeRequest(no, { empty: true }), null, no)
})

test('on an empty slate a presentation named by itself is one too, in the language it is asked in', () => {
  const asks = {
    'pitch deck for my bakery': 'my bakery', 'presentation about climate change': 'climate change', 'slides about bees': 'bees', 'deck on remote work': 'remote work',
    'a presentation about bees': 'bees', 'presentation for the board on our results': 'our results, for the board', 'I need a presentation for my class about volcanoes': 'volcanoes, for my class',
    'pitch deck for my bakery on Main Street': 'my bakery on Main Street', 'We\u2019d like a short pitch deck for investors about our bakery.': 'our bakery, for investors',
  }
  for (const [words, brief] of Object.entries(asks)) {
    const made = makeRequest(words, { empty: true })
    assert.deepEqual([made?.kind, made?.brief], ['presentation', brief], words)
    assert.ok(made.draw.startsWith(`Draw a slate to present about ${brief}:`) && !made.draw.includes('Write every note in'), made.draw)
    assert.equal(nativeRequestKind(made.draw), 'draw')
    assert.equal(makeRequest(words, { empty: false }), null, `${words}, with notes there`)
  }
  for (const [words, brief, tongue] of [['Präsentation über Vulkane', 'Vulkane', 'German'], ['Ich brauche eine kurze Präsentation für meine Klasse über Vulkane', 'Vulkane, für meine Klasse', 'German'], ['Erstelle mir bitte einen Vortrag über Bienen', 'Bienen', 'German'],
    ['presentación sobre el agua', 'el agua', 'Spanish'], ['Hazme una presentación para mi clase sobre el agua', 'el agua, para mi clase', 'Spanish'], ['apresentação sobre o café', 'o café', 'Portuguese'], ['Preciso de uma apresentação sobre o café', 'o café', 'Portuguese'],
    ['présentation sur les abeilles', 'les abeilles', 'French'], ['Fais-moi une présentation sur les abeilles', 'les abeilles', 'French'], ['presentazione sui vulcani', 'vulcani', 'Italian']]) {
    const made = makeRequest(words, { empty: true })
    assert.deepEqual([made?.brief, made?.draw.endsWith(` Write every note in ${tongue}.`)], [brief, true], words)
    assert.equal(makeRequest(words, { empty: false }), null, words)
    assert.equal(nativeRequestKind(made.draw), 'draw')
    assert.deepEqual([readMake(words).kinds, makeMessage(makeOf('presentation'), words)], [['presentation'], words], 'the page reads it too, and sends it as typed')
  }
  assert.deepEqual([makeRequest('neon presentation about tides', { empty: true })?.brief, makeRequest('neon presentation about tides', { empty: true })?.style], ['tides', 'neon'])
  for (const no of ['slides out of the frame', 'talk about pricing with the team', 'presentation skills checklist', 'presentation of this slate', 'Präsentation von diesem Board', 'slides for Monday', 'deck for the board is due Friday', 'slides about cats in Google Slides', 'pitch deck', 'the presentation'])
    assert.equal(makeRequest(no, { empty: true }), null, no)
})

test('slides that say what each one holds keep all of it, and as many as they asked for', () => {
  const made = makeRequest('make three slides. One: the elevator costs 38,400 dollars. Two: the garden party on Friday. Three: we vote on Sunday', { empty: true })
  for (const said of ['the elevator costs 38,400 dollars', 'the garden party on Friday', 'we vote on Sunday']) assert.ok(made.brief.includes(said) && made.draw.includes(said), said)
  assert.match(made.draw, /then one section for each part named there, in that order/)
  assert.match(makeRequest('make 5 slides about bees', { empty: true }).draw, /^Draw a slate to present about bees: a title note, then 5 sections,/)
  assert.match(makeRequest('make a presentation about bees', { empty: true }).draw, /then four to six sections,/)
  for (const [words, brief] of [['create a presentation. It should be about bees', 'bees'], ['make a presentation: about bees', 'bees'], ['make a presentation: climate change', 'climate change']]) assert.equal(makeRequest(words, { empty: true })?.brief, brief, words)
})

test('what the page shows as a presentation is sent as one: a talk about a thing is about the thing', () => {
  const row = makeOf('presentation')
  for (const [words, sent] of [['a talk about our retro', 'Make a presentation about our retro'], ['keynote on trust', 'Make a presentation about trust'], ['Presentation: climate change', 'Make a presentation about climate change'], ['pitch deck for my bakery', 'pitch deck for my bakery']]) {
    assert.equal(makeMessage(row, words), sent)
    assert.ok(makeRequest(sent, { empty: true }), sent)
  }
})

test('a course: a topic opens the course builder at it; a link is a resource, as before', () => {
  const topic = matchChatIntent(goalMessage('course', 'photosynthesis for 7th graders'))
  assert.deepEqual([topic.intent, topic.card, topic.actionId, topic.mcpTool], ['courses.fromTopic', 'course', 'courses.build.start', 'start_course_build'])
  assert.equal(topic.args.topic, 'photosynthesis for 7th graders')
  assert.match(intentReply(topic), /course builder/)
  assert.equal(courseBuilderLink({ topic: topic.args.topic }), '/courses/new?topic=photosynthesis+for+7th+graders')
  for (const words of ['make a course about photosynthesis', 'Build a course on onboarding for new hires', 'create a short course about knife skills', 'a course on budgeting'])
    assert.equal(matchChatIntent(words)?.intent, 'courses.fromTopic', words)
  const link = matchChatIntent(goalMessage('course', 'https://blog.slatebox.com/a-post/'))
  assert.equal(link.intent, 'courses.fromResources')
  assert.equal(link.args.urls, 'https://blog.slatebox.com/a-post/')
  for (const no of ['add a course card to the board', 'turn this into a mind map', 'draw the course of the river']) assert.notEqual(matchChatIntent(no)?.intent, 'courses.fromTopic', no)
  // a topic never rides along with resources
  assert.equal(courseBuilderLink({ urls: ['https://a.example/'], topic: 'x' }), '/courses/new?from=https%3A%2F%2Fa.example%2F')
})

test('agents: describe lists what Slatebox makes, infographics only where they are listed', async () => {
  const { describeClient, buildClientManifest, listedManifest } = await import('../web/app/server/actions/client-render.mjs')
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const manifest = buildClientManifest(createAppRegistry())
  const index = describeClient(manifest)
  assert.deepEqual(index.makes.map((make) => make.id), ['diagram', 'board', 'infographic', 'design', 'presentation', 'course', 'solid'])
  const names = new Set(manifest.methods.map((method) => method.name))
  for (const make of index.makes) for (const method of make.methods) assert.ok(names.has(method), method)
  assert.ok(index.makes.find((make) => make.id === 'infographic').label.includes('one-pager'))
  const off = describeClient(listedManifest(manifest, (id) => !id.startsWith('infographics.')))
  assert.deepEqual(off.makes.map((make) => make.id), ['diagram', 'board', 'design', 'presentation', 'course', 'solid'])
  // Restated (3D on by default, 2026-12-25): a part or a model in 3D is one of them, and is not where 3D is turned off
  assert.deepEqual(describeClient(buildClientManifest(createAppRegistry({ solids: false }))).makes.map((make) => make.id), ['diagram', 'board', 'infographic', 'design', 'presentation', 'course'])
  // designs (on the list since 2027-01-01): flyers to resumes, and not where the studio is off
  assert.match(index.makes.find((make) => make.id === 'design').label, /newsletter, resume, menu, certificate/)
  assert.deepEqual(describeClient(listedManifest(manifest, (id) => !id.startsWith('designs.'))).makes.map((make) => make.id), ['diagram', 'board', 'infographic', 'presentation', 'course', 'solid'])
  assert.equal(describeClient(manifest, { area: 'slates' }).makes, undefined, 'the index only')
  assert.deepEqual(listedMakes(MAKES, []), [])
  // the generated client carries them, so the published package answers the same (packages/slatebox-mcp describe)
  const generated = JSON.parse(read('packages/slatebox-mcp/generated/client.json'))
  assert.deepEqual(generated.makes.map((make) => make.id), [...MAKES, SOLID_MAKE].map((make) => make.id))
  const pkg = await import('../packages/slatebox-mcp/src/describe.js')
  assert.deepEqual(pkg.describeClient(generated, {}).makes, describeClient(generated, {}).makes)
})

// ---- rendered: the first turn's chips (the app's own JSX, React and MUI, under jsdom) ------------------------------
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.fetch = async () => ({ ok: false, text: async () => '' })
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => ({}) }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function renderFirstTurn(props) {
  const React = (await import('app:react')).default
  const { act } = await import('app:react')
  const { createRoot } = await import('app:react-dom/client')
  const { MemoryRouter } = await import('app:react-router')
  const { FirstTurn } = await import('../web/app/imports/ui/components/library/LibraryView.jsx')
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(FirstTurn, props))))
  const click = async (el) => act(async () => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })))
  return { host, click, done: () => act(async () => root.unmount()) }
}
const chips = (host) => [...host.querySelectorAll('[data-goal]')].map((el) => el.getAttribute('data-goal'))

test('rendered: the chips show with infographics on, hide it with them off, and each ask chip opens its question', async () => {
  const asked = []
  const browsed = []
  const said = []
  const base = { onAdd() {}, onOpen() {}, onBrowse: (start) => browsed.push(start), onGoal: (text) => said.push(text), onAsk: (goal) => asked.push(goal.id) }
  const on = await renderFirstTurn({ ...base, infographics: true })
  assert.deepEqual(chips(on.host), ['plan', 'retro', 'infographic', 'presentation', 'flow', 'course'])
  assert.match(on.host.textContent, /Make an infographic.*Make a presentation.*Build a course/)
  const more = on.host.querySelector('[data-goal-more]')
  assert.ok(more, 'More… holds the rest')
  await on.click(more)
  assert.deepEqual(chips(on.host), ['plan', 'retro', 'infographic', 'presentation', 'flow', 'course', 'decide', 'own'])
  none(on.host.querySelector('[data-goal-more]'))
  for (const id of ['infographic', 'presentation', 'course']) await on.click(on.host.querySelector(`[data-goal="${id}"]`))
  assert.deepEqual(asked, ['infographic', 'presentation', 'course'], 'each ask chip opens the conversation with its question, nothing else')
  assert.deepEqual(said, [])
  await on.click(on.host.querySelector('[data-goal="decide"]'))
  assert.deepEqual(browsed, [{ group: 'decide' }])
  await on.click(on.host.querySelector('[data-goal="flow"]'))
  assert.deepEqual(said, ['Intake → Review → Send a reply'])
  await on.done()
  const off = await renderFirstTurn({ ...base, infographics: false })
  assert.deepEqual(chips(off.host), ['plan', 'retro', 'presentation', 'flow', 'course', 'decide', 'own'])
  assert.doesNotMatch(off.host.textContent, /infographic/i)
  none(off.host.querySelector('[data-goal-more]'))
  await off.done()
})

test('the conversation wires it: the question is Slatebox\'s turn, the answer goes as the goal\'s words, a kept presentation drawing is presented', () => {
  const view = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(view, /onAsk=\{askGoal\}/)
  // Restated (train c11 next 2 gate, 2026-12-06): the first turn's infographic goal also needs the start chip gate
  // (start-goals.mjs infographicStartChipOn; scripts/start-goals-infographic-gate.test.mjs).
  assert.match(view, /infographics=\{infographicsHere\(\) && infographicStartChipHere\(\)\}/)
  assert.match(view, /data-goal-asked=\{goal\.id\}/)
  // Restated (chat that flows, 2026-12-26): the goal's words are sent, the person's own are shown.
  assert.match(view, /const goes=goalMessage\(goal\.id,words\)\n\s*setGoal\(null\)\n\s*return ask\(goes,\{shown:words\}\)/)
  // Restated (designs by talking, 2026-12-22): a change to a page of a design is the design's own words first, so nothing else is made of it.
  assert.match(view, /changed \? \{draw:changed\.send \|\| message\} : board\.library\?\.mode==='build' \? null : makeRequest\(message,\{empty\}\)/, 'never on a board builder slate')
  assert.match(view, /const via=under \? under\.via : revising \? revising\.via : files\?\.length \? methodsFor\(message,board,isOwner\) : made \|\| quiet \|\| answersIt\(openIn\(aiHistory\(\)\),message\) \? 'canvasConversation' : methodsFor\(message,board,isOwner\)/, 'the words a person typed choose the path, but an answer to a question left open goes to who asked it')
  assert.match(view, /if\(d\.present\) remember\(\{id:'present-'\+d\.id[^\n]*intent:'present\.create',params:d\.present,typed:true/)
  assert.match(view, /present:\{brief:made\.brief,\.\.\.\(made\.style && \{style:made\.style\}\)/, 'its topic, and the style its words name')
  // Restated (chat that flows, 2026-12-26): a picture or a document comes by the paperclip, and what to make of it is asked in the talk
  // (chat-flow.test.mjs has the answers); an infographic only where on.
  assert.match(view, /fileQuestion\(batch\.files,\{charts:infographicsHere\(\) && infographicStartChipHere\(\)\}\)/)
  assert.match(view, /<ConversationComposer [\s\S]{0,400}?files=\{files\}/)
})

test('answers the goals invite stay whole: a topic that says "course", a pasted document, the longest one', () => {
  // a topic that only says the word is still a topic: it reaches the course builder, never a drawing
  for (const answer of ['Golf courses for beginners', 'how university courses are accredited'])
    assert.equal(matchChatIntent(goalMessage('course', answer))?.intent, 'courses.fromTopic', answer)
  assert.equal(goalMessage('course', 'build a course on onboarding'), 'build a course on onboarding', 'an ask said whole goes as typed')
  // a message holds the words Slatebox adds beside the longest answer: none the box accepts makes a turn the server refuses
  const doc = ('Our plan covers hiring on time, budget for the team, and the roadmap of the product. ').repeat(80).slice(0, WORDS_MAX)
  for (const id of ['infographic', 'presentation', 'course']) {
    assert.ok(goalMessage(id, doc).endsWith(doc.trim()), id)
    assert.ok(goalMessage(id, doc).length <= MESSAGE_MAX, id)
  }
  // a pasted document is presented from its start, not from whatever followed its last "on" or "of"
  const made = makeRequest(goalMessage('presentation', doc), { empty: true })
  assert.equal(made?.kind, 'presentation')
  assert.ok(made.brief.startsWith('Our plan covers hiring'), made.brief.slice(0, 60))
  assert.ok(made.draw.includes('Our plan covers hiring'))
  assert.ok(made.draw.includes(doc.trim().slice(-200).replace(/[.\s]+$/, '')), 'to its last words')
  assert.ok(made.draw.length <= MESSAGE_MAX, 'the drawing request is one turn')
})
