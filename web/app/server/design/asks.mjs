// Every request the design steps send, built in one place: its instructions (AI control's published text), what goes
// with them as data, its pictures, and the strict answer each asks for. steps.mjs sends them; the test runs in AI
// control (fixtures/design.mjs) build the same ones. Pure.
import { promptText } from '../ai-control/prompts/index.mjs'
import { DRAW_TASKS } from '../ai-control/prompts/design.mjs'
import { toolArgs } from '../infographics/answer.mjs'
import { textOf } from '../ai-control/fixtures/answer.mjs'
import { IDEA_SCHEMA, ideaRequest } from './idea.mjs'

const string = { type: 'string' }
const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const side = { type: 'string', enum: ['A', 'B'] }

export const TOOLS = Object.freeze({
  idea: { name: 'design_ideas', parameters: IDEA_SCHEMA },
  seen: { name: 'design_seen', parameters: object({ first: string, next: string, drawn: string, known: { type: 'string', enum: ['anyone', 'some', 'nobody', 'nothing'] }, wrong: string, purpose: string, hard: string, broken: string }) },
  judge: { name: 'design_judge', parameters: object({ what: string, fits: { type: 'string', enum: ['yes', 'no'] }, cut: string, crossed: string, unreadable: string, readBack: string, hang: { type: 'string', enum: ['yes', 'nearly', 'no'] }, why: string }) },
  same: { name: 'design_same', parameters: object({ same: { type: 'string', enum: ['yes', 'no'] } }) },
  pick: { name: 'design_pick', parameters: object({ a_notice: string, a_weakest: string, b_notice: string, b_weakest: string, stops: side, made: side, better: side, ready: { type: 'boolean' } }) },
  repairs: {
    name: 'design_repairs',
    parameters: object({ seen: { type: 'string', description: 'what is weakest, in one sentence' }, repairs: {
      type: 'array', description: 'the most useful first; none to three',
      items: object({ part: string, do: { type: 'string', enum: ['larger', 'smaller', 'move', 'closer', 'apart', 'recolor', 'remove', 'redraw'] }, how: string, why: string }),
    } }),
  },
})

const text = (value) => ({ type: 'text', text: value })
export const image = (png, mediaType = 'image/png') => ({ type: 'image', source: { type: 'base64', media_type: mediaType, data: Buffer.isBuffer(png) || png instanceof Uint8Array ? Buffer.from(png).toString('base64') : png } })
const user = (...content) => ({ role: 'user', content })
const strict = (tool, render) => ({
  functions: [{ ...tool, description: render(`tool.${tool.name}`) }], function_call: { name: tool.name },
  responseFormat: { type: 'json_schema', json_schema: { name: tool.name, strict: true, schema: tool.parameters } },
  allowPlainText: true, sdkChat: true, capAnswer: true,
})
const json = (value) => JSON.stringify(value)

/** The words and the ideas. retry: { answer, problems }; again: why a fresh start. examples: examplesFor's. */
export function askIdeas({ design, count, ownLine, recent, examples = [], retry = null, again = null, maxTokens }, render = promptText) {
  const prompts = [user(...examples.map((each) => image(each.picture.base64, each.picture.mediaType)), text(render('design.idea.request', { request: json(ideaRequest(design, { count, ownLine, recent, examples })) })), ...(again ? [text(render('design.idea.again', { seen: json(again) }))] : []))]
  if (retry) prompts.push({ role: 'assistant', content: [text(retry.answer)] }, user(text(render('design.idea.retry', { problems: retry.problems.join('; ') }))))
  return { system: render('design.idea'), prompts, ...strict(TOOLS.idea, render), maxTokens }
}

const hundredths = (box) => box.map(Math.round)
/** What the drawing step knows of a page: numbers in the page's own px, and the idea in the idea step's words. */
export function pageKnown(made, idea, design) {
  const { width, height } = design.page
  const art = idea.art
  return {
    viewBox: `0 0 ${width} ${height}`, idea: idea.idea, picture: idea.picture, touch: idea.touch, leaveEmpty: idea.empty,
    artBox: hundredths([(art.left / 100) * width, (art.top / 100) * height, (art.width / 100) * width, (art.height / 100) * height]), runsOff: idea.art.off,
    wordBoxes: made.set.items.map(({ n, ink, on }) => ({ n, box: hundredths([ink.x, ink.y, ink.w, ink.h]), on: on === 'main' ? 'on the main thing' : 'on the page' })),
    colors: made.colors,
  }
}

