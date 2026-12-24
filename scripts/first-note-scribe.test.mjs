// A kind of slate that begins with one note of its own (scribe), on a slate without notes: the note is made and the
// conversation goes on to the agent. The engine draws a new note a moment after it is added, so a change that needs its
// drawing (bringing it to the front) threw there, the agent was never asked, and the slate kept one empty note.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

meteor.mock('slateboxjs', { Slatebox: {
  utils: { createMultiLineText: (text) => String(text ?? ''), _transformPath: (path) => path, whiteOrBlack: () => '#000' },
  node: class { constructor(options) { this.options = options } }, // not drawn yet
} })
meteor.mock('imports/api/common/prepAISlate', { default: async () => ({ aiContext: { aid: 'aid-1' } }) })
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
