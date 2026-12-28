// Ask Slatebox as one conversation: what opens the Tools tray, what a typed yes or no presses, how long a talk is kept, and what a
// message is taken for while a preview waits. Run: node --test scripts/chat-flow.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PANE_WORDS, TRAY_KEY, askedWhatYouDo, eitherAnswer, filesAlong, filesSent, fitWhole, keepRows, otherThing, ownTray, rememberTray, saidLeft, trayOpen, typedAnswer, wholeOf, withLeftOut } from '../web/app/imports/api/common/ask-pane.mjs'
import { TALK_KEPT, TALK_SENT } from '../web/app/imports/api/common/talk-sent.mjs'
import { PLACE_WORDS, fileQuestion, placesApart } from '../web/app/imports/api/common/chat-files.mjs'
import { BROWSER_STORAGE } from '../web/app/imports/api/common/browser-storage.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const memory = (start = {}) => { const map = new Map(Object.entries(start)); return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)) } } }

test('the tray opens by itself only on an empty slate with no talk, or when the person asks what they can do', () => {
  assert.equal(trayOpen({ empty: true, talk: false }), true)
  assert.equal(trayOpen({ empty: false, talk: true, last: 'What can you do?' }), true)
  for (const [name, state] of Object.entries({
    'a talk is going on an empty slate': { empty: true, talk: true, last: 'a newsletter for my church' },
    'a slate with something on it': { empty: false, talk: false },
    'the next message after asking': { empty: false, talk: true, last: 'draw a flow' },
    'something is made': { empty: false, talk: true, last: 'help', busy: true },
    'a preview waits': { empty: true, talk: true, last: 'help', waits: true },
  })) assert.equal(trayOpen(state), false, name)
})

test('the person\'s own open or close wins over every state, on this device', () => {
  for (const state of [{ empty: true, talk: false }, { empty: false, talk: true, busy: true }, { waits: true, talk: true }]) {
    assert.equal(trayOpen({ ...state, own: 'open' }), true)
    assert.equal(trayOpen({ ...state, own: 'closed' }), false)
  }
  const kept = memory()
  assert.equal(ownTray(kept), null)
  rememberTray(true, kept)
  assert.equal(ownTray(kept), 'open')
  rememberTray(false, kept)
  assert.equal(ownTray(kept), 'closed')
  assert.equal(ownTray(memory({ [TRAY_KEY]: '<b>' })), null, 'anything else is no choice')
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(ownTray(blocked), null)
  assert.doesNotThrow(() => rememberTray(true, blocked))
  const listed = BROWSER_STORAGE.find(({ key }) => key === TRAY_KEY)
  assert.deepEqual([listed?.store, listed?.whose, listed?.words, listed?.cleared], ['local', 'device', false, ['never']])
})

test('asking what can be done here is the whole message, never a part of a request', () => {
  for (const said of ['help', 'Help!', 'what can you do', 'What can you do here?', 'what can I do here?', 'show me what you can do']) assert.equal(askedWhatYouDo(said), true, said)
  for (const said of ['help me plan a launch', 'what can you do about the title', 'what can I add?', '', null, 'draw what you can do for customers']) assert.equal(askedWhatYouDo(said), false, String(said))
})

test('a typed yes or no presses the button only when it is the whole message', () => {
  const waits = { waits: true, changed: true }
  for (const said of ['keep it', 'Keep', 'yes', 'Yes!', 'looks good', 'keep changes', 'ok, keep it']) assert.equal(typedAnswer(said, waits), 'keep', said)
  for (const said of ['discard', 'no thanks', 'drop it', 'Discard preview', 'discard it.']) assert.equal(typedAnswer(said, waits), 'discard', said)
  for (const said of ['undo that', 'undo', 'Undo this change']) assert.equal(typedAnswer(said, waits), 'undo', said)
  for (const said of ['yes but make it blue', 'keep the title and drop the photo', 'no, warmer', 'make it warmer', '']) assert.equal(typedAnswer(said, waits), null, said)
  assert.equal(typedAnswer('undo that', { waits: true, changed: false }), 'first', 'nothing to undo: it is said, and no agent is asked')
  assert.equal(typedAnswer('yes', { waits: false }), null, 'no preview, no button')
  // a question about removing: a bare no keeps the notes
  assert.equal(typedAnswer('no', { waits: true, removes: true }), 'discard')
  // (Restated 2026-12-27: a bare no to anything else is asked about, and nothing is thrown away for it)
  assert.equal(typedAnswer('no', { waits: true }), 'no')
})

