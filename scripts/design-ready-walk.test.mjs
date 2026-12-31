// What the walk of the finished pages stands on (design-ready.spec.mjs, design-ready-kept.spec.mjs), looked at without a browser: with the
// stand-in agent every kind gives three pages to choose from, and what that agent makes up of its own leaves a newsletter.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { designBrief } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { IN_USE } from '../web/app/server/design/ready/in-use.mjs'
import { readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { ASKED } from './fixtures/design-ready/asked.mjs'
import { answerFor } from './make-walk-model.mjs'

const NOW = new Date('2026-12-26T18:00:00Z'), text = (content) => (typeof content === 'string' ? content : content.map((part) => part.text ?? '').join('\n'))
async function made(words, then = null) {
  const kind = readyAsk(words, { open: true }), design = designContext(kind, then ? designBrief([words, then], kind) : words, { nodes: [] }, NOW), shown = [], asked = []
  const ask = async (step, { system, prompts, functions }) => {
    asked.push(functions[0].name)
    const out = await answerFor({ messages: [{ role: 'system', content: system }, ...prompts.map(({ role, content }) => ({ role, content: text(content) }))], tools: functions.map((one) => ({ type: 'function', function: one })), tool_choice: { function: { name: functions[0].name } } })
    const usage = { inputTokens: 100, outputTokens: 100 }
    return out.tool ? { toolCall: { name: out.tool, arguments: out.args }, usage } : { message: { content: out.text }, usage }
  }
  await makeReady({ ask, picture: pictureOf, pixels: pixelsOf, publish: async (version) => { shown.push(version) }, choose: async () => null },
    { design, anyKind: true, config: designConfig({ design: {} }), routes: { idea: { own: false, price: null, sees: true } }, served: servedBy(design), now: NOW })
  return { shown, asked, said: shown.map(({ notes }) => notes.map((note) => note.text ?? '').join(' ').replace(/\s+/g, ' ')) }
}
for (const [kind, words] of Object.entries(ASKED)) if (IN_USE[kind]) test(`${kind}: three pages to choose from`, { timeout: 60_000 }, async () => {
  const { shown } = await made(words)
  assert.equal(shown.length, 3, words)
})
test('a newsletter for a church, then what it is about: their event is on it, and nothing the agent made up', { timeout: 60_000 }, async () => {
  const { shown, said, asked } = await made('a newsletter for my church', 'the january sledding tournament')
  assert.equal(shown.length, 3)
  assert.deepEqual([...new Set(asked)].filter((name) => name !== 'design_mend'), ['design_fill', 'design_check'])
  for (const page of said) { assert.match(page, /sledding tournament/i); assert.match(page, /January/); assert.match(page, /Take a turn/); assert.doesNotMatch(page, /smooth and white|Thank you to all/) }
  assert.ok(shown[0].notes.filter((note) => note.text?.trim()).length >= 6, 'words to press and change')
})
