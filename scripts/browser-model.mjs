// A stand-in for a model, for the browser tests that talk to the agent: node scripts/browser-model.mjs <port>. It speaks the
// OpenAI-compatible chat API on 127.0.0.1 and gives fixed answers to the app's own tools: the start talk (ask,
// propose_plan), a first drawing (exec), a board's draft, the ready-made boards' example (propose_workshop_edits) and a
// library review (propose_library_refinement). It says nothing about how well a real model answers.
// MODEL_LOG: a file that gets one JSON line per request. MODEL_MS: how long each answer takes (2000; a real one is no faster).
import http from 'node:http'
import { appendFileSync } from 'node:fs'
import { EXAMPLE_FALLBACKS } from '../web/app/imports/api/common/agent-starters.mjs'

const LOG = process.env.MODEL_LOG
const LATE = Number(process.env.MODEL_MS || 2000)
const text = (m) => (typeof m?.content === 'string' ? m.content : (m?.content || []).map((p) => p.text || '').join('\n'))
const PEOPLE = ['Priya Raman', 'Tom Becker', 'Ana Ruiz', 'Lee Park', 'Sam Ortiz', 'Jo Kim']
const DRAFT = { version: 1, title: 'Hiring pipeline', lanes: [{ id: 'applied', label: 'Applied' }, { id: 'screen', label: 'Phone screen' }, { id: 'interview', label: 'Interview', capacity: 3 }, { id: 'offer', label: 'Offer' }],
  cards: PEOPLE.map((label, i) => ({ id: `c${i}`, label, laneId: ['applied', 'applied', 'applied', 'screen', 'screen', 'interview'][i] })), rules: [{ kind: 'one-step' }] }
const program = (shareId, names) => `const slate = await slatebox.slates.get({ shareId: ${JSON.stringify(shareId)} })
const names = ${JSON.stringify(names)}, shapes = ['ellipse', 'roundedrectangle', 'diamond', 'roundedrectangle', 'ellipse', 'roundedrectangle']
return await slatebox.slates.applyOperations({ shareId: ${JSON.stringify(shareId)}, expectedRevision: slate.revision, plan: { message: 'Drew the first draft.', operations: [
  { kind: 'add_nodes', nodes: names.map((text, i) => ({ id: 'part-' + i, text, shape: shapes[i % shapes.length], x: 200 + (i % 3) * 320, y: 500 + Math.floor(i / 3) * 220, width: 200, height: 90 })) },
  ...names.slice(1).map((_, i) => ({ kind: 'connect_nodes', from: { ids: ['part-' + i] }, to: { ids: ['part-' + (i + 1)] } })) ] } })`
function answer(all, last, tools, forced, system) {
  const names = tools.map((t) => t.name)
  const pick = (name) => names.includes(name) && (!forced || forced === name)
  const drawing = /\bk12/i.test(all) ? ['K12 students app', 'K12 teacher app', 'Gradebook service', 'Assignments service', 'Student records', 'Parent app']
    : ['Pick the dates', 'Book the venue', 'Plan the sessions', 'Arrange travel', 'Send the invites', 'Hold the offsite']
  if (names.includes('propose_plan')) {
    // what a site read says about itself, as a model would repeat it
    const title = /Title:\s*([^\n]{3,120})/.exec(system)?.[1]?.trim() || ''
    const plan = () => ({ title: /hiring/i.test(all) ? 'Hiring pipeline' : 'First draft', blurb: 'What you said, in one place.', icon: tools.find((t) => t.name === 'propose_plan').parameters.properties.icon.enum[0], summary: 'What you said, in one place.',
      boards: [/hiring|standup/i.test(all) ? { kind: 'component', name: 'Hiring pipeline', brief: 'A hiring pipeline with lanes Applied, Phone screen, Interview holding three and Offer; cards are candidates and move one step at a time.', why: 'It shows where every candidate stands.' }
        : { kind: 'slate', name: 'The parts', brief: `Draw the parts and how they connect: ${drawing.join(', ')}.`, why: 'A drawing shows how the parts connect.' }] })
    if (forced === 'propose_plan' || !names.includes('ask')) return ['propose_plan', plan()]
    const turns = (last.match(/./s) ? all.match(/<question/gi) || [] : []).length
    if (pick('propose_plan') && (turns >= 1 && !title || turns >= 2)) return ['propose_plan', plan()]
    return ['ask', { question: title ? `${title}: who is it for?` : 'Who is this for?', suggestions: title ? ['New engineers', 'School leaders'] : ['My team', 'A client'] }]
  }
  if (names.includes('ask')) return ['ask', { question: 'Which one do you mean?', suggestions: [] }]
  if (names.includes('exec')) { const id = /"shareId":\s*"([A-Za-z0-9]+)"/.exec(last)?.[1] || /shareId "([A-Za-z0-9]+)"/.exec(system)?.[1]; return ['exec', { intent: 'Draw the first draft', code: program(id, drawing) }] }
  if (names.includes('propose_workshop_edits')) {
    const id = /measurable target/.test(last) ? 'builtin-goals-owners' : /design agency/.test(last) ? 'builtin-sales-pipeline' : /newsletter/.test(last) ? 'builtin-impact-effort' : null
    return ['propose_workshop_edits', id ? { reply: 'Here is an example that fits the board.', commands: EXAMPLE_FALLBACKS[id].commands ?? EXAMPLE_FALLBACKS[id] } : { reply: 'Say a little more about what to change.' }]
  }
  if (names.includes('propose_library_refinement')) return ['propose_library_refinement', { reply: 'A shorter line that says what the board does.', meta: { summary: 'Stand-up board: three columns, and Doing holds two at a time' } }]
  if (names.some((n) => /draft_/.test(n))) return [names.find((n) => /draft_/.test(n)), DRAFT]
  return [forced || names[0] || null, {}]
}
http.createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c }); req.on('end', () => setTimeout(() => {
    const json = (o, code = 200) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o))
    if (req.url.endsWith('/models')) return json({ data: [{ id: 'stand-in' }] })
    let b = {}; try { b = JSON.parse(raw) } catch {}
    const tools = (b.tools || []).map((t) => t.function)
    const system = (b.messages || []).filter((m) => m.role === 'system').map(text).join('\n')
    const rest = (b.messages || []).filter((m) => m.role !== 'system').map(text), all = rest.join('\n')
    const [name, args] = answer(all, rest.at(-1) || '', tools, b.tool_choice?.function?.name, system)
    if (LOG) appendFileSync(LOG, JSON.stringify({ method: req.method, url: req.url, at: new Date().toISOString(), body: b, answer: name }) + '\n')
    const message = name ? { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] } : { role: 'assistant', content: 'Fine.' }
    const finish_reason = name ? 'tool_calls' : 'stop', usage = { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200 }
    if (!b.stream) return json({ id: 'x', object: 'chat.completion', created: 1, model: 'stand-in', choices: [{ index: 0, message, finish_reason }], usage })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const delta = name ? { role: 'assistant', tool_calls: [{ index: 0, ...message.tool_calls[0] }] } : message
    for (const c of [{ delta, finish_reason: null }, { delta: {}, finish_reason }]) res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'stand-in', choices: [{ index: 0, ...c }], usage })}\n\n`)
    res.end('data: [DONE]\n\n')
  }, LATE))
}).listen(Number(process.argv[2]), '127.0.0.1')
