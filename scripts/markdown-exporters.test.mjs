// Board and outline Markdown (web/app/imports/api/common/markdown): Sync to GitHub's one-way files.
// Run: node --test scripts/markdown-exporters.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BOARD_MD_LIMITS, boardToMarkdown } from '../web/app/imports/api/common/markdown/board-md.mjs'
import { outlineOfSlate, outlineToMarkdown } from '../web/app/imports/api/common/markdown/outline-md.mjs'

const boardSlate = (cards, title = 'Roadmap') => ({
  options: { name: 'Q1 plan' },
  creative: { model: { kind: 'workshop', workshop: { title, lanes: [{ id: 'l1', label: 'Now' }, { id: 'l2', label: 'Next' }], cards } } },
})

test('a board: its title, then a table in lane order then card order; | is escaped and no markup gets in', () => {
  const md = boardToMarkdown(boardSlate([
    { id: 'c3', laneId: 'l2', label: 'Ship refunds' },
    { id: 'c1', laneId: 'l1', label: 'Fix | pipes', owner: 'Ana', due: '2027-01-15', link: { url: 'https://linear.app/x/ENG-1' } },
    { id: 'c2', laneId: 'l1', label: '<script>alert(1)</script>' },
  ]), { header: '<!-- Kept by Slatebox -->' })
  const lines = md.split('\n')
  assert.equal(lines[0], '<!-- Kept by Slatebox -->')
  assert.ok(lines.includes('# Q1 plan'))
  assert.ok(lines.includes('## Roadmap'))
  assert.ok(lines.includes('| Lane | Card | Owner | Due | Link |'))
  const rows = lines.filter((l) => l.startsWith('| ') && !l.startsWith('| Lane') && !l.startsWith('| ---'))
  assert.deepEqual(rows, [
    '| Now | Fix \\| pipes | Ana | 2027-01-15 | [Open](https://linear.app/x/ENG-1) |',
    '| Now | &lt;script&gt;alert(1)&lt;/script&gt; |  |  |  |',
    '| Next | Ship refunds |  |  |  |',
  ])
  assert.ok(md.endsWith('\n') && !md.endsWith('\n\n'))
})

test(`a board over ${BOARD_MD_LIMITS.tableCards} cards is a list per lane, with a line saying so`, () => {
  const cards = Array.from({ length: BOARD_MD_LIMITS.tableCards + 1 }, (_, k) => ({ id: `c${k}`, laneId: k % 2 ? 'l2' : 'l1', label: `Card ${k}` }))
  const md = boardToMarkdown(boardSlate(cards))
  assert.match(md, /This board has 201 cards, more than a table shows well \(200\), so each lane is a list\./)
  assert.doesNotMatch(md, /\| Lane \|/)
  assert.match(md, /### Now\n\n- Card 0\n- Card 2/)
  assert.equal(md.split('\n').filter((l) => l.startsWith('- ')).length, 201)
})

test('a slate with no board, and many boards', () => {
  assert.match(boardToMarkdown({ options: { name: 'Empty' } }), /This slate has no board yet\./)
  const many = { ...boardSlate([]), boards: { b2: { model: { kind: 'workshop', workshop: { title: 'Second', lanes: [{ id: 'x', label: 'Only' }], cards: [{ id: 'k', laneId: 'x', label: 'One' }] } } } } }
  const md = boardToMarkdown(many)
  assert.ok(md.indexOf('## Roadmap') < md.indexOf('## Second'), 'first board first')
  assert.match(md, /Lanes: Now, Next\. No cards yet\./)
})

test('an outline: headings, nested bullets, links kept (https only)', () => {
  const slate = {
    options: { name: 'Design doc' },
    nodes: [
      { options: { id: 'a', text: 'Goals' }, relationships: { associations: [{ parentId: 'a', childId: 'b' }] } },
      { options: { id: 'b', text: 'Faster <b>checkout</b>', link: 'https://example.com/c' }, relationships: { associations: [{ parentId: 'b', childId: 'c' }] } },
      { options: { id: 'c', text: 'One page', link: 'javascript:alert(1)' }, relationships: {} },
      { options: { id: 'd', text: 'Loose note' }, relationships: {} },
    ],
  }
  const outline = outlineOfSlate(slate)
  assert.deepEqual(outline.sections.map((s) => s.heading), ['Goals', 'Other notes'])
  const md = outlineToMarkdown(outline, { header: '<!-- Kept by Slatebox -->' })
  assert.equal(md, '<!-- Kept by Slatebox -->\n\n# Design doc\n\n## Goals\n\n- [Faster &lt;b&gt;checkout&lt;/b&gt;](https://example.com/c)\n  - One page\n\n## Other notes\n\n- Loose note\n')
})

test('determinism: the same input gives the same bytes', () => {
  const slate = boardSlate([{ id: 'c1', laneId: 'l1', label: 'A' }])
  assert.equal(boardToMarkdown(slate), boardToMarkdown(structuredClone(slate)))
  const o = { title: 'T', sections: [{ heading: 'H', items: [{ text: 'x', depth: 0 }] }] }
  assert.equal(outlineToMarkdown(o), outlineToMarkdown(structuredClone(o)))
  assert.match(outlineToMarkdown({ title: 'Empty', sections: [] }), /This slate has no notes yet\./)
})
