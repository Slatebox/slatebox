// Slatebox Live's docs (docs/live.md). Its self-hosted section follows the self-hosting kit's rule
// (scripts/selfhost-no-payments-docs.test.mjs, owner 2026-11-24 and 2026-11-26): no payments, no Pro,
// no prices, no meter, no balances, no allowance and no budget. Its Cloud section names the plans
// (Pro and Business) with no dollar figures: those stay on the pricing page. Every settings.live key
// config.mjs reads is documented, every listening preset, both AI control parts and the listen parts that
// follow Live's listening are named, the Zoom row of docs/integrations.md carries what Zoom listening
// registers, and the docs index links it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LIVE_DEFAULTS, STORED_KEYS } from '../enterprise/live/config.mjs'
import { PROVIDER_PRESETS } from '../web/app/server/ai-control/provider-presets.mjs'
import { LISTEN_SURFACES, surface } from '../web/app/server/ai-control/catalogue.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const DOC = read('docs/live.md')

// the section under a "## " heading, up to the next "## " heading
function section(text, heading) {
  const start = text.indexOf(`\n## ${heading}\n`)
  assert.ok(start >= 0, `docs/live.md has a "## ${heading}" section`)
  const rest = text.slice(start + heading.length + 5)
  const end = rest.search(/\n## /)
  return end < 0 ? rest : rest.slice(0, end)
}

// what selfhost-no-payments-docs.test.mjs refuses in the self-hosting kit, and more a Live page could say
const PAYMENTS = [
  [/stripe/i, 'Stripe'], [/\bmeter(ing|ed|s)?\b/i, 'the meter'], [/\btop(ped)?[- ]?ups?\b|\btop up\b/i, 'top-ups'],
  [/\bbalances?\b/i, 'balances'], [/\bprice[ _-]?ids?\b|\bprice_[A-Za-z0-9]/i, 'price IDs'], [/\bwebhooks?\b/i, 'webhooks'],
  [/Budget and Pro/i, 'the Budget and Pro admin page'], [/\b(pk|sk|rk)_(live|test)_/, 'payment keys'],
  [/\bSlatebox Pro\b|\bPro (credits|plan|account|seat)s?\b/, 'Slatebox Pro'], [/\bprices?\b|\bpricing\b/i, 'prices'],
  [/\bPro\b/, 'Pro'], [/\bBusiness\b/, 'Business'], [/\$\s?\d/, 'a dollar figure'], [/\ballowances?\b/i, 'allowances'],
  [/\bbudget\b/i, 'a budget'], [/\bpay(s|ing|ment|ments)?\b|\bpaid\b|\bbilling\b|\bcharged?\b|\bcredits?\b|\bsubscri/i, 'payments'],
  [/\bplans?\b/i, 'plans'], [/micro-?dollars?/i, 'money'],
]

test('the self-hosted section never mentions payments, plans, prices, the meter, allowances or a budget', () => {
  const selfHost = section(DOC, 'Self-hosted servers')
  const found = []
  selfHost.split('\n').forEach((line, index) => {
    for (const [pattern, what] of PAYMENTS) if (pattern.test(line)) found.push(`line ${index + 1} ${what}: ${line.trim().slice(0, 120)}`)
  })
  assert.deepEqual(found, [])
  // what a self-hoster configures: speech to text (all three), and the optional Zoom app
  for (const needed of ['deepgram-live', 'openai-transcribe', 'whisper-local', 'AI control › Services', '/integrations/zoom/events', '/zoom/panel', 'meeting:read:meeting_audio', 'meeting.rtms_started', 'meeting.rtms_stopped'])
    assert.ok(selfHost.includes(needed), `the self-hosted section names ${needed}`)
})

test('the Cloud section names Pro and Business and no dollar figures; no dollar figure anywhere in the page', () => {
  const cloud = section(DOC, 'Slatebox Cloud')
  assert.match(cloud, /\bSlatebox Pro\b/)
  assert.match(cloud, /\bSlatebox Business\b/)
  assert.match(cloud, /pricing page/)
  assert.match(cloud, /upgrade prompt/)
  assert.doesNotMatch(DOC, /\$\s?\d|\bUSD\b|\d+(\.\d+)?\s?(dollars|cents)\b/i)
  // the default allowances, said as hours, match config.mjs
  assert.ok(cloud.includes(`${LIVE_DEFAULTS.allowances.proMinutesPerMonth / 60} listening hours a month`))
  assert.ok(cloud.includes(`${LIVE_DEFAULTS.allowances.businessMinutesPerSeatPerMonth / 60} listening hours a month per seat`))
})

// every leaf of LIVE_DEFAULTS as a dotted key (zoom.rtms, limits.sessionMinutes, ...)
function leaves(object, prefix = '') {
  return Object.entries(object).flatMap(([key, value]) => (value && typeof value === 'object' ? leaves(value, `${prefix}${key}.`) : [`${prefix}${key}`]))
}

test('every settings.live key config.mjs reads is in the settings table, with its default', () => {
  const keys = leaves(LIVE_DEFAULTS)
  assert.ok(keys.length >= 18)
  const settings = section(DOC, 'Configuration')
  for (const key of keys) {
    const row = settings.split('\n').find((line) => line.startsWith(`| \`${key}\` |`))
    assert.ok(row, `docs/live.md documents settings.live ${key}`)
    const value = key.split('.').reduce((at, part) => at[part], LIVE_DEFAULTS)
    const shown = typeof value === 'string' ? `'${value}'` : String(value)
    assert.ok(row.includes(`\`${shown}\``), `${key}'s default ${shown} is in its row: ${row}`)
  }
  for (const key of STORED_KEYS) assert.ok(DOC.includes(`\`${key}\``), `what an administrator stores (${key}) is named`)
})

test('the AI control parts, every listening preset and the Deepgram fallback are documented', () => {
  // Live's own two parts, and every other listen part (walkthrough.listen): those follow call.listen when
  // unset, so binding Live's listening moves them too, and the page says so
  for (const id of ['call.listen', 'call.build', ...LISTEN_SURFACES.filter((id) => id !== 'call.listen')]) {
    assert.ok(DOC.includes(`\`${id}\``), `${id} is named`)
    assert.ok(DOC.includes(surface(id).title), `${id}'s title "${surface(id).title}" is said as AI control says it`)
  }
  const listening = Object.values(PROVIDER_PRESETS).filter((preset) => preset.models?.some((model) => model.capabilities?.listen))
  assert.ok(listening.length >= 3)
  for (const preset of listening) {
    assert.ok(DOC.includes(`\`${preset.id}\``), `preset ${preset.id}`)
    assert.ok(DOC.includes(`\`${preset.protocol}\``), `protocol ${preset.protocol}`)
    for (const model of preset.models) assert.ok(DOC.includes(`\`${model.model}\``), `model ${model.model}`)
  }
  assert.match(DOC, /Deepgram key\s+saved under \*\*AI control › Services\*\*/)
})

test('the privacy promises and every source are in the page', () => {
  const privacy = section(DOC, 'Privacy')
  for (const promise of [/Audio is never stored/, /30 days by default/, /can set 0/, /never uses a call to train models/, /No voiceprints and no emotion readouts/])
    assert.match(privacy, promise)
  for (const source of ['device', 'daily', 'zoom.rtms', 'zoom.after']) assert.ok(DOC.includes(`\`${source}\``), `source ${source}`)
  for (const words of ['Tell the room', 'Listen to a call', 'Undo last', 'Slatebox opt out', 'Slatebox stop', '/live/notice', '/live/ws', '/live/optout/<id>'])
    assert.ok(DOC.includes(words), words)
})

test('the copy says agent, not AI, in US spelling', () => {
  // prose only: code spans and paths name files and ids as they are (catalogue.mjs)
  const prose = DOC.replace(/`[^`]*`/g, '').replace(/\/admin\/ai\b/g, '')
  assert.deepEqual(prose.match(/\bAI\b(?! control)/g) || [], [], 'AI only as the name of AI control')
  assert.deepEqual(prose.match(/\b\w*(behaviour|colour|organis|recognis|catalogue|licence|cancelled|favour|honour|analys(e|ing)|centre|programme|travell)\w*\b/gi) || [], [])
})

test('the Zoom row of docs/integrations.md carries what Zoom listening registers', () => {
  const integrations = read('docs/integrations.md')
  const row = integrations.split('\n').find((line) => line.startsWith('| `zoom` |'))
  assert.ok(row)
  for (const needed of ['meeting:read:meeting_audio', 'meeting.rtms_started', 'meeting.rtms_stopped', '/integrations/zoom/events', '/zoom/panel', 'oauthApps.zoom.webhookSecret', 'Deauthorization', 'Surface', 'live.md'])
    assert.ok(row.includes(needed), `the Zoom row names ${needed}`)
})

test('the docs index and the enterprise README point at Slatebox Live', () => {
  assert.match(read('docs/README.md'), /\]\(live\.md\)/)
  const enterprise = read('enterprise/README.md')
  assert.match(enterprise, /\(\.\.\/docs\/live\.md\)/)
  for (const dir of ['`live/`', '`server/live/`', '`server/live/zoom/`', '`client/live/`', '`common/live/`']) assert.ok(enterprise.includes(dir), dir)
})
