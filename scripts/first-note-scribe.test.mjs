// A kind of slate that begins with one note of its own (scribe), on a slate without notes: the note is made and the
// conversation goes on to the agent. The engine draws a new note a moment after it is added, so a change that needs its
// drawing (bringing it to the front) threw there, the agent was never asked, and the slate kept one empty note.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const asked = []
meteor.mock('slateboxjs', { Slatebox: {
  utils: { createMultiLineText: (text) => String(text ?? ''), _transformPath: (path) => path, whiteOrBlack: () => '#000' },
  node: class { constructor(options) { this.options = options } }, // not drawn yet
} })
meteor.mock('imports/api/common/prepAISlate', { default: async (...all) => { asked.push(all); return { aiContext: { aid: 'aid-1' } } } })
meteor.mock('imports/ui/components/node/pathAtOrigin', { default: (path) => path })
const { default: initAIConversation } = await import('../web/app/imports/api/common/initAIConversation.js')

test('scribe on a slate without notes: one first note, and the agent is asked', async () => {
  const notes = [], sent = []
  const slate = {
    shareId: 's1', options: {}, nodes: { allNodes: notes, add: (note) => notes.push(note) },
    collab: { exe: (pkg) => {
      for (const one of [pkg].flat()) if (/^onNode/.test(one.type) && !notes.find((note) => note.options.id === one.data.id)?.svgGroup) throw new Error(`${one.type} of a note that is not drawn yet`)
      sent.push(...[pkg].flat().map((one) => one.type))
    } },
  }
  const scribe = structuredClone(KINDS.find((kind) => kind._id === 'scribe'))
  const out = await initAIConversation({ slate, intention: scribe, result: {
    val: true, dedicated: true, idea: 'how tea is made', idea_unchecked: 'how tea is made', instructions: 'Draw how tea is made', technicalInstructions: 'Notes, left to right', intentionId: 'scribe',
  } })
  assert.ok(!out.abort, out.abortMessage)
  assert.equal(notes.length, 1)
  assert.ok(out.entireAIContext?.isConversation?.active)
  assert.equal(sent.at(-1), 'onSlateAISet')
})

// TEST, 2026-12-24: the first note read "I'd like to create a diagram about a simple order fulfillment process flow with
// exactly four steps: Order, Pack, Ship, Invoice, connected in sequence.", taller than the four notes under it.
const LONG = 'I\'d like to create a diagram about a simple order fulfillment process flow with exactly four steps: Order, Pack, Ship, Invoice, connected in sequence.'
test('the first note holds a short title, and the agent is still asked with all of it', async () => {
  const { firstNoteWords } = await import('../web/app/imports/api/common/first-note-words.mjs')
  // Restated (chat that flows, 2026-12-26): the agent's title comes before the words as typed, however short those are
  assert.equal(firstNoteWords({ asked: 'how tea is made', title: 'Tea', about: LONG }), 'Tea')
  assert.equal(firstNoteWords({ asked: 'how tea is made', about: LONG }), 'how tea is made')
  assert.equal(firstNoteWords({ asked: LONG, title: 'Bestellung bis Rechnung', about: LONG }), 'Bestellung bis Rechnung')
  assert.equal(firstNoteWords({ asked: LONG, title: LONG, about: 'Order fulfillment' }), 'Order fulfillment')
  assert.equal(firstNoteWords({ asked: LONG, title: { a: 1 }, about: LONG }), 'I\'d like to create a diagram about a…')
  // (written without spaces: cut by its length)
  assert.equal(firstNoteWords({ asked: '工'.repeat(300), about: '' }), `${'工'.repeat(24)}…`)
  assert.equal(firstNoteWords({ asked: 'お茶の作り方を図にしてください' }), 'お茶の作り方を図にしてください')
  const japanese = '注文、梱包、発送、請求の四つの手順を順番につないだ、注文処理の流れの図を作ってください'
  assert.equal(firstNoteWords({ asked: japanese, title: '注文処理の流れ', about: japanese }), '注文処理の流れ')
  assert.equal(firstNoteWords({ asked: japanese, about: japanese }), `${japanese.slice(0, 24)}…`)
  assert.equal([...firstNoteWords({ asked: '🫖'.repeat(300) })].length, 81)
  assert.equal(firstNoteWords({ asked: 'make a diagram\nWhat of? Tea', title: 'Tea' }), 'Tea', 'words with their answer are no title')
  assert.equal(firstNoteWords(), '')
  const notes = [], names = [], slate = { shareId: 's1', options: {}, nodes: { allNodes: notes, add: (note) => notes.push(note) },
    collab: { exe: (pkg) => names.push(...[pkg].flat().filter((one) => one.type === 'onSlateNameChanged').map((one) => one.data.name)) } }
  const out = await initAIConversation({ slate, intention: structuredClone(KINDS.find((kind) => kind._id === 'scribe')), result: {
    val: true, dedicated: true, idea: LONG, idea_unchecked: LONG, titled: { asked: `Please draw ${LONG}`, title: 'Order fulfillment' }, instructions: 'Four steps', technicalInstructions: 'Notes', intentionId: 'scribe',
  } })
  assert.ok(!out.abort, out.abortMessage)
  assert.equal(notes[0].options.text, 'Order fulfillment')
  // no border, rounded, as the notes the agent draws beside it
  assert.equal(notes[0].options.borderOpacity, 0)
  assert.equal(notes[0].options.vectorPath.includes('a3 3'), true)
  assert.deepEqual([out.firstNote.id, out.firstNote.text], [notes[0].options.id, 'Order fulfillment'])
  assert.deepEqual(names, ['Scribe Session']) // the slate's own name is what it was
  assert.match(JSON.stringify(asked.at(-1)), /exactly four steps: Order, Pack, Ship, Invoice/)
})