test('"Keep the newsletter first?" is answered by a plain yes or no; anything more is no answer', () => {
  for (const said of ['yes', 'Keep it', 'ok, keep it']) assert.equal(eitherAnswer(said), 'keep', said)
  for (const said of ['no', 'No.', 'nope', 'drop it', 'discard it', 'no thanks']) assert.equal(eitherAnswer(said), 'discard', said)
  for (const said of ['never mind', 'Nevermind', 'neither', 'stay with this one', 'forget it']) assert.equal(eitherAnswer(said), 'stay', said)
  for (const said of ['no, make it blue', 'yes but warmer', 'make it round', '']) assert.equal(eitherAnswer(said), null, said)
})

test('while a preview waits, words change it, unless they plainly ask for another thing', () => {
  for (const said of ['make it warmer', 'make the title bigger', 'add a photo of the hill', 'a bit more blue', 'draw the arrows thicker', 'create more space around the date', 'make a version in green']) assert.equal(otherThing(said, 'newsletter'), null, said)
  assert.equal(otherThing('make a flyer for the bake sale', 'newsletter'), 'flyer')
  assert.equal(otherThing('now design me an invitation for the party', 'newsletter'), 'invitation')
  for (const said of ['actually make a flyer for the bake sale', 'Actually, make a flyer instead', 'no, wait, can we do a flyer', "I'd like a flyer for the bake sale", 'i want a flyer', 'I need you to make a flyer', 'Thanks! Now make me a flyer.', 'give me a flyer for Sunday']) assert.equal(otherThing(said, 'three notes'), 'flyer', said)
  for (const said of ['no, make it blue', 'i want a warmer color', 'give me a bit more room', 'actually keep the first one', 'i want the title on the menu bigger', 'do it again']) assert.equal(otherThing(said, 'newsletter'), null, said)
  assert.equal(otherThing('make a shorter newsletter', 'newsletter'), null, 'the same kind is the same thing, said again')
})

test('the last forty turns are kept, the last six are always sent (talk-sent.test.mjs), and a full browser drops the oldest half', () => {
  assert.deepEqual([TALK_KEPT, TALK_SENT], [40, 6])
  const rows = Array.from({ length: 55 }, (_, i) => ({ id: i }))
  const kept = memory()
  keepRows(kept, 'k', rows)
  assert.deepEqual([JSON.parse(kept.map.get('k')).length, JSON.parse(kept.map.get('k'))[0].id], [40, 15])
  let refused = 0
  const small = { map: new Map(), setItem(k, v) { if (JSON.parse(v).length > 12) { refused += 1; throw new Error('QuotaExceededError') } this.map.set(k, v) } }
  keepRows(small, 'k', rows)
  assert.equal(JSON.parse(small.map.get('k')).at(-1).id, 54, 'the newest stays')
  assert.ok(refused > 0)
  assert.doesNotThrow(() => keepRows({ setItem() { throw new Error('blocked') } }, 'k', rows))
})

