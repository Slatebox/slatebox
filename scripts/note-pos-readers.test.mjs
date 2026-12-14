// Edges E10 (2026-12-14): a note can hold both the live x/y and the stored v1 xPos/yPos. The canvas draws x/y (the
// engine's compat v1NodeToV2) and the lines read x first (slateboxjs/lines), but 27 app readers read xPos first, so on
// such a note an attestation's picture, a deck bake and a dozen other boxes sat apart from where its lines attach.
// Every reader now takes the engine's one helper, notePos (slateboxjs/operations: x first, xPos after), and a writer
// that sets the stored keys clears the live ones (presentationBake's unworn).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { notePos, readInk } from 'slateboxjs/operations'
import { slateSvg } from '../web/app/server/attestations/render.mjs'
import { takeOffStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'

const root = new URL('..', import.meta.url)
const BOTH = { x: 500, y: 300, xPos: 10, yPos: 20 }

test('notePos (slateboxjs/operations): x/y first, then xPos/yPos; NaN or the fallback when a note has no place', () => {
  assert.deepEqual(notePos(BOTH), { x: 500, y: 300 })
  assert.deepEqual(notePos({ xPos: 10, yPos: 20 }), { x: 10, y: 20 })
  assert.deepEqual(notePos({}, 0), { x: 0, y: 0 })
  assert.ok(Number.isNaN(notePos({}).x))
})

test('an attestation\'s picture draws a note that holds both at its x/y', () => {
  const note = (id, extra) => ({ options: { id, text: id, width: 100, height: 40, ...extra } })
  const { svg } = slateSvg({ options: {}, nodes: [note('a', BOTH), note('b', { x: 900, y: 300 })] })
  // the picture's left edge is the leftmost note less its 40 px pad: 500 - 40, never 10 - 40
  assert.match(svg, /viewBox="460 260 /, svg.slice(0, 300))
})

test('a deck bake takes a style off around the note\'s x/y, and writes its place once (no live x/y left to win)', () => {
  const options = { id: 'n', text: 'Hello', width: 200, height: 100, ...BOTH, styleBase: { width: 100, height: 50, worn: { width: 200, height: 100, angle: 0 } } }
  const doc = takeOffStyle({ options: {}, nodes: [{ options }] })
  const out = doc.nodes.find((n) => n.options.id === 'n').options
  // around its centre as drawn (600, 350): 100 x 50 at 550, 325
  assert.deepEqual([out.xPos, out.yPos, out.width, out.height], [550, 325, 100, 50])
  assert.equal('x' in out || 'y' in out, false, 'the stale live keys are cleared')
  assert.deepEqual(notePos(out), { x: 550, y: 325 })
})

test('an ink stroke and the slate layout read the same place', () => {
  const ink = { tool: 'pen', color: '#000', size: 4, w: 100, h: 100, points: [0, 0, 0.5] }
  assert.deepEqual(readInk({ ...BOTH, width: 100, height: 100, ink }).points[0].slice(0, 2), [500, 300])
  const { origin } = layoutOfNodes([{ options: { id: 'n', width: 100, height: 40, ...BOTH } }])
  assert.deepEqual([origin.x, origin.y], [500, 300])
})

test('no app reader takes xPos before x any more', () => {
  // git grep answers 1 when nothing matches
  const grep = (pattern) => {
    try {
      return execFileSync('git', ['grep', '-n', '-E', pattern, '--', 'web/app', 'packages', ':!*.test.*', ':!**/node_modules/**'], { cwd: root, encoding: 'utf8' })
    } catch (error) {
      if (error.status === 1) return ''
      throw error
    }
  }
  assert.ok(grep('notePos\\(').split('\n').filter(Boolean).length >= 23, 'the readers use it')
  const found = grep('(x|y)Pos \\?\\?').trim().split('\n').filter(Boolean)
  assert.deepEqual(found, [], 'read a note\'s place with notePos (slateboxjs/operations)')
})

test('the infographic PPTX builder, which imports nothing (worker-safe), reads x/y first as notePos does', () => {
  const source = readFileSync(new URL('web/app/imports/api/common/infographics/pptx-native.mjs', root), 'utf8')
  assert.match(source, /const boxOf = \(o\) => \(\{ x: num\(o\.x \?\? o\.xPos, 0\), y: num\(o\.y \?\? o\.yPos, 0\),/)
  assert.doesNotMatch(source, /^import /m)
})

test('the readers name the helper', () => {
  for (const file of ['web/app/server/attestations/render.mjs', 'web/app/imports/ui/components/presentations/presentationBake.mjs', 'web/app/imports/ui/components/presentations/presentationDim.mjs', 'web/app/server/library/presentation-og.mjs']) {
    assert.match(readFileSync(new URL(file, root), 'utf8'), /^import \{[^}]*\bnotePos\b[^}]*\} from 'slateboxjs\/operations'$/m, file)
  }
})
