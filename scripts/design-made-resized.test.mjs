// A design Ask Slatebox made, in another size: its words begin on one line at the left as they did, and the headline is as far from the
// right edge as from the left. Where the letters stand is read from the layout a canvas and an export draw them with (note-words.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { act } from '../web/app/imports/api/common/design/act.mjs'
import { readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { layoutNote } from '../web/app/server/common/note-words.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { checkIdeas } from '../web/app/server/design/idea.mjs'
import { composeDesign } from '../web/app/server/design/page.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { pageWords } from './design-starters-still.mjs'
import { ideasFor } from './make-walk-model.mjs'

process.env.SLATEBOX_DESIGN = '1'
await pageWords()
const SIZES = [{ width: 1080, height: 1920, said: '1080×1920 px', name: 'Story' }, { width: 1080, height: 1350, said: '1080×1350 px', name: 'Post' }, { width: 1920, height: 1080, said: '1920×1080 px', name: 'Slide' }, { width: 794, height: 1123, said: 'A4', name: 'A4' }]
const put = (slate, operations) => { let now = slate; for (let i = 0; i < operations.length; i += 50) now = applyPlanToJSON(now, { message: 'Design', operations: structuredClone(operations.slice(i, i + 50)) }).slate; return now }
/** Where the letters of a piece are across its page: { left, right } from its two edges. */
function letters(page, o) {
  const { lines, shrink } = layoutNote({ text: o.text, w: o.width, h: o.height, shape: 'custom', textBox: [o.textBox.x, o.textBox.y, o.textBox.w, o.textBox.h], fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: o.fontSize, lineHeight: o.lineHeight, letterSpacing: o.letterSpacing, alignX: o.textXAlign, alignY: o.textYAlign,
    textTransform: o.textTransform, textOffset: o.textOffset ? [o.textOffset.x, o.textOffset.y] : null }, (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? node.weight }))
  const from = o.xPos - page.box.x
  return { left: Math.min(...lines.map(({ x }) => from + x)), right: page.box.width - Math.max(...lines.map(({ x, width }) => from + x + width)), shrink }
}

test('the words of a made design keep one left edge and both margins in every size', () => {
  for (const text of ['make a poster for our demo day, May 14, 3 pm, big room', 'A flyer for: Winter coat drive, December 4, 9 to noon, Fire station 12', 'An invitation for: Maya and Tom, June 19, 4 pm, the orchard in Ada']) {
    const design = designContext(kindIn(text), text, null, new Date(2026, 11, 24)), raw = ideasFor(text), { words } = checkWords(raw.words, design), { ideas } = checkIdeas(raw.ideas, words, design)
    const first = put({ options: {}, nodes: [] }, composeDesign({ idea: ideas[0], words, design }).notes), [page] = readPages(first.nodes)
    const { ops } = act('sizes', { sizes: SIZES }, { slate: first, target: { ids: [page.id], page: page.id } })
    const pages = readPages(put(first, ops).nodes)
    assert.equal(pages.length, SIZES.length + 1)
    for (const one of pages) {
      const at = `${text}, ${one.name}`, all = one.parts.filter(wordsOf).map((o) => ({ o, ...letters(one, o) })), lefts = all.map(({ left }) => left)
      assert.ok(Math.max(...lefts) - Math.min(...lefts) < 1.5, `${at}: the lines begin at ${lefts.map(Math.round)}`)
      assert.ok(Math.min(...all.map(({ right }) => right)) > one.box.width * 0.035, `${at}: ${all.map(({ right }) => Math.round(right))} from the right edge`)
      for (const { o, shrink } of all) {
        assert.equal(shrink, null, `${at}: ${o.text} is drawn smaller than it says`)
        if (o.width <= one.box.width) assert.ok(o.xPos >= one.box.x - 0.5 && o.xPos + o.width <= one.box.x + one.box.width + 0.5, `${at}: the box of ${o.text} hangs off the page`)
      }
    }
  }
})
