// The "@" list of the comment drawer can be read: its names on the page's own card, the picked row too, and the words typed
// in the box on the drawer's own color (green in light mode, gold in dark mode). In a browser: comment-drawer.spec.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import './pay-sheet-render-hooks.mjs'

const { contrast } = await import('../web/app/imports/ui/common/canvasTheme.mjs')
const { default: theme } = await import('../web/app/imports/ui/common/muiThemes.js')
const { mentionListStyle } = await import('../web/app/imports/ui/components/mention-list-style.mjs')

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
// a see-through tint as it lands on the card
const over = (tint, card) => {
  const [r, g, b, a] = tint.match(/[\d.]+/g).map(Number)
  return '#' + channels(card).map((c, i) => Math.round(c * (1 - a) + [r, g, b][i] * a).toString(16).padStart(2, '0')).join('')
}

for (const mode of ['light', 'dark']) {
  test(`${mode}: the names, the picked name and the typed words have 4.5 to 1 or more`, () => {
    const { palette } = theme.colorSchemes[mode]
    const { suggestions } = mentionListStyle(palette)
    const card = suggestions.backgroundColor
    const picked = over(suggestions.item['&focused'].backgroundColor, card)
    // the mark under a name is a caption: the drawer shows those at 0.8 (CommentDrawer.jsx)
    const [r, g, b] = channels(over(suggestions.color.startsWith('#') ? `rgba(${channels(suggestions.color).join(',')},1)` : suggestions.color, card))
    const mark = `rgba(${r},${g},${b},0.8)`
    assert.notEqual(picked, card, 'the picked row stands out')
    for (const [what, ink, paper] of [['names', suggestions.color, card], ['picked', suggestions.color, picked], ['mark', mark, card], ['mark on the picked row', mark, picked], ['typed', palette.primary.contrastText, palette.primary.main]]) {
      assert.ok(contrast(ink, paper) >= 4.5, `${what}: ${contrast(ink, paper)}`)
    }
  })
}

test('the mark is in the row, in the list\'s own ink', () => {
  const drawer = readFileSync(new URL('../web/app/imports/ui/components/CommentDrawer.jsx', import.meta.url), 'utf8')
  assert.match(drawer, /entry\.cannot \? <Typography variant="caption" component="div" data-mention-cannot>Can't see the comments here</)
  assert.match(drawer, /MuiTypography-caption': \{ opacity: 0\.8 \}/)
})

test('both boxes, a new comment and one being changed, have the list\'s style, and no white ink of their own', () => {
  const drawer = readFileSync(new URL('../web/app/imports/ui/components/CommentDrawer.jsx', import.meta.url), 'utf8')
  const boxes = drawer.match(/<StyledMentionsInput\b[\s\S]*?>\s*<Mention\b/g)
  assert.equal(boxes.length, 2)
  for (const box of boxes) assert.match(box, /style=\{listStyle\}/)
  const styled = drawer.slice(drawer.indexOf('const StyledMentionsInput'), drawer.indexOf('export default function CommentDrawer'))
  assert.doesNotMatch(styled, /#fff/)
  assert.equal(styled.match(/theme\.palette\.primary\.contrastText/g).length, 2)
})
