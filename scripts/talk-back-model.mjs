// The stand-in model of the talk while a change waits (talk-back-walk.spec.mjs): chat-flow-model.mjs, and with it a presentation of
// five connected steps, layouts of it that build on each other, an answer to a question, nonsense and an outage. From the request alone.
//   node scripts/talk-back-model.mjs <port> <log>
import http from 'node:http'
import { appendFileSync } from 'node:fs'
import { answered as others } from './chat-flow-model.mjs'

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n'))
const STEPS = [['tb0', 'The planet is warming'], ['tb1', 'We burn coal, oil and gas'], ['tb2', 'That gas keeps the heat in'], ['tb3', 'Ice melts and seas rise'], ['tb4', 'What we can do']]
const ARROWS = ['because', 'so', 'then', 'and now']
const program = (shareId, message, operations, userMessage = '') => `const slate = await slatebox.slates.get({ shareId: ${JSON.stringify(shareId)} })
return await slatebox.slates.applyOperations({ shareId: ${JSON.stringify(shareId)}, expectedRevision: slate.revision, userMessage: ${JSON.stringify(userMessage)}, plan: { message: ${JSON.stringify(message)}, operations: ${JSON.stringify(operations)} } })`

const first = () => [
  ...STEPS.map(([id, text], i) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'roundedrectangle', x: 5000 + i * 300, y: 5000, width: 230, height: 110, text, fill: '#dbeee6' })),
  ...STEPS.slice(1).map(([id], i) => ({ kind: 'connect_nodes', from: { ids: [STEPS[i][0]] }, to: { ids: [id] } })),
]
// a certificate as one was drawn on TEST: its border is a shape without a name, and an oval lies behind its title
const certificate = (page) => [
  { kind: 'add_nodes', count: 1, ids: ['cp'], shape: 'rectangle', text: '', x: 5000, y: 5000, width: 1056, height: 816, style: { backgroundColor: '#fffdf6', borderWidth: 0, ...(page && { page: { unit: 'in', w: 11, h: 8.5, name: 'Certificate' } }) } },
  { kind: 'add_nodes', count: 1, ids: ['cb'], shape: 'rectangle', text: '', x: 5030, y: 5030, width: 996, height: 756, style: { backgroundColor: 'transparent', borderColor: '#2f6b3a', borderWidth: 8 } },
  { kind: 'add_nodes', count: 1, ids: ['ct'], shape: 'rectangle', text: 'Certificate', x: 5228, y: 5160, width: 600, height: 110, style: { backgroundColor: 'transparent', borderWidth: 0, fontSize: 80, foregroundColor: '#1d3b24' } },
  { kind: 'add_nodes', count: 1, ids: ['cw'], shape: 'rectangle', text: 'Awarded to Daniel Osei', x: 5228, y: 5420, width: 600, height: 60, style: { backgroundColor: 'transparent', borderWidth: 0, fontSize: 30, foregroundColor: '#1d3b24' } },
]
const set = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id] }, changes })
/** Every change said so far, on the slate as it is: what a preview changed further is. */
function layout(words) {
  const ops = []
  if (/two rows/i.test(words)) STEPS.slice(1).forEach(([id], i) => ops.push(set(id, { x: 5000 + (i % 2) * 420, y: 5190 + Math.floor(i / 2) * 190 })))
  if (/heading/i.test(words)) ops.push(set('tb0', { width: 650, fontSize: 34 }))
  if (/second step/i.test(words)) ops.push(set('tb1', { fill: '#f6cf86' }))
  if (/on each arrow/i.test(words)) STEPS.slice(1).forEach(([id], i) => ops.push({ kind: 'update_connections', from: { ids: [STEPS[i][0]] }, to: { ids: [id] }, changes: { label: ARROWS[i] } }))
  if (/dark blue/i.test(words)) ops.push({ kind: 'update_slate', changes: { background: { color: '#12305a' } } })
  return ops
}
const TELL = [[/second step/i, 'Only the second step is yellow now, so it is the one people look at.'], [/heading/i, 'The heading is larger, so it reads from the back of the room.'], [/two rows/i, 'I put the four steps in two rows under the heading, so each one can be larger on the screen.']]

