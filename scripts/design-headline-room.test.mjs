// A line added to a design whose headline fills the page: when there is no room for it as the page is, a headline that is far larger than
// everything else gives up size first, by no more than it takes, and still clearly leads. Its words stay, and so does every other note.
// Only when that is not enough are the new words left off, and the reply says so. By rule, with no agent.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { boxOf, optionsOf, readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf, overlaps } from '../web/app/imports/api/common/design/room.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { checkIdeas } from '../web/app/server/design/idea.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { writesFor } from '../web/app/server/design/runs.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { layoutNote } from '../web/app/server/common/note-words.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { ideasFor } from './make-walk-model.mjs'
import { DESIGN_FONTS_HERE } from './fixtures/design-page.mjs'

process.env.SLATEBOX_DESIGN = '1'
const CAT = 'Flyer for a lost cat. Biscuit, orange tabby, white front paws, missing since January 8 near Fenwick Park. Call 555-0142'
const LEFT_OFF = /^The page has no room for “.+”, so I left it off\. Take something out, or make some words smaller, and say it again\.$/

function flyer(which = 0, ask = CAT) {
  const design = designContext(kindIn(ask), ask, null, new Date(2026, 11, 25)), raw = ideasFor(ask), { words } = checkWords([...raw.words, { n: raw.words.length + 1, text: 'Call 555-0142', by: 'them', level: 'second' }], design), { ideas } = checkIdeas(raw.ideas, words, design)
  const { notes } = composeDesign({ idea: ideas[which], words, design }), [{ input }] = writesFor({ label: 'flyer', message: '', design }, notes, { nodes: [] }, 's1', { pages: true })
  return applyPlanToJSON({ options: { id: 's' }, nodes: [] }, input.plan, { fonts: DESIGN_FONTS_HERE }).slate.nodes
}
function added(nodes, text) {
  const [page] = readPages(nodes), out = runDesignAction('addWords', { text }, { slate: { nodes }, target: { ids: [page.id], page: page.id } })
  return { out, now: out.ops ? applyPlanToJSON({ options: { id: 's' }, nodes: structuredClone(nodes) }, { message: 'Added', operations: out.ops }, { fonts: DESIGN_FONTS_HERE }).slate.nodes : nodes }
}
const words = (nodes) => optionsOf(nodes).filter(wordsOf), headOf = (nodes) => words(nodes).sort((a, b) => b.fontSize - a.fontSize)[0], textOf = (o) => o.text.replace(/\s+/g, ' ')
/** A note's letters as a canvas and an export draw them. */
const drawn = (o) => layoutNote({ text: o.text, w: o.width, h: o.height, shape: 'custom', textBox: [o.textBox.x, o.textBox.y, o.textBox.w, o.textBox.h], fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: o.fontSize, lineHeight: o.lineHeight, letterSpacing: o.letterSpacing, alignX: o.textXAlign, alignY: o.textYAlign, textTransform: o.textTransform, textOffset: o.textOffset ? [o.textOffset.x, o.textOffset.y] : null }, (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? node.weight }))

test('a line with no room on the page gets it from a headline that is far larger than the rest, and nothing else changes', () => {
  const nodes = flyer(), was = headOf(nodes), { out, now } = added(nodes, '$100 reward'), head = headOf(now), fresh = words(now).filter((o) => !words(nodes).some(({ id }) => id === o.id))
  assert.equal(out.say, 'Added “$100 reward”. I made the headline smaller to make room.')
  assert.deepEqual(fresh.map(textOf), ['$100 reward'])
  // the headline: its words, its letters and where they begin stay; it is smaller, and still clearly leads
  assert.equal(head.id, was.id)
  for (const key of ['text', 'fontFamily', 'foregroundColor', 'textXAlign', 'textTransform', 'lineHeight']) assert.deepEqual(head[key], was[key], key)
  const rest = words(now).filter((o) => o !== head), next = Math.max(...rest.map((o) => o.fontSize))
  assert.ok(head.fontSize < was.fontSize && head.fontSize >= next * 1.6 && head.fontSize >= was.fontSize * 0.6, `${was.fontSize} → ${head.fontSize}, the next ${next}`)
  assert.ok(Math.abs(inkOf(head).x - inkOf(was).x) < 1 && Math.abs(inkOf(head).y - inkOf(was).y) < 1, 'its letters begin elsewhere')
  const { lines, shrink } = drawn(head)
  assert.equal(shrink, null, 'the headline is drawn smaller than it says')
  assert.equal(lines.length, drawn(was).lines.length, 'its lines break elsewhere')
  // every other note is what it was, to the letter
  const others = (list) => optionsOf(list).filter((o) => o.id !== was.id && o.id !== fresh[0].id)
  assert.deepEqual(others(now), others(nodes))
  const [page] = readPages(now), spot = inkOf(fresh[0]), foot = inkOf(head).y + inkOf(head).height
  assert.equal(overlaps(page), 0)
  assert.ok(spot.y - foot >= fresh[0].fontSize * 0.3, `under the headline by ${spot.y - foot}`)
})

test('a headline that ends in letters that reach down keeps them clear of the new line', () => {
  const said = (text) => flyer().map((node) => (node.options.id === headOf(flyer()).id ? { ...node, options: { ...node.options, text, textTransform: 'none' } } : node))
  const under = (text) => { const { out, now } = added(said(text), '$100 reward'), head = headOf(now), fresh = words(now).find((o) => o.text === '$100 reward'); assert.match(out.say, /headline smaller/); return (inkOf(fresh).y - inkOf(head).y - inkOf(head).height) / head.fontSize }
  assert.ok(under('A lost\npuppy') >= under('A lost\nkitten') + 0.05 && under('A lost\npuppy') >= 0.15, `${under('A lost\npuppy')}, ${under('A lost\nkitten')}`)
})

test('where the page has room the headline keeps its size', () => {
  for (const which of [1, 2]) {
    const nodes = flyer(which), { out, now } = added(nodes, '$100 reward')
    assert.match(out.say, /^Added “\$100 reward”\./)
    assert.doesNotMatch(out.say, /headline/)
    assert.deepEqual([headOf(now).fontSize, boxOf(headOf(now))], [headOf(nodes).fontSize, boxOf(headOf(nodes))])
  }
})

test('words that need more than a headline can give are left off, and nothing changes', () => {
  const left = (nodes, text, why) => { const { out, now } = added(nodes, text); assert.match(out.say, LEFT_OFF, why); assert.deepEqual(now, nodes, why) }
  left(flyer(), 'He is shy with people he does not know, so please do not chase him but call us right away and stay near him until we come\nHe wears a blue collar with a bell\nHe loves tuna\nHe may hide under a car or in a shed\nThere is a reward of $100', 'five lines')
  const change = (changes) => flyer().map((node) => (node.options.id === headOf(flyer()).id ? { ...node, options: { ...node.options, ...changes } } : node))
  left(change({ isLocked: true }), '$100 reward', 'a locked headline')
  const near = flyer().map((node) => (/^Call/.test(node.options.text ?? '') ? { ...node, options: { ...node.options, fontSize: 130 } } : node))
  left(near, '$100 reward', 'a headline that is not far larger than the next words')
})
