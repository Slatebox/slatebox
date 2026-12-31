// Canvas polish (owner 2026-12-02, on an architecture slate): notes a recipe keeps take no edits until
// Stop updating (their bar is the notice, Open and Ask Slatebox); Draw lives in the + menu, not floating
// at the canvas's left; the + menu's grid fits inside its panel and every link on the navy reads (WCAG AA).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contrast, DOCK_BACKGROUND, dockAccent, dockLinkSx } from '../web/app/imports/ui/components/library/dockLink.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const app = (path) => read('web/app/' + path)

// The theme's two schemes, as written in muiThemes.js (the dock always takes the dark one's ink).
function scheme(name) {
  const src = app('imports/ui/common/muiThemes.js')
  const block = src.slice(src.indexOf(`${name}: {\n      palette`))
  const pick = (re) => block.match(re)[1]
  return {
    textPrimary: pick(/text: \{ primary: '(#[0-9a-f]{6})'/i),
    primary: pick(/primary: \{ main: '(#[0-9a-f]{6})'/i),
    border: pick(/borderColor: '(#[0-9a-f]{6})'/i),
  }
}

test('notes a recipe keeps: locked to people (no move, delete or edit), and a click on one opening a slate opens it', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const MAINTAINED_NOTE = Object\.freeze\(\{ canMove: false, canDelete: false, canEditText: false, canResize: false, canRotate: false \}\)/)
  // (a phone also takes lines and turning from every note, phone-view.test.mjs; a kept note's limits still apply there)
  // (the note's role first, then a phone's limits, then a kept note's, each later one winning: group-edit.test.mjs)
  assert.match(canvas, /nodeCapabilities: \(node\) => \{\n\s*const maintained = maintainedRef\.current\.has\(node\?\.options\?\.id \?\? node\?\.id\) \? MAINTAINED_NOTE : null\n\s*return mergeNoteLimits\(roleNoteLimits\(node\), onPhoneRef\.current && !phoneLineLifted\.current && PHONE_NOTE_LIMITS, maintained\)\n\s*\}/)
  assert.match(canvas, /followLinkOnClick: \(node, link\) => askChipClick\(link\) \|\| \(Boolean\(trailOnRef\.current\) && opensOnClick\(\{\s*text: node\?\.options\?\.text, link, kept: maintainedRef\.current\.has\(node\?\.options\?\.id \?\? node\?\.id\), origin: window\.location\.origin,/)
  // (askChipClick: only a welcome chip's ask link, welcome-ecosystem.test.mjs)
  assert.match(canvas, /const askChipClick = link => Boolean\(askChipRef\.current\) && Boolean\(askOfLink\(link, linkOrigins\(window\.location\.origin\)\)\)/)
  // they still select, connect and copy (owner 2026-12-03); the recipe's own removals still reach the canvas, because
  // the engine reads canDelete as people-only (Slate.mayDelete), never in capabilitiesOf
  const kept = canvas.match(/const MAINTAINED_NOTE = [^\n]+/)[0]
  assert.doesNotMatch(kept, /canConnect|canSelect|canDuplicate/)
  assert.match(kept, /canMove: false/)
  assert.match(kept, /canDelete: false/)
  // the ids come from the recipes' one shared answer, and Stop updating drops them at once
  const recipes = read('enterprise/client/recipes/CanvasRecipes.jsx')
  assert.match(recipes, /setIds\(keepEqual\(new Set\(recipes\.flatMap\(\(r\) => r\.noteIds \|\| \[\]\)\)\)\)/)
  assert.match(recipes, /useMaintainedIds\(props\.slate\?\.shareId\)/)
  assert.match(app('imports/ui/jotai/atoms.js'), /export const maintainedNoteIds = atom\(new Set\(\)\)/)
})

test('a click anywhere on a kept part that drills down opens its slate; the legend card and people\'s notes select', async () => {
  const { opensOnClick } = await import('../web/app/imports/api/common/drill-links.mjs')
  const origin = 'https://app.test'
  const down = { show: true, type: 'url', data: 'https://app.test/canvas/abc' }
  assert.equal(opensOnClick({ text: 'Slatebox\n10 containers ›', link: down, kept: true, origin }), true)
  assert.equal(opensOnClick({ text: 'Slatebox\n10 containers ›', link: down, kept: false, origin }), false, 'a person\'s own note')
  assert.equal(opensOnClick({ text: 'System context: Acme\nAs of acme/app @ abc\nUp: System context: Acme ›', link: down, kept: true, origin }), false, 'the card')
  assert.equal(opensOnClick({ text: 'Slatebox\n10 containers', link: down, kept: true, origin }), false, 'no drill line')
  assert.equal(opensOnClick({ text: 'Commit ›', link: { show: true, type: 'url', data: 'https://github.com/acme/app/commit/abc' }, kept: true, origin }), false, 'a web link')
})

test('notes a recipe keeps: their bar is the notice, Open and Ask Slatebox, never the edit bar behind it', () => {
  const bar = app('imports/ui/components/stylebar/StyleBar.jsx')
  assert.match(bar, /else if \(allKept && !governed && editable\) what = 'maintained'\n\s*else if \(nodes\.length && !governed && editable\) what = 'note'/)
  // a mixed selection: the edit bar edits only the notes nobody keeps
  assert.match(bar, /const nodes = allKept \? selected : selected\.filter\(\(n\) => !isMaintained\(n\)\)/)
  assert.match(bar, /what === 'maintained' && \(\n\s*<MaintainedBar /)
  const kept = app('imports/ui/components/stylebar/MaintainedBar.jsx')
  assert.match(kept, /<EnterpriseSlot name="note\.recipes" slate=\{slate\} [^\n]*placement="inline" \/>/)
  assert.match(kept, /Ask Slatebox/)
  assert.match(kept, /one\.links\.navigate\(event\)/)
  assert.doesNotMatch(kept, /NoteBar|send\(|Delete|Ungroup|Color|Shape|startInline/)
  const notice = read('enterprise/client/recipes/SelectionRecipeNotice.jsx')
  assert.match(notice, /const inline = placement === 'inline'/)
  assert.match(notice, /position: 'static'/)
})

test('the copy says editing comes after Stop updating', () => {
  // (recipes-ui.test.mjs imports the model with the enterprise resolver; its words are checked there too)
  assert.match(read('enterprise/client/recipes/recipesModel.mjs'), /export const EDITING_STOPS = 'To move or edit a note, choose Stop updating first\.'/)
})

test('Draw is in the + menu beside the other ways to add; no Pen button floats at the canvas\'s left', () => {
  const ink = app('imports/ui/components/ink/InkTools.jsx')
  assert.match(ink, /if \(!on\) return snackbar/)
  assert.doesNotMatch(ink, /data-ink-tools="closed"/)
  const dock = app('imports/ui/components/node/QuickNodeActions.jsx')
  assert.match(dock, /key: 'draw',\n\s*text: 'Draw',/)
  assert.match(dock, /if \(shape\.key === 'draw'\) \{[\s\S]{0,200}onDraw\?\.\(\)/)
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /onDraw=\{boardLoaded && !commentOnly && slate\.current\?\.v2 \? \(\) => setDrawAsked\(true\) : null\}/)
  // the open Pen still starts from that ask (the phone's + Add → Draw too)
  assert.match(ink, /if \(openWanted && engine && !engine\._inkTool\) choose\(\{ tool: 'pen' \}\)/)
})

test('the + menu\'s boards and imports use responsive grids inside the panel', () => {
  const rows = app('imports/ui/components/library/BoardsRows.jsx')
  const dock = rows.slice(rows.indexOf('export function BoardsDock'), rows.indexOf('export function BoardsRow('))
  assert.match(dock, /maxWidth: 392/)
  assert.match(dock, /gridTemplateColumns: 'repeat\(3, minmax\(0, 1fr\)\)'/)
  assert.match(dock, /data-boards-dock-links=""[\s\S]*?gridTemplateColumns: 'repeat\(auto-fit, minmax\(min\(158px, 100%\), 1fr\)\)'/)
  assert.match(dock, /whiteSpace: 'normal', overflowWrap: 'anywhere'/)
  assert.match(dock, /\{name\}<\/Typography>/)
  assert.match(dock, /<EnterpriseSlot name="addmenu\.import" onDone=\{onDone\} variant="dock" dark=\{dark\} \/>/)
  const quick = app('imports/ui/components/node/QuickNodeActions.jsx')
  // the dock's panel is 420 wide; the row's own action takes its height from its lines, not 50 px
  assert.match(quick, /width: '420px'/)
  assert.match(quick, /'& \.MuiFab-sizeSmall\.sb-boards-fab': \{\n\s*height: 'auto',/)
  assert.match(quick, /className: 'sb-boards-fab'/)
})

test('every link on the + menu\'s navy reads: the dark scheme\'s amber, AA contrast (4.5:1)', () => {
  const dark = scheme('dark')
  const light = scheme('light')
  const theme = { palette: { primary: { main: light.primary } }, colorSchemes: { dark: { palette: { primary: { main: dark.primary } } } } }
  assert.equal(dockAccent(true)(theme), dark.primary)
  assert.equal(dockAccent(false)(theme), light.primary)
  assert.ok(contrast(dockAccent(true)(theme), DOCK_BACKGROUND) >= 4.5, 'links on the dock')
  assert.ok(contrast(dark.textPrimary, DOCK_BACKGROUND) >= 4.5, 'Boards and starters, Custom Shape, Add Text, Comment, Draw')
  assert.ok(contrast(dark.border, DOCK_BACKGROUND) >= 3, 'the buttons\' outline')
  // what it was: the light scheme's green on the navy
  assert.ok(contrast(light.primary, DOCK_BACKGROUND) < 3)
  // the background the dock really paints
  assert.match(app('imports/ui/components/node/QuickNodeActions.jsx'), new RegExp(`const DOCK = '${DOCK_BACKGROUND}'`))
  // every dock link takes it: See all, Import a diagram, Google Drive, both Zoom entries
  for (const file of ['enterprise/client/GoogleIntegration.jsx', 'enterprise/client/live/ZoomInviteEntry.jsx', 'enterprise/client/live/PastMeetingImport.jsx']) {
    const src = read(file)
    assert.match(src, /sx=\{dockLinkSx\(dark\)\}/, file)
    assert.match(src, /variant = 'row', dark = false \}/, file)
    assert.doesNotMatch(src.slice(src.indexOf("variant === 'dock'")), /color: 'primary\.main'/, file)
  }
  assert.equal(dockLinkSx(true).whiteSpace, 'nowrap')
})

test('review: a mixed selection\'s Delete removes the bar\'s notes only; the kept notes stay', async () => {
  const { deleteNotes } = await import('../web/app/imports/ui/components/stylebar/deleteNotes.mjs')
  const note = (id) => ({ id, options: { id } })
  const [a, b, kept] = [note('a'), note('b'), note('kept')]
  const fake = (selected) => {
    const log = []
    const engine = {
      getSelectedNodes: () => selected, removeNode: (id) => log.push(['remove', id]), clearSelection: () => log.push(['clear']),
      deleteSelection: () => log.push(['deleteSelection']), capabilitiesOf: () => ({ canDelete: true }),
      isReadOnly: () => false, isCommentOnly: () => false,
    }
    return { slate: { v2: engine, deleteSelection: () => log.push(['facade.deleteSelection']) }, log }
  }
  // all of the selection: the engine's own Delete, as before
  let { slate, log } = fake([a, b])
  deleteNotes(slate, [a, b])
  assert.deepEqual(log, [['facade.deleteSelection']])
  // a kept note selected too: the bar is for a and b, and only they go
  ;({ slate, log } = fake([a, kept, b]))
  deleteNotes(slate, [a, b])
  assert.deepEqual(log, [['remove', 'a'], ['remove', 'b'], ['clear']])
  // a viewer: nothing
  ;({ slate, log } = fake([a, kept]))
  slate.v2.isReadOnly = () => true
  deleteNotes(slate, [a])
  assert.deepEqual(log, [])
  // the engine's mayDelete has the last word: a locked note (b here) stays too
  ;({ slate, log } = fake([a, kept, b]))
  slate.v2.mayDelete = (n) => n.id === 'a'
  deleteNotes(slate, [a, b])
  assert.deepEqual(log, [['remove', 'a'], ['clear']])
  const noteBar = app('imports/ui/components/stylebar/NoteBar.jsx')
  assert.doesNotMatch(noteBar, /slate\.deleteSelection/)
  assert.equal((noteBar.match(/onClick=\{\(\) => deleteNotes\(slate, nodes\)\}/g) || []).length, 2)
})

test('review: Custom Shape in the + menu never reshapes a note a recipe keeps', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const shapeableNotes = \(\) => selectedOwnNotes\(\)\.filter\(\(n\) => !maintainedRef\.current\.has\(n\.options\?\.id \?\? n\.id\)\)/)
  assert.doesNotMatch(canvas, /selectedNotes=\{selectedOwnNotes\}/)
  assert.equal((canvas.match(/selectedNotes=\{shapeableNotes\}/g) || []).length, 2)
  // Ask Slatebox and the invited agents still read kept notes as selected
  assert.match(canvas, /noteSelection\(selectedOwnNotes\(\)/)
})

test('review: the kept notes\' bar is as wide as its words (up to 400 px), not a column one word wide', () => {
  const css = app('imports/ui/components/stylebar/bar.css')
  assert.match(css, /\.sb-style-bar\.sb-maintained-bar \{[^}]*width: max-content;[^}]*max-width: min\(400px, calc\(100vw - 24px\)\)/)
})

test('nothing scrolls the slate up under the header: what holds the page cannot be scrolled, as the page is taller than it', () => {
  // the page: a screen high, and 64px down
  const paper = app('imports/ui/components/MainPaper.jsx')
  assert.match(paper, /height: isOnCanvas \|\| embeddedSlate \? '100vh'/)
  assert.match(paper, /marginTop: embeddedSlate \? '0px' : '64px'/)
  // what holds it: a screen high, cut off there, and not a scroll container (hidden alone is one)
  const main = app('imports/ui/Main.jsx'), at = main.indexOf("position: 'fixed',\n        width: '100%',")
  const holder = main.slice(main.lastIndexOf('sx={{', at), at)
  assert.match(holder, /height: '100vh'/)
  assert.match(holder, /'@supports \(overflow: clip\)': \{ overflow: 'clip' \}/)
})
