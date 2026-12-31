// A stand-in for Slatebox's model in a local walk of "What should we make?" and the talk about a design (make-walk.spec.mjs):
// an OpenAI-compatible endpoint that answers what the design steps, a drawing and a change to a page ask, the same way every
// time, from the request alone. Every drawing here was drawn for this file. Point a local settings file at it:
//   ai.connections.standin = { type: 'openai-compatible', baseUrl: 'http://127.0.0.1:<port>/v1', model: 'stand-in',
//   capabilities: ['tools', 'vision'] }, ai.use.default = 'standin'
//   node scripts/make-walk-model.mjs <port> [log file]
import http from 'node:http'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { answers, readRequest, standIn } from './design-steps-model.mjs'

const place = (n, left, top, width, height, align = 'left') => ({ n, left, top, width, height, align, on: 'page' })
const idea = (move, more) => ({ move, idea: 'One sentence.', picture: '', touch: '', empty: 'the middle', type: 'soft-serif', art: { left: 0, top: 0, width: 100, height: 100, off: [] }, ...more })
const r = Math.round

// ---- three for a wedding in an orchard ---------------------------------------------------------------------------------
const chair = (x, y, s, turn) => `<g transform="translate(${r(x)} ${r(y)}) scale(${turn ? -s : s} ${s})"><path d="M0 0L6 -62H13L10 -30H42L46 0H40L36 -23H9L6 0Z" fill="words"/><path d="M8 -58H13L11 -34H7Z" fill="words-dark"/></g>`
const DRAWINGS = {
  // one tree, very large, two chairs under it
  tree: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>Two chairs under an apple tree</title>
<g id="back"><path d="M-20 ${r(h * 0.66)}Q${r(w * 0.5)} ${r(h * 0.6)} ${w + 20} ${r(h * 0.665)}V${h + 20}H-20Z" fill="second"/></g>
<g id="main"><path d="M${r(w * 0.455)} ${r(h * 0.65)}C${r(w * 0.46)} ${r(h * 0.55)} ${r(w * 0.44)} ${r(h * 0.47)} ${r(w * 0.33)} ${r(h * 0.38)}L${r(w * 0.37)} ${r(h * 0.36)}Q${r(w * 0.47)} ${r(h * 0.43)} ${r(w * 0.49)} ${r(h * 0.44)}Q${r(w * 0.53)} ${r(h * 0.41)} ${r(w * 0.63)} ${r(h * 0.36)}L${r(w * 0.66)} ${r(h * 0.38)}C${r(w * 0.56)} ${r(h * 0.47)} ${r(w * 0.55)} ${r(h * 0.55)} ${r(w * 0.565)} ${r(h * 0.65)}Z" fill="words-dark"/>
<path d="M${r(-w * 0.05)} ${r(h * 0.3)}C${r(-w * 0.08)} ${r(h * 0.12)} ${r(w * 0.08)} ${r(h * 0.02)} ${r(w * 0.22)} ${r(h * 0.05)}C${r(w * 0.3)} ${r(-h * 0.06)} ${r(w * 0.62)} ${r(-h * 0.07)} ${r(w * 0.72)} ${r(h * 0.04)}C${r(w * 0.94)} ${r(h * 0.01)} ${r(w * 1.1)} ${r(h * 0.13)} ${r(w * 1.04)} ${r(h * 0.29)}C${r(w * 1.02)} ${r(h * 0.42)} ${r(w * 0.8)} ${r(h * 0.46)} ${r(w * 0.68)} ${r(h * 0.42)}C${r(w * 0.58)} ${r(h * 0.48)} ${r(w * 0.4)} ${r(h * 0.48)} ${r(w * 0.32)} ${r(h * 0.42)}C${r(w * 0.18)} ${r(h * 0.47)} ${r(-w * 0.03)} ${r(h * 0.42)} ${r(-w * 0.05)} ${r(h * 0.3)}Z" fill="main"/>
<path d="M${r(w * 0.03)} ${r(h * 0.22)}C${r(w * 0.05)} ${r(h * 0.1)} ${r(w * 0.2)} ${r(h * 0.08)} ${r(w * 0.28)} ${r(h * 0.11)}C${r(w * 0.22)} ${r(h * 0.13)} ${r(w * 0.12)} ${r(h * 0.16)} ${r(w * 0.03)} ${r(h * 0.22)}Z" fill="main-light"/><path d="M${r(w * 0.42)} ${r(h * 0.12)}C${r(w * 0.5)} ${r(h * 0.04)} ${r(w * 0.63)} ${r(h * 0.05)} ${r(w * 0.68)} ${r(h * 0.1)}C${r(w * 0.6)} ${r(h * 0.09)} ${r(w * 0.5)} ${r(h * 0.1)} ${r(w * 0.42)} ${r(h * 0.12)}Z" fill="main-light"/>
<path d="M${r(w * 0.68)} ${r(h * 0.42)}C${r(w * 0.8)} ${r(h * 0.46)} ${r(w * 1.02)} ${r(h * 0.42)} ${r(w * 1.04)} ${r(h * 0.29)}C${r(w * 0.98)} ${r(h * 0.35)} ${r(w * 0.84)} ${r(h * 0.4)} ${r(w * 0.68)} ${r(h * 0.42)}Z" fill="main-dark"/></g>
<g id="small">${[[0.16, 0.28], [0.3, 0.2], [0.47, 0.3], [0.57, 0.17], [0.72, 0.28], [0.86, 0.17], [0.38, 0.36], [0.9, 0.33], [0.1, 0.36]].map(([x, y]) => `<circle cx="${r(w * x)}" cy="${r(h * y)}" r="${r(w * 0.028)}" fill="loud"/>`).join('')}${chair(w * 0.17, h * 0.7, (w / 480) * 1.45, false)}${chair(w * 0.84, h * 0.7, (w / 480) * 1.45, true)}</g></svg>`,
  // the whole orchard from above, in rows, one tree in blossom
  rows: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>An orchard from above, one tree in blossom</title>
<g id="main"><g repeat="6 5" step="${r(w * 0.19)} ${r(h * 0.125)}"><circle cx="${r(w * 0.035)}" cy="${r(h * 0.05)}" r="${r(w * 0.07)}" fill="main"/><path d="M${r(w * -0.02)} ${r(h * 0.045)}A${r(w * 0.058)} ${r(w * 0.058)} 0 0 1 ${r(w * 0.05)} ${r(h * 0.012)}A${r(w * 0.09)} ${r(w * 0.09)} 0 0 0 ${r(w * -0.02)} ${r(h * 0.045)}Z" fill="main-light"/></g></g>
<g id="small"><circle cx="${r(w * 0.605)}" cy="${r(h * 0.3)}" r="${r(w * 0.074)}" fill="loud"/><g repeat="6" turn="60" about="${r(w * 0.605)} ${r(h * 0.3)}"><circle cx="${r(w * 0.605)}" cy="${r(h * 0.272)}" r="${r(w * 0.021)}" fill="page"/></g></g></svg>`,
  // anything else: a sun over two hills, and a row of round tags
  hills: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>A sun behind two hills</title><g id="back"><circle cx="${r(w * 0.7)}" cy="${r(h * 0.5)}" r="${r(w * 0.24)}" fill="loud"/></g>
<g id="main"><path d="M-20 ${r(h * 0.62)}C${r(w * 0.2)} ${r(h * 0.46)} ${r(w * 0.4)} ${r(h * 0.5)} ${r(w * 0.62)} ${r(h * 0.64)}V${h + 20}H-20Z" fill="main"/><path d="M${r(w * 0.3)} ${h + 20}C${r(w * 0.5)} ${r(h * 0.62)} ${r(w * 0.8)} ${r(h * 0.54)} ${w + 20} ${r(h * 0.58)}V${h + 20}Z" fill="main-dark"/></g></svg>`,
  tags: (w, h) => `<svg viewBox="0 0 ${w} ${h}"><title>Rows of round tags, one of them bright</title><g id="main"><g repeat="4 3" step="${r(w * 0.25)} ${r(h * 0.14)}"><circle cx="${r(w * 0.125)}" cy="${r(h * 0.42)}" r="${r(w * 0.09)}" fill="main"/><circle cx="${r(w * 0.125)}" cy="${r(h * 0.42)}" r="${r(w * 0.035)}" fill="main-light"/></g></g><g id="small"><circle cx="${r(w * 0.625)}" cy="${r(h * 0.56)}" r="${r(w * 0.09)}" fill="loud"/></g></svg>`,
}
const word = (n, text, level, by = 'them') => ({ n, text, by, level })
const WEDDING = {
  words: (names, day, where) => [word(1, names, 'headline'), word(2, 'are getting married', 'small', 'ours'), word(3, day, 'second'), ...(where ? [word(4, where, 'small')] : [])],
  ideas: [
    idea('type', { type: 'fat-serif', colors: { page: '#b8432f', words: '#fff1dc', main: '#f2b84b', second: '#7d2418', loud: '#f2b84b' }, places: [place(1, 8, 7, 84, 52), place(2, 8, 62, 70, 5), place(3, 8, 80, 60, 7), place(4, 8, 88, 60, 5)] }),
    idea('close', { idea: 'One tree covers them both, and it runs off three sides.', picture: 'an apple tree so large that its crown runs off the top, two empty chairs under it', touch: 'the names stand on the grass', type: 'soft-serif', colors: { page: '#f3d9b8', words: '#3b2417', main: '#4f7a45', second: '#d79a4e', loud: '#c8372d' }, art: { left: -5, top: -5, width: 110, height: 75, off: ['left', 'top', 'right'] }, places: [place(1, 8, 73, 84, 11), place(2, 8, 85, 50, 4), place(3, 8, 90, 45, 4), place(4, 56, 90, 36, 4, 'right')] }),
    idea('many', { idea: 'The orchard from above, and one tree is in blossom.', picture: 'an orchard in rows, seen from above, one tree in blossom', touch: 'the names stand under the last row', type: 'book', colors: { page: '#dfe6cf', words: '#1f3b2a', main: '#5d8a5a', second: '#a9c08d', loud: '#e58e7b' }, art: { left: 0, top: 0, width: 100, height: 62, off: ['left', 'right', 'top'] }, places: [place(1, 8, 66, 84, 14), place(2, 8, 81, 60, 4), place(3, 8, 88, 45, 4), place(4, 56, 88, 36, 4, 'right')] }),
  ],
}
const PLAIN = [
  idea('type', { type: 'poster', colors: { page: '#f5cf2f', words: '#1d1a14', main: '#c8372d', second: '#1d1a14', loud: '#c8372d' } }),
  idea('close', { picture: 'a sun behind two hills', touch: 'the headline is in the sky', type: 'fat-serif', colors: { page: '#1f5f63', words: '#fbeed2', main: '#0f3b40', second: '#0f3b40', loud: '#f2a33a' }, art: { left: -5, top: 40, width: 110, height: 65, off: ['left', 'right', 'bottom'] } }),
  idea('many', { picture: 'rows of round tags, one of them bright', touch: 'the headline is above them', type: 'exact', colors: { page: '#f1e4f0', words: '#3a1f4d', main: '#a77bc0', second: '#c9a8d8', loud: '#f0663f' }, art: { left: 0, top: 34, width: 100, height: 44, off: [] } }),
]
const layout = (n, move) => (move === 'many' ? [place(1, 7, 6, 86, 22), ...Array.from({ length: n - 1 }, (_, i) => place(i + 2, 7, 82 + i * 5, 80, 4))]
  : move === 'close' ? [place(1, 7, 6, 86, 26), ...Array.from({ length: n - 1 }, (_, i) => place(i + 2, 7, 80 + i * 5, 80, 4))]
  : [place(1, 7, 6, 86, 48), ...Array.from({ length: n - 1 }, (_, i) => place(i + 2, 7, 62 + i * 8, 80, 6))])

/** The words of a request, cut into pieces, and the ideas for them. */
export function ideasFor(request) {
  if (/record swap/i.test(request)) return { words: answers.WORDS.swap, ideas: answers.IDEAS.swap }
  const quoted = [...request.matchAll(/[“"]([^”"]{1,80})[”"]/g)].map(([, text]) => text)
  if (/wedding|marr/i.test(request) && !quoted.length) {
    const names = /(\p{Lu}\p{L}+ and \p{Lu}\p{L}+)/u.exec(request)?.[1], day = /((?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2})/.exec(request)?.[1], where = /((?:in|at) the [\p{L} ]+)/iu.exec(request)?.[1]
    if (names && day) return { words: WEDDING.words(names, day, where && where[0].toUpperCase() + where.slice(1)), ideas: WEDDING.ideas }
  }
  const about = request.replace(/^\W*(?:please )?(?:make|create|design|draw)?\s*(?:me |us )?(?:an? |the )?[\p{L}-]+(?: [\p{L}-]+)?(?:,[^:]*?)? (?:for|that says|of|about)\s+/iu, '')
  const pieces = (quoted.length ? quoted : about.split(/[,;:.\n]+/)).map((text) => text.trim()).filter(Boolean).slice(0, 5)
  const words = (pieces.length ? pieces : ['Open to all']).map((text, i) => word(i + 1, text[0].toUpperCase() + text.slice(1, 60), i ? (i === 1 ? 'second' : 'small') : 'headline'))
  return { words, ideas: PLAIN.map((one) => ({ ...one, places: layout(words.length, one.move) })) }
}

// ---- one drawing, asked for by name ---------------------------------------------------------------------------------------
const CHAIRS = '<svg viewBox="0 0 240 180" xmlns="http://www.w3.org/2000/svg"><title>Two chairs</title><g fill="#3b2417"><path d="M20 160L30 34H46L40 96H100L108 160H96L89 110H39L32 160Z"/><path d="M220 160L210 34H194L200 96H140L132 160H144L151 110H201L208 160Z"/></g><path d="M34 44H44L40 88H30Z" fill="#6d4a33"/><path d="M206 44H196L200 88H210Z" fill="#6d4a33"/><ellipse cx="120" cy="166" rx="112" ry="6" fill="#d79a4e"/></svg>'
const SIMPLE = '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><title>A small tree</title><circle cx="100" cy="86" r="66" fill="#4f7a45"/><path d="M92 190V120H108V190Z" fill="#6d4a33"/><circle cx="74" cy="72" r="9" fill="#c8372d"/><circle cx="118" cy="58" r="9" fill="#c8372d"/><circle cx="122" cy="102" r="9" fill="#c8372d"/></svg>'

// ---- the answers -------------------------------------------------------------------------------------------------------
const steps = standIn('swap')
const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n'))
/** An OpenAI chat request as the design steps built it. */
const requestOf = (body) => ({
  system: (body.messages ?? []).filter(({ role }) => role === 'system').map(({ content }) => textOf(content)).join('\n'),
  function_call: body.tools?.length ? { name: body.tool_choice?.function?.name ?? body.tools[0].function.name } : undefined,
  prompts: (body.messages ?? []).filter(({ role }) => role !== 'system').map(({ role, content }) => ({ role, content: (Array.isArray(content) ? content : [{ type: 'text', text: String(content ?? '') }]).map((part) => (part.type === 'image_url' ? { type: 'image', source: { data: String(part.image_url?.url ?? part.image_url ?? '').replace(/^data:[^,]*,/, '') } } : { type: 'text', text: part.text ?? '' })) })),
})
const NEW_WORDS = [['Short', (text) => text.replace(/^(?:at |in )?the /i, '').split(/[,.]/)[0].replace(/^./, (one) => one.toUpperCase())], ['Warm', (text) => `${text}, with love`], ['Plain', (text) => text.replace(/^are getting married$/i, 'say yes').replace(/^the orchard$/i, 'In the orchard')]]

// A newsletter as an agent writes it, with two things in it that nobody said: how the hill looks, and a thank-you. The second reading
// (design_check) finds them, and they leave the page.
const NEWS = {
  occasion: 'day',
  words: {
    name: '', from: '', issue: '', reach: '', reach2: '', facts: [], ask: '',
    lead: { kicker: '', title: 'January sledding tournament', body: 'The January sledding tournament is coming up. The hill is smooth and white. Bring a sled, and bring a friend.' },
    stories: [
      { title: 'Take a turn', body: 'Wait for your turn, and cheer for the next one down.', thing: 'mitten' },
      { title: 'Thank you, friends', body: 'Thank you to all who help on the hill, who push, watch, and cheer each rider on.', thing: 'heart' },
    ],
    dates: [],
  },
  thing: 'hills', lang: 'en', choices: [{ template: 'news/hillside', scene: 'slope' }, { template: 'news/parish-press', scene: 'snow' }, { template: 'news/cut-paper', scene: 'winter' }],
}
const INVENTED = /smooth and white|thank you/i
export async function answerFor(body) {
  const request = requestOf(body), info = readRequest(request), user = info.text, tool = info.tool
  if (tool === 'design_ideas') {
    const asked = info.known?.request ?? /"request":\s*"((?:[^"\\]|\\.)*)"/.exec(user)?.[1] ?? user
    return { tool, args: { question: '', ...ideasFor(asked) } }
  }
  // the words of a finished page (server/design/ready): a newsletter's are here; any other kind is made by code alone
  if (tool === 'design_fill') return /newsletter/i.test(user) ? { tool, args: NEWS } : { text: 'The stand-in writes newsletters only.' }
  // (the facts it is asked about stand behind the lines, and here every one is the page's own)
  const [sentences, facts = ''] = user.split(/"facts":\s*\[/)
  if (tool === 'design_check') return { tool, args: { facts: [...facts.matchAll(/"n":\s*(\d+)[^{}]*?"text":\s*"((?:[^"\\]|\\.)*)"/g)].map(([, n, from]) => ({ n: Number(n), from, of: 'page' })), lines: [...sentences.matchAll(/"n":\s*(\d+)[^{}]*?"(?:text|line|sentence)":\s*"((?:[^"\\]|\\.)*)"/g)].map(([, n, text]) => ({ n: Number(n), says: INVENTED.test(text) ? 'something nobody said' : '', sort: INVENTED.test(text) ? 'new' : 'anybody' })) } }
  if (tool?.startsWith('design_')) {
    const { toolCall } = await steps.ask(tool, request)
    return { tool, args: toolCall.arguments }
  }
  const design = (body.tools ?? []).find((one) => one.function?.parameters?.properties?.designAction)
  if (design) {
    const ids = design.function.parameters.properties.designAction.properties.id.enum
    if (ids.length === 1 && ids[0] === 'rewrite') {
      const chosen = [...user.matchAll(/"id":\s*"([^"]+)"[^{}]*?"text":\s*"((?:[^"\\]|\\.)*)"/g)].map(([, id, text]) => ({ id, text: JSON.parse(`"${text}"`) }))
      const target = /"ids":\s*\["([^"]+)"/.exec(user)?.[1]
      const words = chosen.filter(({ id }) => !target || id === target).slice(0, 1)
      return { tool: design.function.name, args: { message: 'Three ways to say it.', code: 'return null', designAction: { id: 'rewrite', target: words.map(({ id }) => id), input: { how: 'shorter', takes: NEW_WORDS.map(([name, say]) => ({ name, words: words.map(({ id, text }) => ({ id, text: say(text) })) })) } } } }
    }
  }
  if (!tool && info.known?.viewBox) {
    const [, , w, h] = info.known.viewBox.split(' ').map(Number), about = String(info.known.picture)
    const own = /apple tree/.test(about) ? 'tree' : /orchard in rows/.test(about) ? 'rows' : /two hills/.test(about) ? 'hills' : /round tags/.test(about) ? 'tags' : null
    if (own) return { text: `Here it is.\n\`\`\`svg\n${DRAWINGS[own](w, h)}\n\`\`\`` }
    const { message } = await steps.ask('draw', request)
    return { text: message.content }
  }
  if (/svg/i.test(request.system)) {
    const svg = /chair/i.test(user) ? CHAIRS : SIMPLE, title = /chair/i.test(user) ? 'Two chairs' : 'A small tree'
    return tool ? { tool, args: { title, svg, drawings: [{ title, svg }] } } : { text: `\`\`\`svg\n${svg}\n\`\`\`` }
  }
  return { text: 'The stand-in has no answer for that.' , unknown: true }
}

export function startModel({ port = 0, log = null } = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.method === 'GET') return send({ object: 'list', data: [{ id: 'stand-in', object: 'model' }] })
    let raw = ''
    for await (const chunk of req) raw += chunk
    let body = {}, out
    try { body = JSON.parse(raw); out = await answerFor(body) } catch (error) { out = { text: `The stand-in could not: ${error.message}`, unknown: true } }
    if (log) appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), tools: (body.tools ?? []).map((one) => one.function?.name), answered: out.tool ?? 'text', ...(out.unknown && { unknown: raw.slice(0, 20000), said: out.text }) })}\n`)
    return send({ id: 'stand-in', object: 'chat.completion', created: 1, model: body.model ?? 'stand-in', usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
      choices: [{ index: 0, finish_reason: out.tool ? 'tool_calls' : 'stop', message: out.tool ? { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: out.tool, arguments: JSON.stringify(out.args) } }] } : { role: 'assistant', content: out.text } }] })
  })
  return new Promise((resolve) => { server.listen(port, '127.0.0.1', () => resolve(server)) })
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const server = await startModel({ port: Number(process.argv[2]) || 0, log: process.argv[3] ?? null })
  console.log(`stand-in model on ${server.address().port}`)
}
