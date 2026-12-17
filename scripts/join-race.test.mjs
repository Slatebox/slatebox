// Join to edit is one step from the visitor's view (join-race.spec.mjs is the browser proof): Ask Slatebox takes its side
// of the canvas in the same paint as the + dock, so the dock never moves out from under a press, and the dock's shapes
// are not remade each time the page draws.
//   node --test scripts/join-race.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readyPart } from '../web/app/imports/ui/common/ready-part.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const app = (file) => readFileSync(join(root, 'web/app', file), 'utf8')

// React.lazy as the page uses it: it keeps the loader it is given and calls it on the first draw.
const fakeLazy = (load) => ({ lazy: true, load })

test('a ready part is drawn at once once its chunk is here, never before', async () => {
  const Panel = () => null
  let fetches = 0
  const part = readyPart(async () => { fetches++; return { default: Panel } }, fakeLazy)
  assert.equal(part.now(), null, 'nothing before the chunk is fetched')
  assert.equal(part.lazy.lazy, true)
  const first = part.load()
  const second = part.load()
  assert.equal(first, second, 'one fetch for the warm-up and the first draw alike')
  await first
  assert.equal(fetches, 1)
  assert.equal(part.now(), Panel, 'the component itself once it is here: no suspended first draw')
  // The lazy component's own loader is the same remembering fetch: a first draw before the warm-up keeps the part too.
  const other = readyPart(async () => ({ default: Panel }), fakeLazy)
  await other.lazy.load()
  assert.equal(other.now(), Panel)
})

test('a chunk that failed to load is fetched again next time, and is not taken as here', async () => {
  const Panel = () => null
  let tries = 0
  const part = readyPart(async () => { tries++; if (tries === 1) throw new Error('offline'); return { default: Panel } }, fakeLazy)
  await assert.rejects(part.load(), /offline/)
  assert.equal(part.now(), null)
  await part.load()
  assert.equal(tries, 2)
  assert.equal(part.now(), Panel)
})

test('Ask Slatebox beside a board or a slate is a ready part, warmed early, with its column kept while it loads', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const workshopTalk = readyPart\(loadWorkshopConversation, React\.lazy\)/)
  assert.match(canvas, /const nativeTalk = readyPart\(loadNativeConversation, React\.lazy\)/)
  // chosen once per mount: the loaded part when it is here, the lazy one otherwise (never a remount)
  assert.match(canvas, /function WorkshopConversation\(props\) \{\n\s+const \[Part\] = React\.useState\(\(\) => workshopTalk\.now\(\) \?\? workshopTalk\.lazy\)/)
  assert.match(canvas, /function NativeCanvasConversation\(props\) \{\n\s+const \[Part\] = React\.useState\(\(\) => nativeTalk\.now\(\) \?\? nativeTalk\.lazy\)/)
  assert.doesNotMatch(canvas, /React\.lazy\(load(Workshop|Native)Conversation\)/)
  // warmed as soon as the slate holds a board (and when the page is idle), so a join finds it here
  assert.match(canvas, /useEffect\(\(\) => \{ if \(workshopSlate\) workshopTalk\.load\(\)/)
  assert.match(canvas, /const go = \(\) => \{ nativeTalk\.load\(\)/)
  // while it loads, its column on a wide screen is kept: the same width as the panel's own
  assert.match(canvas, /<React\.Suspense fallback=\{<ConversationRoom \/>\}><WorkshopConversation key=\{id\}/)
  assert.match(canvas, /<React\.Suspense fallback=\{<ConversationRoom \/>\}><NativeCanvasConversation key=\{id\}/)
  const room = canvas.match(/const CONVERSATION_ROOM_SX = \{ flexShrink: 0, '@media \(min-width:(\d+)px\)': \{ width: (\d+) \} \}/)
  assert.ok(room, 'the kept column')
  const panel = app('imports/ui/components/ConversationPanel.jsx')
  assert.match(panel, new RegExp(`const wide = '@media \\(min-width:${room[1]}px\\)'`), 'the panel goes beside the canvas from the same width')
  assert.match(panel, new RegExp(`\\[wide\\]:\\{width:${room[2]},`), 'and is as wide as the column kept for it')
})

test("the + dock's shapes are a component of their own, not one made while the dock draws", () => {
  const dock = app('imports/ui/components/node/QuickNodeActions.jsx')
  assert.doesNotMatch(dock, /function MappedShapes/)
  assert.doesNotMatch(dock, /no-unstable-nested-components/)
  // declared at the top level of the module, before the dock
  const row = dock.indexOf('\nfunction ShapeRow(')
  assert.ok(row > 0 && row < dock.indexOf('export default function QuickNodeActions('), 'ShapeRow is module-level')
  assert.match(dock, /icon=\{<ShapeRow shapes=\{action\.shapes\} color=\{baseOpts\.backgroundColor\} onPick=\{addNode\} \/>\}/)
})

test("a failed spec keeps each page's address and accessibility tree from before the clean-up deletes its accounts", () => {
  // Playwright's error-context.md reads the page after the clean-up: an owner deleted with their slate showed
  // 'This slate is private' there, which was not what the test saw (2026-12-17).
  const cleanup = readFileSync(join(root, 'scripts/spec-cleanup.mjs'), 'utf8')
  const kept = cleanup.indexOf("ariaSnapshot({ timeout: 3000 })")
  assert.ok(kept > 0, 'the tree is read')
  assert.match(cleanup, /writeFileSync\(testInfo\.outputPath\(`before-cleanup-\$\{i\}\.md`\), `\$\{open\.url\(\)\}/)
  assert.ok(kept < cleanup.indexOf('for (const open of context.pages()) await deleteAccountOn(open)'), 'before any account is deleted')
})
