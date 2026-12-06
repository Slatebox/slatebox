// "show my classes" in Ask Slatebox (conductor 11 walk on TEST, 2026-12-06): it opened neither Classes nor My courses;
// with no row for it, the message went on to a board's laneChat and then a drawing preview. It now answers with the
// Classes card: classes.list (the same read as the Classes page, exec, MCP list_classes and the API) and a button to
// /classes. A class is never My courses, and a drawing about classes stays a drawing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INTENT_ROWS, ROUTED_ROWS, intentReply, matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { CLASSES_PATH, classesReply } from '../web/app/imports/api/common/chat-intents/classes.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const ASKS = [
  'show my classes', 'Show my classes', 'my classes', 'My classes?', 'open my classes', 'Hey Slatebox, show me my classes please',
  'show me all my classes', 'list my classes', 'go to my classes', 'take me to my classes', 'open Classes', 'go to classes',
  'open the classes page', 'what classes am I teaching?', 'which classes do I teach', 'what classes am I taking', 'the classes I teach',
  'show my class', 'my class list', 'can you show my classes',
]

test('"show my classes" and close variants answer with the Classes card (classes.list, MCP list_classes)', () => {
  for (const said of ASKS) {
    const found = matchChatIntent(said)
    assert.equal(found?.intent, 'classes.mine', said)
    assert.equal(found.card, 'classes', said)
    assert.equal(found.actionId, 'classes.list', said)
    assert.equal(found.mcpTool, 'list_classes', said)
    assert.equal(found.confirm, false)
  }
  // the card counts the classes ("Here is your class."); the chat line above it never does, so the two never disagree
  assert.equal(intentReply(matchChatIntent('show my classes')), 'Here is what is on your Classes page.')
  assert.ok(ROUTED_ROWS.some((r) => r.intent === 'classes.mine') && INTENT_ROWS.some((r) => r.intent === 'classes.mine'))
})

test('a board\'s chat routes it too (routeChatIntent), before the board\'s laneChat or a drawing', () => {
  for (const said of ['show my classes', 'open my classes']) {
    const routed = routeChatIntent(said, { board: { kind: 'lanes' }, boardOwns: () => true })
    assert.equal(routed?.kind, 'intent', said)
    assert.equal(routed.match.intent, 'classes.mine', said)
  }
})

test('classes are never My courses, and drawings about classes stay drawings', () => {
  for (const said of ['show my courses', 'my courses', 'what courses am I taking']) assert.equal(matchChatIntent(said)?.intent, 'courses.mine', said)
  for (const said of ['draw a mind map of my classes at school', 'make a class schedule', 'add a note about my classes', 'plan my classes for next term', 'classes of animals', 'I teach 5th grade']) {
    assert.notEqual(matchChatIntent(said)?.intent, 'classes.mine', said)
  }
})

test('the Classes card reads classes.list and opens the Classes page, the route the sidebar shows', () => {
  assert.equal(CLASSES_PATH, '/classes')
  assert.match(read('web/app/imports/ui/Main.jsx'), /path: '\/classes'/)
  const cards = read('web/app/imports/ui/components/chat-cards/index.jsx')
  assert.match(cards, /classes: ClassesCard/)
  const card = read('web/app/imports/ui/components/chat-cards/ClassesCard.jsx')
  assert.match(card, /callAction\('classes\.list'/)
  assert.match(card, /to=\{CLASSES_PATH\}/)
  assert.match(card, /data-chat-card="classes"/)
  assert.match(read('web/app/server/actions/rosters.mjs'), /id: 'classes\.list'[\s\S]{0,900}name: 'list_classes'/)
  assert.equal(classesReply({ classes: [] }), 'You have no classes yet. Add one on the Classes page.')
  assert.equal(classesReply({ classes: [], student: true }), 'You are not in a class yet.')
  assert.equal(classesReply({ classes: [{ classId: 'a', name: 'Period 1' }] }), 'Here is your class.')
  assert.equal(classesReply({ classes: [{ classId: 'a', name: 'P1' }, { classId: 'b', name: 'P2' }, { classId: 'c', name: 'Old', archived: true }] }), 'Here are your 2 classes.')
})

test('a class line on the card says its period once: a name that carries it (classProjectName) is not followed by it again', async () => {
  const { classCardLine } = await import('../web/app/imports/api/common/chat-intents/classes.mjs')
  assert.equal(classCardLine({ name: 'Biology · P3', period: '3', studentCount: 24, teacher: true }), 'Biology · P3 · 24 students')
  assert.equal(classCardLine({ name: 'Biology · Period 2', period: 'Period 2', studentCount: 1, teacher: true }), 'Biology · Period 2 · 1 student')
  assert.equal(classCardLine({ name: 'Biology · 3rd period', period: '3rd period', teacher: false, studentCount: 30 }), 'Biology · 3rd period')
  assert.equal(classCardLine({ name: 'Biology', period: 'Period 2', studentCount: 24, teacher: true }), 'Biology · Period 2 · 24 students')
  assert.equal(classCardLine({ name: 'Chemistry · P1 · Fall 2026', period: '1', lastTerm: true }), 'Chemistry · P1 · Fall 2026 · Last term')
  // a period "1" is not "said" by a name with 11 in it
  assert.equal(classCardLine({ name: 'Grade 11 English', period: '1' }), 'Grade 11 English · 1')
})
