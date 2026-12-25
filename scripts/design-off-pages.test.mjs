// An agent's name on a phone never lies over a page of a design (api/common/design/off-pages.mjs, drawn by AgentPresenceListener).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compat } from 'slateboxjs'
import { made } from './fixtures/design-made.mjs'
import { offPages, offPagesOf } from '../web/app/imports/api/common/design/off-pages.mjs'

const design = made('gloria').map((node) => compat.v1NodeToV2(node)), idea = { options: { id: 'idea', x: 4000, y: 0, width: 200, height: 100, text: 'An idea' } }
const agent = (targets, more = {}) => ({ agentKey: 'a', label: "Ada's agent", targets, ...more })
test('on a phone the pointer and name of an agent whose work is a design are left off, for its page and for each of its parts', () => {
  const notes = [...design, idea]
  for (const targets of [['design-page'], ['design-page-w3'], design.map((node) => node.options.id), ['idea', 'design-page-main']]) assert.deepEqual(offPages([agent(targets)], notes, 390), [], targets[0])
  assert.deepEqual(offPages([agent([])], notes, 390), [], 'waiting in a corner of the view')
  // its record can be here a moment before its notes
  assert.deepEqual(offPages([agent(['design-page-new'])], notes, 390), [])
})
test('beside a page, on a slate without one, and on a wide canvas every agent is drawn as before', () => {
  const on = [agent(['design-page-w3'])], beside = [agent(['idea'])]
  assert.equal(offPages(on, [...design, idea], 1280), on)
  assert.equal(offPages(on, [idea], 390), on)
  assert.equal(offPages(on, undefined, 390), on)
  assert.equal(offPages(on, [...design, idea], undefined), on)
  assert.deepEqual(offPages(beside, [...design, idea], 390), beside)
  const pointers = /presence\.current\??\.set\((.*)\)/g, drawn = [...readFileSync(new URL('../web/app/imports/ui/components/AgentPresenceListener.jsx', import.meta.url), 'utf8').matchAll(pointers)].map(([, what]) => what)
  assert.ok(drawn.length >= 3 && drawn.every((what) => what.startsWith('pointed(')), drawn.join(' | '))
  assert.deepEqual(offPagesOf(on, { nodes: { allNodes: design }, element: { getBoundingClientRect: () => ({ width: 390 }) } }), [])
  assert.equal(offPagesOf(on, null), on)
  // it comes with the studio's own parts: with the studio off nobody downloads it, and every agent is drawn
  const read = (file) => readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8')
  assert.match(read('studioParts.js'), /bar: \{[^}]*offPages: offPagesOf/)
  assert.match(read('components/AgentPresenceListener.jsx'), /held\.bar\?\.offPages\(records, engineOf\(slate\)\) \?\? records/)
  assert.doesNotMatch(read('components/AgentPresenceListener.jsx'), /off-pages/)
})