test('the preview is named in the person\'s kind of words: no maker, no count of nothing, no list of the words', async () => {
  const { previewHeading, previewShownLine, drawingHeading } = await import('../web/app/imports/api/common/conversation-preview.mjs')
  const words = (text, fontSize) => ({ options: { text, fontSize } })
  const newsletter = { run: true, provider: 'ai', format: 'design', title: 'newsletter', links: 0, labels: ['Grace Church News', 'January Sledding Tournament'], canvas: { nodes: [words('', 14), words('Grace Church News', 22), words('January Sledding Tournament', 60)] } }
  assert.equal(previewHeading(newsletter), 'A newsletter: January Sledding Tournament')
  assert.equal(previewShownLine(newsletter), 'It is on the slate to look at. Keep it, or tell me what to change.')
  assert.equal(previewHeading({ format: 'design', title: 'Announcement', canvas: { nodes: [] } }), 'An announcement')
  const nodes = (n) => ({ nodes: Array.from({ length: n }, () => words('x', 14)) })
  assert.equal(previewHeading({ provider: 'ai', format: 'drawing', links: 9, labels: [], canvas: nodes(12) }), 'A drawing with 12 notes and 9 lines')
  const seven = { provider: 'ai', format: 'drawing', links: 0, labels: [], canvas: nodes(7) }
  assert.deepEqual([previewHeading(seven), previewShownLine(seven)], ['7 notes', 'They are on the slate to look at. Keep them, or tell me what to change.'])
  assert.equal(previewHeading({ format: 'drawing', links: 0, changes: [{}, {}, {}], canvas: { nodes: [], changed: [{}, {}, {}] } }), 'Changes to 3 notes')
  assert.equal(previewHeading({ drawing: {}, labels: ['A quokka'], canvas: nodes(1) }), 'A drawing: A quokka')
  assert.equal(previewHeading({ drawing: { change: true }, labels: ['The quokka'], canvas: nodes(1) }), 'The quokka, changed')
  assert.equal(previewHeading({ smart: true, component: 'x', title: 'Volunteers', format: 'lanes', labels: ['A'] }), 'A board: Volunteers')
  const route = { mode: 'play', format: 'map', labels: ['Intake', 'Review', 'Send'], links: 2 }
  assert.deepEqual([previewHeading(route), previewShownLine(route)], ['A route you can play: Intake → Review → Send', 'Try it on the slate. Keep it, or tell me what to change.'])
  assert.equal(previewShownLine({ repaints: 4 }), 'They are on the slate in their new colors. Keep them, or tell me what to change.')
  assert.equal(previewShownLine({ ...newsletter, revised: true, change: 'Warmer now: cream paper, brown and orange' }), 'Warmer now: cream paper, brown and orange. Keep it, or tell me what to change.')
  assert.equal(previewShownLine({ ...newsletter, revised: true }), 'Changed. Keep it, or tell me what to change.')
  assert.equal(drawingHeading({ replace: true }), 'This board, rebuilt from your words')
  for (const draft of [newsletter, seven, route]) assert.doesNotMatch(previewHeading(draft), /Agent preview|Preview|connection|\b0\b/)
})

const ui = (path) => read('web/app/imports/ui/' + path)
const PANES = { slate: 'components/NativeCanvasConversation.jsx', board: 'components/workshop/WorkshopConversation.jsx', start: 'components/start/StartTalkPanel.jsx', interview: 'components/start/StartInterview.jsx', scene: 'components/SceneConversation.jsx' }