/** One drawing. task: rough, main or rest; or redraw: { group, repair }. rough: the svg it keeps to. retry: { problem }. */
export function askDrawing({ made, idea, design, known = pageKnown(made, idea, design), png = null, task = 'rough', rough = null, redraw = null, retry = null, maxTokens }, render = promptText) {
  const parts = [...(png ? [image(png)] : []), text(render('design.draw.request', { page: json(known) }))]
  if (rough) parts.push(text(`${redraw ? 'The drawing now' : 'The rough'}:\n${rough}`))
  if (redraw) parts.push(text(render('design.draw.redraw', redraw)))
  if (retry) parts.push(text(render('design.draw.retry', { problem: retry.problem })))
  return { system: render('design.draw', { task: redraw ? DRAW_TASKS.main.replace(/^.*?finished\. /, '') : DRAW_TASKS[task] }), prompts: [user(...parts)], functions: [], allowPlainText: true, sdkChat: true, capAnswer: true, maxTokens }
}

/** One picture, and nothing said about it. */
export const askStranger = ({ png, maxTokens }, render = promptText) => ({ system: render('design.stranger'), prompts: [user(image(png))], ...strict(TOOLS.seen, render), maxTokens })
/** One picture beside what was asked for: whether it can be used as it is. */
export const askJudge = ({ png, design, maxTokens }, render = promptText) => ({ system: render('design.judge'), prompts: [user(text(render('design.look.request', { known: json({ request: design.words, kind: design.label }) })), image(png))], ...strict(TOOLS.judge, render), maxTokens })
/** Whether what a stranger saw is what was to be drawn: two short descriptions, no picture. */
export const askSame = ({ meant, seen, maxTokens }, render = promptText) => ({ system: render('design.same'), prompts: [user(text(render('design.look.request', { known: json({ meant, seen }) })))], ...strict(TOOLS.same, render), maxTokens })
/** Two pictures and the request. */
export const askPick = ({ a, b, design, maxTokens }, render = promptText) => ({
  system: render('design.pick'), prompts: [user(text(render('design.look.request', { known: json({ request: design.words, kind: design.label }) })), image(a), image(b))], ...strict(TOOLS.pick, render), maxTokens,
})
/** The whole page, its drawing larger, and what is known to be wrong. */
export const askRepairs = ({ png, close = null, design, known, maxTokens }, render = promptText) => ({
  system: render('design.repair'), prompts: [user(text(render('design.look.request', { known: json({ request: design.words, kind: design.label, ...known }) })), image(png), ...(close ? [image(close)] : []))], ...strict(TOOLS.repairs, render), maxTokens,
})

// ---- reading the answers ---------------------------------------------------------------------------------------------

/** The text of an answer, for a drawing or to send back with a retry. */
export const said = (response) => {
  const own = textOf(response)
  if (own) return own
  const args = response?.toolCall?.arguments
  return typeof args === 'string' ? args : args ? JSON.stringify(args) : ''
}
export const readIdeas = (response) => toolArgs(response, 'words') ?? toolArgs(response, 'question')

const short = (value, most = 200) => String(value ?? '').replace(/[\s<>{}]+/g, ' ').trim().slice(0, most)
export function readSeen(response) {
  const args = toolArgs(response, 'first')
  return args && Object.fromEntries(['first', 'next', 'drawn', 'known', 'wrong', 'purpose', 'hard', 'broken'].map((key) => [key, short(args[key])]))
}
export function readJudge(response) {
  const args = toolArgs(response, 'hang')
  if (!args || !['yes', 'nearly', 'no'].includes(args.hang)) return null
  return { fits: args.fits !== 'no', hang: args.hang, ...Object.fromEntries(['what', 'cut', 'crossed', 'unreadable', 'readBack', 'why'].map((key) => [key, short(args[key])])) }
}
/** true, false, or null when there is no answer to read. */
export function readSame(response) {
  const same = toolArgs(response, 'same')?.same
  return same === 'yes' ? true : same === 'no' ? false : null
}
export function readPick(response) {
  const args = toolArgs(response, 'better')
  if (!args || !['A', 'B'].includes(args.better)) return null
  return { better: args.better, ready: args.ready === true, weakest: short(args.better === 'A' ? args.a_weakest : args.b_weakest) }
}
export function readRepairs(response) {
  const args = toolArgs(response, 'repairs')
  if (!args || !Array.isArray(args.repairs)) return null
  const verbs = TOOLS.repairs.parameters.properties.repairs.items.properties.do.enum
  return args.repairs.filter((each) => each && verbs.includes(each.do)).slice(0, 3).map((each) => ({ part: short(each.part, 20).toLowerCase().replace(/^(?:word|words|piece|part|group)\s*#?/, '').trim(), do: each.do, how: short(each.how, 240), why: short(each.why, 240) }))
}