test('a start that breaks off after the first note was made says which note, to take it back', async () => {
  const { noteLook } = await import('../web/app/imports/api/common/first-note-words.mjs')
  const notes = [], begun = {}, slate = { shareId: 's1', options: {}, nodes: { allNodes: notes, add: (note) => notes.push(note) }, collab: { exe() {} } }
  await initAIConversation({ slate, begun, intention: structuredClone(KINDS.find((kind) => kind._id === 'scribe')), result: {
    val: true, dedicated: true, idea: 'tea', idea_unchecked: 'tea', titled: { asked: 'draw tea', title: 'Tea' }, instructions: 'Tea', technicalInstructions: 'Notes', intentionId: 'scribe',
  } })
  assert.deepEqual([begun.firstNote.id, begun.firstNote.text, begun.firstNote.look], [notes[0].options.id, 'Tea', noteLook(notes[0])])
})

test('a drawing over notes somebody wrote changes none of their words; a template loaded for it still gets its title', async () => {
  for (const [overNotes, changed] of [[true, []], [false, ['onNodeTextChanged']]]) {
    const sent = [], slate = { shareId: 's1', options: {}, nodes: { allNodes: [{ options: { id: 'mine', text: 'My own words', backgroundColor: '#fff' } }] }, collab: { exe: (pkg) => sent.push(...[pkg].flat().map((one) => one.type)) } }
    await initAIConversation({ slate, begun: { overNotes }, intention: structuredClone(KINDS.find((kind) => kind._id === 'scribe')), result: {
      val: true, dedicated: true, idea: 'tea', idea_unchecked: 'tea', titled: { asked: 'draw tea', title: 'Tea' }, instructions: 'Tea', technicalInstructions: 'Notes', intentionId: 'scribe',
    } })
    assert.deepEqual(sent.filter((type) => type === 'onNodeTextChanged'), changed)
  }
})

test('a page made on an empty slate is called by its headline: its largest words, top to bottom, never a sentence', async () => {
  const { headlineName } = await import('../web/app/imports/api/common/first-note-words.mjs')
  const note = (text, fontSize, yPos, xPos = 0) => ({ options: { text, fontSize, xPos, yPos } })
  const flyer = [note('', 0, 0), note('Saturday, 9 to 1', 34, 700), note('BAKE SALE', 120, 300), note('Lincoln School', 110, 200), note('$2', 34, 900)]
  assert.equal(headlineName(flyer), 'Lincoln School BAKE SALE')
  assert.equal(headlineName([note('50%', 200, 0), note('Summer sale', 60, 300), note('Until June 4', 20, 400)]), 'Summer sale', 'a number alone is no name')
  // nothing stands out, a sentence in large letters, or no words at all: the slate keeps the name it has
  assert.equal(headlineName([note('One', 20, 0), note('Two', 20, 50)]), '')
  assert.equal(headlineName([note('Come along and bring everybody you know to our big party', 90, 0), note('6 pm', 20, 90)]), '')
  assert.equal(headlineName([]), '')
  assert.equal(headlineName(), '')
})

test('the agent is told of the title that stands already, so it makes no second one; of somebody\'s own note it is told nothing', async () => {
  const { STEPS_LEAD, titleStands } = await import('../web/app/imports/api/common/first-note-words.mjs')
  const draw = async (allNodes, begun) => {
    asked.length = 0
    const slate = { shareId: 's1', options: {}, nodes: { allNodes, add: (note) => allNodes.push(note) }, collab: { exe() {} } }
    await initAIConversation({ slate, begun, intention: structuredClone(KINDS.find((kind) => kind._id === 'scribe')), result: {
      val: true, dedicated: true, idea: 'how orders ship', idea_unchecked: 'how orders ship', titled: { asked: 'draw it', title: 'Order "Pack" Ship' }, instructions: 'Three steps', technicalInstructions: 'Notes', intentionId: 'scribe',
    } })
    return asked[0][0].prompt
  }
  const told = await draw([], {})
  // (and of steps, as every drawing laid out as a tree)
  assert.deepEqual(told.slice(1), [STEPS_LEAD, titleStands('Order "Pack" Ship')])
  assert.match(told[2], /title "Order \\"Pack\\" Ship" already stands .* its id is "main"/)
  assert.equal(told.length, 3, 'beside the request, which is what it was')
  const theirs = await draw([{ options: { id: 'mine', text: 'My own words', backgroundColor: '#fff' } }], { overNotes: true })
  assert.deepEqual(theirs.slice(1), [STEPS_LEAD])
  assert.equal(titleStands(' \n'), '')
  assert.match(titleStands('Order\nPack'), /"Order Pack"/)
})
