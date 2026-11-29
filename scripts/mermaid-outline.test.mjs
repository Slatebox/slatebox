// The outline reader (web/app/imports/api/common/mermaid/outline.mjs): one item per line into the
// mind map model a Mermaid mindmap reads into. Nesting by indentation (spaces or tabs) and by
// Markdown headings, bullets and numbers dropped, words kept exactly as written, and its limits.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OUTLINE_MAX_ITEMS, OUTLINE_MAX_LENGTH, parseOutline } from '../web/app/imports/api/common/mermaid/outline.mjs'
import { diagramPlans } from '../web/app/imports/api/common/mermaid/index.mjs'

const shape = (item) => ({ text: item.text, children: item.children.map(shape) })

test('one item at the top is the central idea; indentation nests, bullets and numbers are dropped', () => {
  const model = parseOutline('Launch\n  - Pricing\n    * Tiers\n  + Docs\n    1. Guide\n    2) API')
  assert.equal(model.type, 'mindmap')
  assert.equal(model.title, 'Launch')
  assert.deepEqual(shape(model.root), { text: 'Launch', children: [
    { text: 'Pricing', children: [{ text: 'Tiers', children: [] }] },
    { text: 'Docs', children: [{ text: 'Guide', children: [] }, { text: 'API', children: [] }] },
  ] })
})

test('tabs nest like four spaces, and a jump of several levels nests one', () => {
  const model = parseOutline('A\n\tB\n\t\tC\n\t\t\t\t\tD\nE', { title: 'Plan' })
  assert.deepEqual(shape(model.root), { text: 'Plan', children: [
    { text: 'A', children: [{ text: 'B', children: [{ text: 'C', children: [{ text: 'D', children: [] }] }] }] },
    { text: 'E', children: [] },
  ] })
})

test('Markdown headings nest by level, and the items under a heading nest under it', () => {
  const model = parseOutline('# Q3\n- Ship\n## Risks\n- Vendor\n  - Contract\n# Q4\nPlan')
  assert.deepEqual(shape(model.root), { text: 'Outline', children: [
    { text: 'Q3', children: [{ text: 'Ship', children: [] }, { text: 'Risks', children: [{ text: 'Vendor', children: [{ text: 'Contract', children: [] }] }] }] },
    { text: 'Q4', children: [{ text: 'Plan', children: [] }] },
  ] })
})

test('the words stay exactly as written: no Mermaid escaping of ( [ " # or &', () => {
  const words = ['Call (555) 010-0100', 'Ship ["v2"]', '#hashtag stays', 'Tom & Jerry', 'a :: b', '`code`', '-']
  const model = parseOutline(words.map((w) => `- ${w}`).join('\n'), { title: 'Notes' })
  assert.deepEqual(model.root.children.map((c) => c.text), ['Call (555) 010-0100', 'Ship ["v2"]', '#hashtag stays', 'Tom & Jerry', 'a :: b', '`code`', '-'])
  // And the planner draws those words as they are.
  const drawn = diagramPlans(model, { origin: { x: 0, y: 0 } })
  const texts = drawn.plans.flatMap((plan) => plan.operations).filter((op) => op.kind === 'add_nodes').map((op) => op.text)
  for (const word of words) assert.ok(texts.includes(word), `${word} in ${JSON.stringify(texts)}`)
})

test('Windows line ends and blank lines are fine; an empty outline is refused (400)', () => {
  assert.deepEqual(shape(parseOutline('A\r\n\r\n  B\r\n').root), { text: 'A', children: [{ text: 'B', children: [] }] })
  for (const empty of ['', '   ', '\n\t\n']) assert.throws(() => parseOutline(empty), (error) => error.code === 'mermaid_invalid' && error.status === 400)
})

test('limits: 20,000 characters and 1,000 items, refused as too large (422)', () => {
  assert.throws(() => parseOutline('x'.repeat(OUTLINE_MAX_LENGTH + 1)), (error) => error.code === 'mermaid_too_large' && error.status === 422)
  const lines = (n) => Array.from({ length: n }, (_, k) => `i${k}`).join('\n')
  assert.throws(() => parseOutline(lines(OUTLINE_MAX_ITEMS + 1)), (error) => error.code === 'mermaid_too_large')
  // 1,000 items at the top need a 1,001st note for the central idea.
  assert.throws(() => parseOutline(lines(OUTLINE_MAX_ITEMS)), (error) => error.code === 'mermaid_too_large')
  assert.equal(parseOutline(`root\n${Array.from({ length: OUTLINE_MAX_ITEMS - 1 }, (_, k) => `  i${k}`).join('\n')}`).root.children.length, OUTLINE_MAX_ITEMS - 1)
})
