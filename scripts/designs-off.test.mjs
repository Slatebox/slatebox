// Designs off (settings.design.on, imports/api/common/design/flag.mjs), as every server starts: asking for a flyer on /new or in Ask
// Slatebox goes as it did before there were designs. The talk's words with designs off are held byte for byte by
// ai-prompts-golden.test.mjs; here is what a person's message sets going.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import settledDesign from '../web/app/imports/api/common/design/settled.mjs'
import { namedKind, planKindProblem } from '../web/app/imports/api/common/start-kind.mjs'
import { PLAN_TOOL_NAME } from '../web/app/imports/api/common/start-interview.mjs'
import { createStartInterview, talkPlanParameters } from '../web/app/server/start/interview-core.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { withTell } from '../web/app/server/exec/tell.mjs'
import { withOwnFacts } from '../web/app/server/own-facts.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

delete process.env.SLATEBOX_DESIGN
process.env.SLATEBOX_INFOGRAPHICS = '1'
const ASK = 'make me a flyer for our bake sale on Saturday'
const withDesigns = async (fn) => { process.env.SLATEBOX_DESIGN = '1'; try { return await fn() } finally { delete process.env.SLATEBOX_DESIGN } }

async function planned() {
  const asked = [], saved = []
  const board = { kind: 'slate', name: 'Bake sale', brief: 'Draw the bake sale: what, when and where.', why: 'They asked.', design: ['flyer'] }
  const start = createStartInterview({
    loadUser: async (id) => ({ _id: id }), profile: {}, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false,
    allowed: async () => {}, lock: async () => async () => {}, run: (_user, fn) => fn(), tiles: {},
    request: async (req) => { asked.push(req); return { toolCall: { name: PLAN_TOOL_NAME, arguments: { title: 'Bake sale', blurb: 'What they asked for.', icon: 'plan', summary: 'They asked for it.', boards: [board] } } } },
    talk: { canWrite: async () => true, savePlan: async (...args) => { saved.push(args) }, fallback: async () => ({ key: 'job' }) },
  })
  return { answer: await start.turn({ userId: 'u' }, { shareId: 's', message: ASK }), asked, saved }
}

test('a plain ask for a flyer goes to the agent, and no plan holds a design', async () => {
  const off = await planned()
  assert.equal(off.asked.length, 1)
  assert.ok(off.answer.plan)
  assert.doesNotMatch(JSON.stringify([off.answer, off.saved]), /"design"/)
  assert.doesNotMatch(JSON.stringify(off.asked[0]), /"design"|A design:/)
  assert.equal('design' in talkPlanParameters().properties.boards.items.properties, false)
  const on = await withDesigns(planned)
  assert.equal(on.asked.length, 0)
  assert.deepEqual(on.answer.plan.boards[0].design, ['flyer'])
})

test('a poster is an infographic, and a slate planned for one is sent back', async () => {
  const plan = { title: 'Bees', boards: [{ kind: 'slate', name: 'Bees', brief: 'Draw a poster' }] }
  assert.equal('open' in namedKind('a poster about bees'), false)
  assert.ok(planKindProblem(plan, namedKind('a poster about bees')))
  await withDesigns(() => assert.equal(planKindProblem(plan, namedKind('a poster about bees')), null))
})

test('Ask Slatebox is told of no designs, whatever a slate kept from when they were on', async (t) => {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
  t.after(() => world.close())
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const ask = async () => {
    const asked = []
    await conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message: ASK, id: 'A'.repeat(17), useAI: true,
      model: async (request) => { asked.push(request); return { abort: true } } }).catch(() => {})
    return asked[0]
  }
  const off = await ask()
  // (what it says of its change is asked for in every conversation, designs or not (exec/tell.mjs), and as in every drawing tool
  // the decision about the person's own facts; nothing of designs)
  const { code, ...rest } = withOwnFacts(withTell(tool)).parameters.properties, { code: asked, ...others } = off.tool.parameters.properties
  assert.deepEqual(others, rest)
  assert.deepEqual({ minLength: 1, ...asked }, code)
  process.env.SLATEBOX_OWN_FACTS = '0'
  try { assert.deepEqual((await ask()).tool.parameters, withTell(tool).parameters) } finally { delete process.env.SLATEBOX_OWN_FACTS }
  assert.doesNotMatch(JSON.stringify([off.system, off.prompts]), /newPage|design-page/)
  assert.ok('design' in (await withDesigns(ask)).tool.parameters.properties)

  const board = { options: { startTalk: { drawBrief: `Draw a flyer: ${ASK}`, design: ['flyer'] } }, nodes: [] }
  assert.equal(settledDesign(board, board.options.startTalk.drawBrief), null)
  await withDesigns(() => assert.ok(settledDesign(board, board.options.startTalk.drawBrief)))
})
