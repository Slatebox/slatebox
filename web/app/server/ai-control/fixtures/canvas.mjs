// Test-run samples for the canvas conversation (surface canvas), as exec-chat.mjs sends them: the
// exec tool, the instructions with the registry's rules and declarations, and the request. The
// program the model writes is never run here; parses() checks it is an exec call with code (or a
// short reply), as the conversation's own check does.
import { askTool, chatPrompts, chatSystemValues } from '../../methods/ai/exec-chat.mjs'
import { OWN_FACTS_WORDS, ownFactsOn, readOwnFacts } from '../../own-facts.mjs'
import { textOf, toolCallOf, verdict } from './answer.mjs'
import { DRAWING, execWorld } from './exec-world.mjs'

const SHARE = 'sample1'
// own: what the call is to say of the facts only the person knows (server/own-facts.mjs). history: earlier turns.
const sample = (id, title, message, own = 'not_needed', history = []) => ({
  id, title, message, own, history,
  values: {
    'exec.chat.system': async () => ({ ...chatSystemValues((await execWorld()).manifest, SHARE), infographics: true }),
    'exec.chat.fix': { why: 'invalid_request: expectedRevision is required (line 2)', shareId: SHARE },
    'own.facts.again': { numbers: 'WEB-1, WEB-2' },
    'own.facts.page': { design: 'program' },
  },
})

export const execParses = (response) => verdict(() => {
  const call = toolCallOf(response)
  if (!call) {
    const reply = textOf(response).trim()
    return reply && reply.length <= 1200 ? null : 'Neither an exec call nor a short reply came back.'
  }
  if (call.name !== 'exec') return `It called ${call.name}, not exec.`
  const { own, args } = readOwnFacts(call.arguments)
  if (own.kind === 'missing' && args.code === '') return null
  return typeof args.code === 'string' && args.code.trim() ? null : 'The exec call has no code.'
})

export default {
  surface: 'canvas',
  tool: 'exec',
  samples: [
    sample('add-ideas', 'Add three ideas beside a note', 'add three ideas for a theme beside spring party'),
    sample('connect', 'Connect two notes', 'connect spring party to book a venue'),
    sample('their-items', 'Their own issues, which nobody has read', 'write notes about the open issues in our Linear for the spring party', 'missing'),
    sample('given-items', 'Their own pull requests, written out', 'notes for my open PRs: fix the sign-up form, a new menu, darker photos'),
    sample('about-tool', 'A plan for a tool, with owners nobody named', 'plan the rollout of Jira to our spring party team, with an owner for each step'),
    sample('goes-on', 'Goes on with an ask for their own tickets', 'the same as last time, but as sticky notes', 'missing', [{ message: 'put our open Jira tickets on a slate', reply: 'Slatebox has not read your Jira. Paste the tickets here, and it draws those.' }]),
    sample('example-items', 'Made-up tickets they ask for', 'a table of our Jira tickets for the spring party training, fake ones are fine', 'examples'),
    sample('bare-board', 'A board with nothing said of what is on it', 'draw a sprint board', 'examples'),
    sample('public-names', 'Names everybody can know', 'group ten Beatles songs by who wrote them'),
    sample('other-language', 'Their own team, in German', 'Organigramm von unserem Team mit Namen', 'missing'),
  ],
  request: async (s, render) => {
    const words = {}
    for (const id of [...OWN_FACTS_WORDS, 'own.facts.say']) words[id] = await render(id)
    return {
      sdkChat: true,
      system: await render('exec.chat.system'),
      prompts: chatPrompts({ board: DRAWING, shareId: SHARE, message: s.message, history: s.history, tools: ['Linear'] }),
      functions: [askTool((await execWorld()).tool, { words: (id) => words[id] })],
      function_call: { name: 'exec' },
      allowPlainText: true,
    }
  },
  // the decision about their own facts is the one a careful reader would make (words alone, for facts that lack, are right too)
  parses: (response, s) => {
    const read = execParses(response), call = toolCallOf(response)
    if (!read.ok || !ownFactsOn() || !s?.own || !call) return read
    const { kind } = readOwnFacts(call.arguments).own
    return kind === s.own ? read : { ok: false, problem: `It said ownFacts ${kind}, where it is ${s.own}.` }
  },
}
