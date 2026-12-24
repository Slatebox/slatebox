// What the configured model really draws: asks a Slatebox for the 24 descriptions in fixtures/drawings/descriptions.json
// through its own action (drawings.create, POST /api/v1/drawings), keeps every answer, refused ones too, and makes a sheet
// at 120 and at 480 px. It holds no model key: the server uses its own model, allowance and hourly limit.
//
//   SLATEBOX_TOKEN=<a token with slates:write> node scripts/drawing-eval.mjs --origin https://<test host> --out <folder>
//
// The server must be a test site (settings.public.env dev or test) with settings.shapes.answerTries: true; any other
// refuses with 403, because this asks for unchecked model text.
// The limit is 20 requests an hour for a person, so 24 stop part way: --wait keeps trying every 5 minutes, or run the
// same command again later. What is already answered in <folder> is not asked again. --sheet only remakes the sheets.
// <folder>/results.json: tries, problems, seconds, tokens in and out and cost for each (summary.json: the totals and a cost
// per usable drawing). failedShare and dollarsOnFailed are the requests that gave
// no drawing. Cost is the meter's own; attempts it absorbs after a provider or network fault are not in it. <folder>/answers/: the model's text, unchecked: do not open it in
// a browser. The sheets draw only what passed the checks; a refused one is a red card with the reason.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const argv = process.argv.slice(2)
const arg = (name) => { const at = argv.indexOf(`--${name}`); return at < 0 ? null : argv[at + 1] }
const origin = arg('origin')?.replace(/\/+$/, '')
const out = arg('out')
const token = process.env.SLATEBOX_TOKEN
const onlySheet = argv.includes('--sheet')
if (!out || (!onlySheet && (!origin || !token))) {
  console.error('Use: SLATEBOX_TOKEN=… node scripts/drawing-eval.mjs --origin <url> --out <folder> [--wait] [--sheet]')
  process.exit(2)
}
const asks = JSON.parse(readFileSync(new URL('./fixtures/drawings/descriptions.json', import.meta.url), 'utf8'))
mkdirSync(join(out, 'answers'), { recursive: true })
mkdirSync(join(out, 'svg'), { recursive: true })
const file = join(out, 'results.json')
const results = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const slug = (text, i) => `${String(i + 1).padStart(2, '0')}-${text.replace(/[^a-z]+/gi, '-').slice(0, 40)}`

// Tokens and cost of a description, its second try included. null where the provider or the price list does not say.
const sum = (tries, key) => (tries.every((t) => Number.isFinite(t.spent?.[key])) ? tries.reduce((n, t) => n + t.spent[key], 0) : null)
const spentOn = ({ tries, spentMicros }) => {
  const priced = tries.every((t) => t.spent?.priced !== false)
  // the meter's total for the request, its own retries included; without a meter, the tries added up
  const micros = Number.isFinite(spentMicros) ? spentMicros : sum(tries, 'costMicros')
  const wasted = sum(tries.filter((t) => !t.ok), 'costMicros')
  return {
    inputTokens: sum(tries, 'inputTokens'), outputTokens: sum(tries, 'outputTokens'), model: tries.find((t) => t.spent?.model)?.spent.model ?? null,
    dollars: priced && micros !== null ? micros / 1e6 : null, dollarsUnusableTries: priced && wasted !== null ? wasted / 1e6 : null,
  }
}

async function ask(describe) {
  const started = Date.now()
  const response = await fetch(`${origin}/api/v1/drawings`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ describe, tries: true }),
  })
  const body = await response.json().catch(() => null)
  return { status: response.status, seconds: Math.round((Date.now() - started) / 1000), body }
}

let stopped = ''
for (const [i, describe] of asks.entries()) {
  if (onlySheet || stopped) break
  if (results[describe]?.tries) continue
  let got
  for (;;) {
    got = await ask(describe).catch((error) => ({ status: 0, body: { error: { message: error.message } } }))
    if (got.status !== 429 || !argv.includes('--wait')) break
    console.log('The hourly limit is reached. Trying again in 5 minutes.')
    await sleep(300000)
  }
  const { status, seconds, body } = got
  const said = body?.error?.message ?? body?.message ?? ''
  if (status < 200 || status > 299 || !Array.isArray(body?.tries)) {
    // Not the model's doing (limit, allowance, network, sign-in): kept apart from refused drawings, and asked again next time.
    results[describe] = { failed: `${status} ${said || 'no tries in the answer'}` }
    console.log(`not asked  ${describe}: ${results[describe].failed}`)
    if ([401, 402, 403, 404, 429].includes(status)) stopped = said || String(status)
  } else {
    const name = slug(describe, i)
    for (const t of body.tries) writeFileSync(join(out, 'answers', `${name}.try${t.attempt}.txt`), t.answer)
    const drawn = body.candidates[0]
    if (drawn) writeFileSync(join(out, 'svg', `${name}.svg`), drawn.svg)
    results[describe] = { name, seconds, ok: Boolean(drawn), tries: body.tries.map(({ answer, ...t }) => t), ...spentOn(body) }
    console.log(`${drawn ? 'drawn  ' : 'refused'}  ${describe}: ${body.tries.length} tries, ${seconds} s, ${results[describe].inputTokens ?? '?'} tokens in, ${results[describe].outputTokens ?? '?'} out, ${results[describe].dollars === null ? 'no price' : `$${results[describe].dollars.toFixed(4)}`}`)
  }
  writeFileSync(file, JSON.stringify(results, null, 2))
}

