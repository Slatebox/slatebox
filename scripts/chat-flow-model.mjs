// The stand-in model of the chat walk (chat-flow-walk.spec.mjs): make-walk-model.mjs, and with it a talk about a new slate, notes
// drawn on a slate, a waiting preview changed, and an answer that names what a file says. Every answer comes from the request alone.
//   node scripts/chat-flow-model.mjs <port> <log>: one line for each request (the names of its tools, its last words, what it was answered)
import http from 'node:http'
import { appendFileSync } from 'node:fs'
import { answerFor } from './make-walk-model.mjs'

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? `[${part.type}]`).join('\n'))
export const FOUND = [['Parents evening', 'Parents evening'], ['12.5%', 'the budget'], ['Bake sale', 'the bake sale'], ['Intake', 'the flow'], ['image_url', 'a picture'], ['[file]', 'a PDF']]

const note = (text, i, fill) => ({ kind: 'add_nodes', count: 1, shape: 'roundedrectangle', x: 5000 + i * 260, y: 5000, width: 220, height: 110, text, fill })
/** Notes for a request, as a program for the exec tool. shareId stands in the system words. */
function drawn(shareId, words, warmer) {
  const fill = warmer ? '#f6b26b' : '#cfe2f3', texts = warmer ? ['Dear friends', 'What is on this week', 'Come as you are'] : words
  return `const slate = await slatebox.slates.get({ shareId: ${JSON.stringify(shareId)} })
return await slatebox.slates.applyOperations({ shareId: ${JSON.stringify(shareId)}, expectedRevision: slate.revision, plan: { message: ${JSON.stringify(warmer ? 'Warmer now: orange notes and friendlier words' : 'Three notes to start from')}, operations: ${JSON.stringify(texts.map((text, i) => note(text, i, fill)))} } })`
}

export async function answered(body) {
  const messages = body.messages ?? [], tools = (body.tools ?? []).map((one) => one.function?.name)
  const system = messages.filter(({ role }) => role === 'system').map(({ content }) => textOf(content)).join('\n')
  const talk = messages.filter(({ role }) => role !== 'system'), last = textOf(talk.at(-1)?.content)
  if (tools.includes('propose_plan')) {
    const said = talk.filter(({ role }) => role === 'user').length
    if (tools.includes('ask') && said < 2) return { tool: 'ask', args: { question: 'What is in this issue?', ...(/suggestions/.test(JSON.stringify(body.tools)) && { suggestions: ['Sunday services', 'The bake sale', 'A bit of everything'] }) } }
    const board = body.tools.find((one) => one.function.name === 'propose_plan').function.parameters.properties.boards.items.properties
    return { tool: 'propose_plan', args: { title: 'Church newsletter', blurb: 'One page with this week at Grace Church.', icon: body.tools.find((one) => one.function.name === 'propose_plan').function.parameters.properties.icon.enum[0], summary: 'A newsletter for Grace Church with this week and the bake sale.',
      boards: [{ kind: board.kind.enum.includes('slate') ? 'slate' : board.kind.enum[0], name: 'Newsletter', brief: 'A newsletter that says "Grace Church News", "Sunday services at 9 and 11" and "Bake sale on Saturday".', why: 'It is what goes to everyone.', ...(board.design && { design: ['newsletter'].filter((one) => board.design.items.enum.includes(one)) }) }] } }
  }
  if (!tools.includes('exec')) return answerFor(body)
  const shareId = /shareId["']?:?\s*["'`]?([A-Za-z0-9]{8,})/.exec(system)?.[1] ?? /"shareId":\s*"([^"]+)"/.exec(last)?.[1]
  const asked = /"request":\s*"((?:[^"\\]|\\.)*)"/.exec(last)?.[1] ?? last.slice(-300), waits = /"waitingPreview"/.test(last)
  if (/what is in|which|how many/i.test(asked)) {
    const all = JSON.stringify(talk.at(-1)?.content), found = FOUND.filter(([mark]) => all.includes(mark)).map(([, said]) => said)
    return { text: found.length ? `I read ${found.join(' and ')} in it. Shall I put it on the slate?` : 'I found no file with that.' }
  }
  if (waits) return { tool: 'exec', args: { intent: 'Change the preview', code: drawn(shareId, [], true) } }
  const design = await answerFor(body).catch(() => null)
  if (design?.tool && design.tool !== 'exec') return design
  return { tool: 'exec', args: { intent: 'Draw it', code: drawn(shareId, ['Welcome', 'This week', 'Bake sale']) } }
}

export function startModel({ port = 0, log = null } = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.method === 'GET') return send({ object: 'list', data: [{ id: 'stand-in', object: 'model' }] })
    let raw = '', body = {}, out
    for await (const chunk of req) raw += chunk
    try { body = JSON.parse(raw); out = await answered(body) } catch (error) { out = { text: `The stand-in could not: ${error.message}` } }
    // long enough to be seen thinking
    await new Promise((done) => { setTimeout(done, 900) })
    if (log) appendFileSync(log, `${JSON.stringify({ tools: (body.tools ?? []).map((one) => one.function?.name), last: JSON.stringify(body.messages?.at(-1)?.content ?? '').slice(0, 60000), kinds: Array.isArray(body.messages?.at(-1)?.content) ? body.messages.at(-1).content.map(({ type }) => type) : ['text'], answered: out.tool ?? out.text })}\n`)
    return send({ id: 'stand-in', object: 'chat.completion', created: 1, model: body.model ?? 'stand-in', usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
      choices: [{ index: 0, finish_reason: out.tool ? 'tool_calls' : 'stop', message: out.tool ? { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: out.tool, arguments: JSON.stringify(out.args) } }] } : { role: 'assistant', content: out.text } }] })
  })
  return new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve(server)) })
}
if (process.argv[1]?.endsWith('chat-flow-model.mjs')) {
  const server = await startModel({ port: Number(process.argv[2]) || 0, log: process.argv[3] ?? null })
  console.log(`stand-in model on ${server.address().port}`)
}