export async function answered(body) {
  const talk = (body.messages ?? []).filter(({ role }) => role !== 'system'), last = textOf(talk.at(-1)?.content)
  const system = (body.messages ?? []).filter(({ role }) => role === 'system').map(({ content }) => textOf(content)).join('\n')
  if (!(body.tools ?? []).some((one) => one.function?.name === 'exec')) return others(body)
  const shareId = /shareId["']?:?\s*["'`]?([A-Za-z0-9]{8,})/.exec(system)?.[1]
  let asked = {}
  // (sent back with what was wrong, the request is the one before)
  for (const { content } of talk) { try { const one = JSON.parse(textOf(content)); if (one?.request) asked = one } catch { /* not the request */ } }
  const request = String(asked.request ?? last), before = String(asked.waitingPreview?.askedFor ?? '')
  if (/outage/i.test(request)) return { down: true }
  if (/nonsense/i.test(request)) return { tool: 'exec', args: { intent: 'x', code: 'return }{ 7' } }
  if (/easy to read/i.test(request)) return { text: 'It is. I can make the second step yellow too. Shall I?' }
  if (/^why|how many/i.test(request)) return { text: 'So that each step can be larger. In one row they were too small to read from a chair.' }
  if (/presentation|global warming/i.test(request) && !before) return { tool: 'exec', args: { intent: 'Draw it', code: program(shareId, 'Five steps on global warming', first()), tell: 'It goes from what is happening to what we can do, in five steps.' } }
  if (/certificate/i.test(request) && !before) return { tool: 'exec', args: { intent: 'Draw it', code: program(shareId, 'A certificate', certificate(/page/i.test(request))), tell: 'A certificate for Daniel, ready to print.' } }
  if (/border gold/i.test(request)) {
    // the first time it does what the one on TEST did: a new border round the page, the one people see left as it is
    const again = talk.length > 1 && /which you left as it is/.test(last), id = /"id":"([^"]+)","called":"border"/.exec(talk.map(({ content }) => textOf(content)).join('\n'))?.[1]
    return { tool: 'exec', args: { intent: 'Change it', code: program(shareId, 'Gold border', [set(again ? id ?? 'cb' : 'cp', { borderColor: '#d4af37', borderWidth: again ? 8 : 12 }), set('ct', { fontSize: 118 })]), tell: 'Gold suits an award, and the title reads from across the room.' } }
  }
  const operations = layout(`${before}\n${request}`)
  if (operations.length) return { tool: 'exec', args: { intent: 'Change the layout', code: program(shareId, 'A new layout', operations, request), tell: TELL.find(([re]) => re.test(request))?.[1] } }
  return others(body)
}

const server = http.createServer(async (req, res) => {
  const send = (body, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  if (req.method === 'GET') return send({ object: 'list', data: [{ id: 'stand-in', object: 'model' }] })
  let raw = '', body = {}, out
  for await (const chunk of req) raw += chunk
  try { body = JSON.parse(raw); out = await answered(body) } catch (error) { out = { text: `The stand-in could not: ${error.message}` } }
  await new Promise((done) => { setTimeout(done, 900) })
  if (process.argv[3]) appendFileSync(process.argv[3], `${JSON.stringify({ last: textOf(body.messages?.at(-1)?.content).slice(0, 60000), turns: (body.messages ?? []).length, answered: out.down ? 'down' : out.tool ?? out.text })}\n`)
  if (out.down) return send({ error: { message: 'overloaded', type: 'server_error' } }, 503)
  return send({ id: 'stand-in', object: 'chat.completion', created: 1, model: body.model ?? 'stand-in', usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
    choices: [{ index: 0, finish_reason: out.tool ? 'tool_calls' : 'stop', message: out.tool ? { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: out.tool, arguments: JSON.stringify(out.args) } }] } : { role: 'assistant', content: out.text } }] })
})
server.listen(Number(process.argv[2]) || 0, '127.0.0.1', () => console.log(`stand-in model on ${server.address().port}`))
