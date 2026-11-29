// Test-run samples for Slatebox Live (surface call.build), as enterprise/live/requests.mjs sends each
// call: the system text, then one user turn of the purpose's instruction and the material (a stretch
// of a call and the ledger so far, or the ledger and a typed instruction), with the purpose's tool
// forced. The material is a fixed copy (the enterprise code builds it from the call; MIT code never
// imports it). parses() checks the answer is the purpose's tool with the fields it must hold.
import { toolCallOf, verdict } from './answer.mjs'

const TOOLS = {
  build: { name: 'update_ledger', required: ['rows'], description: 'The ledger rows this stretch of the call adds or changes.' },
  recap: { name: 'write_recap', required: ['summary', 'decisions', 'actions', 'questions'], description: 'The recap of the call.' },
  steer: { name: 'read_instruction', required: ['intent'], description: 'The intent of the typed instruction.' },
}
const PROMPT = { build: 'call.build', recap: 'call.recap', steer: 'call.steer' }

const WINDOW = [
  'Ledger so far:',
  '- topic launch-date (topic): Spring launch date',
  '',
  'This stretch of the call:',
  '[00:04:10] Speaker 1 (Priya): So are we going with March or April?',
  '[00:04:14] Speaker 2 (Sam): March. The store listing is ready.',
  '[00:04:18] Speaker 1 (Priya): Fine, March it is. Sam, can you draft the press note by Friday, the 6th?',
  '[00:04:23] Speaker 2 (Sam): Sure, I will have it done.',
  '[00:04:25] Speaker 3 (Lee): Ha, my coffee is cold again.',
].join('\n')
const LEDGER = [
  'Ledger:',
  '- topic launch-date (topic): Spring launch date',
  '- decision march-launch (decision, Priya): Launch in March',
  '- action press-note (action, owner Sam, due 2026-03-06): Draft the press note',
  '- question pricing-tiers (question): Which pricing tiers ship first',
].join('\n')

const sample = (id, title, purpose, material, { instruction = null, values = {} } = {}) => ({ id, title, purpose, material, instruction, values: { [PROMPT[purpose]]: values } })

export default {
  surface: 'call.build',
  toolFor: (s) => TOOLS[s.purpose].name,
  samples: [
    sample('build', 'A few seconds of a call folded into the ledger', 'build', WINDOW, { values: { maxNew: 6 } }),
    sample('recap', 'The recap when the call ends', 'recap', LEDGER),
    sample('steer', 'A typed instruction to the agent', 'steer', LEDGER, { instruction: 'make pricing a pro/con' }),
  ],
  request: async (s, render) => {
    const tool = TOOLS[s.purpose]
    const parts = [await render(PROMPT[s.purpose]), s.material, ...(s.instruction ? [`Instruction: ${s.instruction}`] : [])]
    return {
      sdkChat: true,
      system: await render('call.system'),
      prompts: [{ role: 'user', content: parts.join('\n\n') }],
      functions: [{ name: tool.name, description: tool.description, parameters: { type: 'object', required: tool.required } }],
      function_call: { name: tool.name },
    }
  },
  parses: (response, s) => verdict(() => {
    const tool = TOOLS[s?.purpose || 'build']
    const call = toolCallOf(response)
    if (call?.name !== tool.name) return `It did not call ${tool.name}.`
    const missing = tool.required.find((key) => call.arguments?.[key] === undefined)
    return missing ? `The answer has no ${missing}.` : null
  }),
}