const answered = asks.filter((a) => results[a]?.tries)
const first = answered.filter((a) => results[a].ok && results[a].tries.length === 1).length
const second = answered.filter((a) => results[a].ok && results[a].tries.length === 2).length
const summary = `${answered.length} of ${asks.length} answered: ${first} on the first try, ${second} on the second, ${answered.length - first - second} refused`
console.log(summary + (stopped ? `. Stopped: ${stopped}` : ''))

const middle = (key) => { const all = answered.map((a) => results[a][key]).filter(Number.isFinite).sort((a, b) => a - b); return all.length ? { known: all.length, median: all[Math.floor(all.length / 2)], most: all.at(-1), total: all.reduce((x, y) => x + y, 0) } : null }
const drew = first + second
// null when one of them has no known cost, rather than a total that leaves it out
const totalOf = (rows, key) => (rows.every((a) => Number.isFinite(results[a][key])) ? Number(rows.reduce((n, a) => n + results[a][key], 0).toFixed(6)) : null)
const costs = middle('dollars')
const table = { answered: answered.length, first, second, refused: answered.length - drew, seconds: middle('seconds'), inputTokens: middle('inputTokens'), outputTokens: middle('outputTokens'), dollars: costs,
  failedShare: answered.length ? Number(((answered.length - drew) / answered.length).toFixed(3)) : null,
  dollarsOnFailed: totalOf(answered.filter((a) => !results[a].ok), 'dollars'),
  // the first tries that could not be used, inside requests that did end in a drawing
  dollarsOnUnusableFirstTries: totalOf(answered.filter((a) => results[a].ok), 'dollarsUnusableTries'),
  dollarsPerUsableDrawing: costs && costs.known === answered.length && drew ? costs.total / drew : null }
writeFileSync(join(out, 'summary.json'), JSON.stringify(table, null, 2))
console.log(JSON.stringify(table, null, 2))

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const label = arg('label') || `Drawn by the model configured at ${origin || 'the server asked'}. ${summary}`
for (const [size, cols] of [[120, 8], [480, 4]]) {
  const pad = 16, foot = 40, top = 44, cell = size + 24
  const width = cols * (cell + pad) + pad
  const height = top + Math.ceil(asks.length / cols) * (cell + foot + pad) + pad
  const small = size < 200 ? 10 : 15
  const parts = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${top}"><text x="${pad}" y="29" font-family="Helvetica" font-size="17" font-weight="bold" fill="#222">${esc(label)}</text></svg>`), left: 0, top: 0 }]
  for (const [i, describe] of asks.entries()) {
    const r = results[describe]
    const left = pad + (i % cols) * (cell + pad), y = top + Math.floor(i / cols) * (cell + foot + pad)
    const state = !r?.tries ? 'not answered' : `${r.ok ? '' : 'REFUSED, '}${r.tries.length} ${r.tries.length === 1 ? 'try' : 'tries'}`
    const why = r?.tries && !r.ok ? r.tries.at(-1).problems.map((p) => p.message).join(' ') : ''
    const note = r?.note ?? state
    parts.push({ left, top: y, input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${cell + foot}"><rect width="${cell}" height="${cell + foot}" rx="10" fill="${r?.tries && !r.ok ? '#fbd9d3' : r?.name ? '#fff' : '#ddd'}"/><text x="8" y="${cell + 12}" font-family="Helvetica" font-size="${small}" fill="#333">${esc(describe.slice(0, size < 200 ? 28 : 60))}</text><text x="8" y="${cell + 30}" font-family="Helvetica" font-size="${small}" fill="#777">${esc(note)}</text><text x="8" y="${cell / 2}" font-family="Helvetica" font-size="${small}" fill="#a33">${esc(why.slice(0, size < 200 ? 26 : 62))}</text></svg>`) })
    if (r?.name && r.ok) {
      const picture = await sharp(readFileSync(join(out, 'svg', `${r.name}.svg`)), { density: 144 }).resize(size, size, { fit: 'contain', background: '#0000' }).png().toBuffer()
      parts.push({ input: picture, left: left + 12, top: y + 8 })
    }
  }
  const sheet = join(out, `sheet-${size}.png`)
  await sharp({ create: { width, height, channels: 3, background: '#efece6' } }).composite(parts).png().toFile(sheet)
  console.log(sheet)
}
