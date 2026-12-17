// A10 (growth-1213 walks): on a phone an infographic's comparison tables printed a few pixels high inside the 358 px
// picture and could only be read after a tap. The item page now lists each table under the picture as stacked rows
// (InfographicTables.jsx over infographicTablesModel.mjs): checked over every library infographic with a table, with
// the words the slate's own notes print, and the list's boxes all shrink and wrap so nothing is wider than the page.
//   node --import ./scripts/one-engine.mjs --test scripts/library-infographic-tables.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { LIBRARY_INFOGRAPHICS, SOURCE_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { MARK_WORDS, infographicTables, provenanceContent } from '../web/app/imports/ui/components/library/infographicTablesModel.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const { default: InfographicTables, TABLES_WORDS } = await import('../web/app/imports/ui/components/library/InfographicTables.jsx')

// a library infographic as its slate holds it: the provenance record and one note per text the compiler placed (the
// engine keeps style.part as options.sbPart)
function slateOf(entry) {
  const built = compile(entry.content, { look: entry.look })
  const nodes = built.operations.filter((op) => op.kind === 'add_nodes' && typeof op.text === 'string')
    .map((op) => ({ options: { id: op.ids[0], text: op.text, ...(op.style?.part && { sbPart: op.style.part }) } }))
  return { options: { infographic: provenanceRecord({ content: structuredClone(entry.content), look: entry.look }) }, nodes }
}
const withTables = LIBRARY_INFOGRAPHICS.filter((e) => e.content.sections.some((s) => s.kind === 'comparison'))

test('every library infographic with a table lists it row by row: a value for every column, marks and facts in words', () => {
  assert.ok(withTables.length >= 3, `library infographics with a table: ${withTables.length}`)
  for (const entry of withTables) {
    const slate = slateOf(entry)
    const comparisons = entry.content.sections.filter((s) => s.kind === 'comparison')
    const tables = infographicTables(slate)
    assert.equal(tables.length, comparisons.length, entry.slug)
    tables.forEach((table, t) => {
      const data = comparisons[t].data
      assert.equal(table.heading, comparisons[t].heading || '', entry.slug)
      assert.equal(table.columns.length, data.columns.length)
      assert.equal(table.rows.length, data.rows.length)
      table.rows.forEach((row, r) => {
        assert.ok(row.label && row.label !== '—', `${entry.slug} row ${r} has its label`)
        assert.equal(row.cells.length, table.columns.length, `${entry.slug} row ${r}: one value per column`)
        row.cells.forEach((text, c) => {
          assert.ok(text.trim(), `${entry.slug} ${r},${c}`)
          const cell = data.rows[r].cells[c]
          if (cell.mark && cell.mark !== 'text' && !cell.value) assert.equal(text, MARK_WORDS[cell.mark], `${entry.slug} ${r},${c}: a mark in words`)
          if (cell.value?.fact) {
            const fact = entry.content.facts.find((f) => f.id === cell.value.fact)
            assert.ok([fact.display, cell.text, '—'].includes(text), `${entry.slug} ${r},${c}: "${text}" is what the cell prints`)
          }
        })
      })
    })
  }
})

test('the words are the slate\'s own: an edited note wins over the content; any other slate has no tables', () => {
  const entry = SOURCE_INFOGRAPHICS.find(e => e.slug === withTables[0].slug) // table layout, with real column and row notes
  const slate = slateOf(entry)
  const section = entry.content.sections.find((s) => s.kind === 'comparison')
  const head = slate.nodes.find((n) => n.options.sbPart?.section === section.id && n.options.sbPart.slot === 'column' && n.options.sbPart.index === 0)
  assert.ok(head, 'the first column header is a note with its part')
  head.options.text = 'Edited before publishing'
  const label = slate.nodes.find((n) => n.options.sbPart?.section === section.id && n.options.sbPart.slot === 'rowlabel' && n.options.sbPart.index === 0)
  if (label) label.options.text = 'My own row'
  const [table] = infographicTables(slate)
  assert.equal(table.columns[0], 'Edited before publishing')
  if (label) assert.equal(table.rows[0].label, 'My own row')
  // a note removed from the slate: the content's words
  const bare = { ...slate, nodes: [] }
  assert.equal(infographicTables(bare)[0].columns[0], section.data.columns[0].label)
  assert.deepEqual(infographicTables({ nodes: [] }), [])
  assert.deepEqual(infographicTables(null), [])
  assert.equal(provenanceContent({ options: { infographic: { v: 2, provenance: {} } } }), null)
})

test('drawn: stacked rows (a dl per row), every box shrinks and wraps, no fixed width, nothing wider than the page', () => {
  const tables = infographicTables(slateOf(withTables[0]))
  const html = renderToStaticMarkup(React.createElement(InfographicTables, { tables }))
  assert.match(html, /data-infographic-tables=""/)
  assert.ok(html.includes(TABLES_WORDS.heading))
  const rows = tables.reduce((n, t) => n + t.rows.length, 0)
  assert.equal((html.match(/data-infographic-table-row=""/g) || []).length, rows)
  assert.equal((html.match(/<dl[\s>]/g) || []).length, rows)
  assert.equal((html.match(/<dd[\s>]/g) || []).length, tables.reduce((n, t) => n + t.rows.length * t.columns.length, 0))
  assert.doesNotMatch(html, /<table[\s>]/, 'no table element: a table wider than 390 would overflow or clip')
  // the styles: shrink and break, and no width, min-width or white-space that could push past the page
  const src = read('imports/ui/components/library/InfographicTables.jsx')
  assert.match(src, /const FITS = \{ minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word' \}/)
  assert.match(src, /gridTemplateColumns: 'minmax\(0, 2fr\) minmax\(0, 3fr\)'/, 'both grid tracks may shrink to nothing')
  assert.doesNotMatch(src, /\bwidth: \d|minWidth: [1-9]|whiteSpace: 'nowrap'|overflowX/)
  assert.equal(renderToStaticMarkup(React.createElement(InfographicTables, { tables: [] })), '')
})

test('the item page lists them on a phone only, under the picture and above its sources', () => {
  const src = read('imports/ui/pages/LibraryItem.jsx')
  assert.match(src, /const tablesSlate = item && showsLiveSlate\(item\) && phoneView && content\?\.slate\?\.options\?\.infographic \? content\.slate : null/)
  assert.match(src, /import\('\.\.\/components\/library\/infographicTablesModel\.mjs'\)\.then\(\(m\) => \{ if \(on\) setTables\(m\.infographicTables\(tablesSlate\)\) \}\)/)
  // loaded only on a phone: the comparison kind's module graph never joins the page's own chunk
  assert.doesNotMatch(src, /^import .*infographicTablesModel/m)
  // the hook sits above the page's first early return (hooks run in the same order every render)
  assert.ok(src.indexOf('const [tables, setTables] = useState([])') < src.indexOf('  if (error) {'))
  const at = src.indexOf('<InfographicTables tables={tables} />')
  assert.ok(at > src.indexOf('<LibraryLiveSlate ') && at < src.indexOf('data-infographic-sources=""'), 'after the picture, before Sources')
})