test('every talk is one list with one box under it: no second copy of what was said, no fold of how it started', () => {
  for (const [name, path] of Object.entries(PANES)) {
    const source = ui(path)
    assert.match(source, /<ConversationComposer\s/, name)
    assert.equal(source.split('data-conversation=""').length - 1, 1, `${name}: one list`)
    assert.doesNotMatch(source, /How this slate started|Kept conversation|StartTalkHistory/, name)
    assert.ok(source.split('HISTORY_KEPT_HERE').length - 1 <= 2, `${name}: where it is kept is said once`)
  }
  assert.doesNotMatch(ui('pages/Canvas.jsx'), /StartTalkHistory/)
  // what was said on the start page opens the slate's own talk, and "Draft from this brief" is only for one nobody took up here
  for (const name of ['slate', 'board']) assert.match(ui(PANES[name]), /<BeganTurns turns=\{began\} \/>/, name)
  assert.match(ui(PANES.slate), /\{!talk && !draft && brief && </)
  assert.match(ui(PANES.slate), /const talk\s*=/)
})

test('what a person typed is shown as they typed it, whatever is sent for it', () => {
  const slate = ui(PANES.slate)
  // a turn holds their words; what is sent in their place is beside them, and is what a second try sends
  assert.match(slate, /message:shown,\.\.\.\(shown!==message && \{sent:message\}\)/)
  assert.match(slate, /const again = \(turn,more=\{\}\) => ask\(turn\.sent \?\? turn\.message,\{shown:turn\.message,/)
  assert.match(slate, /return ask\(going\.send,\{shown:words\}\)/, 'an answer about what to make')
  assert.match(slate, /return ask\(goes,\{shown:words\}\)/, 'an answer to a goal')
  assert.match(slate, /send:\(value,shown,batch=null\)=>\{setView\(null\);ask\(value,\{shown,/, 'the start page and the empty slate')
  // the page's own words are never a turn of theirs
  assert.match(slate, /\(turn\.message && !turn\.quiet\)/)
  assert.match(ui(PANES.board), /\(content && !quiet\)/)
})

test('a paperclip in every box where a file can be read: a slate, a board, the start talk, the start page and the empty slate', () => {
  for (const name of ['slate', 'board', 'start', 'interview']) {
    const source = ui(PANES[name])
    assert.match(source, /useChatFiles\(/, name)
    assert.match(source, /onFiles=\{files(?:\?)?\.add\}/, `${name}: dropped or pasted anywhere on it`)
  }
  for (const path of ['components/make/DoorPage.jsx', 'components/make/DoorCanvas.jsx']) assert.match(ui(path), /files=\{files\}/, path)
  assert.match(ui('components/make/MakeBox.jsx'), /<Paperclip files=\{files\}/)
  // it stands in the box whatever the tray does
  const box = ui('components/ConversationPanel.jsx')
  assert.match(box, /\{files && <Paperclip files=\{files\}/)
})

test('a file goes along again with the words that are about it, or that answer what was asked about it', () => {
  const [events, budget, hill] = [['1', 'January events.docx', 'document'], ['2', 'budget.xlsx', 'table'], ['3', 'hill.png', 'picture']].map(([id, name, kind]) => ({ id, name, kind }))
  const asked = { files: [events], reply: 'Which of the two evenings?' }, drawn = { files: [events], reply: 'A newsletter is on the slate.' }
  assert.deepEqual(filesAlong([asked], 'the first one'), { files: [events], named: false }, 'the answer to its question')
  assert.equal(filesAlong([{ ...asked, failed: true }], 'the first one'), null)
  assert.equal(filesAlong([drawn], 'make it warmer'), null, 'nothing was asked, and the words are about something else')
  assert.equal(filesAlong([asked, { reply: 'Drawn.' }], 'the first one'), null, 'asked and answered')
  for (const words of ['add the second date from the file', 'what else is in that document?', 'use the table again', 'put in the one I attached', 'January events has a third one']) assert.deepEqual(filesAlong([drawn, { reply: 'Warmer now.' }], words), { files: [events], named: true }, words)
  assert.deepEqual(filesAlong([drawn, { files: [budget], reply: 'Done.' }], 'the budget sheet again').files, [budget], 'by its name')
  assert.deepEqual(filesAlong([drawn, { files: [budget, hill], reply: 'Done.' }], 'take the total from the file').files, [budget, hill], 'else the newest')
  for (const words of ['draw a file cabinet', 'make a document outline', 'add a picture of a hill', 'a table for six']) assert.equal(filesAlong([drawn], words), null, words)
  assert.equal(filesAlong([{ files: [{ name: 'a.docx' }], reply: 'Which?' }], 'the first'), null, 'one that never went up has no name on the server')
  assert.equal(filesAlong([], 'the first'), null)
  assert.deepEqual(filesSent([{ files: [events, budget] }, {}, { files: [events] }]), [budget, events], 'each once')
  assert.equal(filesSent([{ files: Array.from({ length: 14 }, (_, i) => ({ id: String(i) })) }]).length, 10)
})

test('what was left out of a file is said, wherever the answer is in words', () => {
  assert.equal(withLeftOut('Drawn.', [{ name: 'a', say: 'I read the first 30 of 61 pages of a.pdf.' }, { name: 'b' }]), 'Drawn.\nI read the first 30 of 61 pages of a.pdf.')
  assert.equal(withLeftOut('Which evening?', [{ say: 'I read the first 30 of 61 pages of a.pdf.' }]), 'I read the first 30 of 61 pages of a.pdf.\nWhich evening?', 'a question stays last')
  assert.equal(withLeftOut('Drawn.', undefined), 'Drawn.')
  assert.equal(withLeftOut('It is empty.', [{ say: 'It is empty.' }]), 'It is empty.')
  for (const name of ['slate', 'board', 'interview']) assert.match(ui(PANES[name]), /withLeftOut\(/, name)
  assert.match(ui('components/start/useStartTalk.js'), /withLeftOut\(out\.reply, out\.files\)/)
})

test('a preview made again from everything said: no words are cut, the oldest change goes first, and that is said', () => {
  const first = `${'We meet by the lake. '.repeat(24)}Gate code 7731. ${'Bring a hat. '.repeat(500)}`.slice(0, 6000), change = (name) => `${name} ${'and leave the rest '.repeat(6)}`.trim()
  let shown = { message: first }
  for (const name of ['one', 'two', 'three', 'four']) shown = { message: change(name), whole: wholeOf(shown, change(name)) }
  assert.ok(shown.whole.startsWith(first) && ['one', 'two', 'three', 'four'].every((name) => shown.whole.includes(change(name))), 'all of it is kept')
  const { text, left } = fitWhole(shown.whole)
  assert.ok(text.length <= 6400 && text.startsWith(first), 'what they pasted goes whole')
  assert.deepEqual(['one', 'two', 'three', 'four'].map((name) => text.includes(change(name))), [false, true, true, true])
  assert.equal(left, 1)
  assert.match(PANE_WORDS.changesLeft(left), /your oldest change was not sent along/)
  assert.match(PANE_WORDS.changesLeft(3), /your 3 oldest changes were not sent along/)
  assert.deepEqual(saidLeft({ warnings: [{ rule: 'removes', count: 2 }, { rule: 'said_left', count: 1 }] }), [{ say: PANE_WORDS.changesLeft(1) }])
  assert.deepEqual(saidLeft(null), [])
  // the pasted words and the newest change are more than one message: said, never cut
  assert.equal(fitWhole(wholeOf({ message: first }, 'x'.repeat(500))), null)
  assert.deepEqual(fitWhole(wholeOf(null, 'a flyer')), { text: 'a flyer', left: 0 })
  for (const name of ['slate', 'board']) for (const wired of [/fitWhole\(/, /PANE_WORDS\.tooMuch/, /rule:\s*'said_left'/, /saidLeft\(/]) assert.match(ui(PANES[name]), wired, `${name} ${wired}`)
})

test('a table or a diagram drawn as it is waits for the preview that stands to be decided', () => {
  assert.equal(placesApart(PLACE_WORDS.table, [{ name: 'a.xlsx' }]), true)
  assert.equal(placesApart(PLACE_WORDS.diagram, [{ name: 'a.drawio', kind: 'diagram' }]), true)
  assert.equal(placesApart(PLACE_WORDS.picture ?? 'Put it on the slate', [{ name: 'a.png' }]), false, 'a picture joins the preview')
  assert.equal(placesApart('use the names in this', [{ name: 'a.xlsx' }]), false)
})

test('a file that came with no words is asked about, with two or three answers that fit it', () => {
  const ask = (...names) => fileQuestion(names.map((name) => ({ name })))
  assert.equal(ask('menu.pdf').ask, 'What should I do with menu.pdf?')
  assert.equal(ask('a.pdf', 'b.xlsx').ask, 'What should I do with these 2 files?')
  for (const names of [['menu.pdf'], ['staff.xlsx'], ['hill.png'], ['deck.pptx'], ['flow.drawio'], ['logo.svg'], ['a.pdf', 'b.png']]) {
    const { answers } = ask(...names)
    assert.ok(answers.length >= 2 && answers.length <= 3, names.join())
    for (const { label, message } of answers) assert.ok(label && message, names.join())
  }
  const table = [{ name: 'staff.xlsx' }]
  assert.ok(fileQuestion(table, { charts: true }).answers.length <= 3)
  assert.doesNotMatch(JSON.stringify(fileQuestion(table)), /chart/i, 'a chart only where infographics are on')
})
