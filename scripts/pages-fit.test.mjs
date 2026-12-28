import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { toolColor } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'

// Small faults seen on 2026-12-21: Integrations 614 px wide on a 390 px phone, a long
// name and its Connect button over the next card, the guest's header button on two lines, Profile's email empty and red.
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Integrations is never wider than the page: every grid round the tiles has one column that may shrink', () => {
  const page = read('enterprise/client/IntegrationsPage.jsx')
  assert.match(page, /const column = \{ display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)', minWidth: 0 \}/)
  for (const mark of ['data-integrations-page=""', 'data-integrations-panel=', 'data-integrations-category=', 'data-integrations-more="connected"']) {
    const line = page.split('\n').find((l) => l.includes(mark))
    assert.match(line, /sx=\{\{ \.\.\.column,/, mark)
  }
})

test('a long name ends inside its own tile', () => {
  const tile = read('enterprise/client/IntegrationsOverview.jsx')
  assert.match(tile, /flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)'/)
  assert.match(tile, /minWidth: 0, overflow: 'hidden', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2/, 'on a second line')
})

test("a guest's Save your work is one line, and says all of it to a screen reader", () => {
  const button = read('web/app/imports/ui/Main.jsx').match(/\{guest && <Button[\s\S]*?<\/Button>\}/)[0]
  assert.match(button, /aria-label="Save your work"/)
  assert.match(button, /whiteSpace: 'nowrap', flexShrink: 0/)
})

test("Profile shows the account's email when it arrives, and no error until the person types", () => {
  const profile = read('web/app/imports/ui/pages/Profile.jsx')
  assert.match(profile, /const accountEmail = useTracker\(/)
  assert.match(profile, /error=\{typedEmail !== null && !email\.includes\('@'\)\}/)
})

test('buttons that were hard to read: who may open a published presentation, Photos, a message\'s one way on, the icon search', () => {
  const file = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
  // published, the button only says who may open it: disabled, in the bar's own color
  assert.match(file('imports/ui/components/PresentSlate.jsx'), /toolColor\(curPresentation\?\.presentationControlsColorKey, \{ readable: currentPublished \}\)/)
  assert.deepEqual([toolColor('')['&.Mui-disabled'].opacity, toolColor('', { readable: true })['&.Mui-disabled'].opacity], [0.6, 1])
  // every choice under + has a picture
  const dock = file('imports/ui/components/node/QuickNodeActions.jsx')
  assert.match(dock, /key: 'photos', text: 'Photos', icon: ImageOutlined/)
  // "Confirm your email" keeps to one line beside the words, and stands under them on a phone
  const main = file('client/main.jsx')
  assert.match(main, /flexWrap: \{ xs: 'wrap', sm: 'nowrap' \}[^\n]*whiteSpace: \{ sm: 'nowrap' \}/)
  // the floating name of the first field has room above it
  assert.match(file('imports/ui/components/shapes/ShapeMaker.jsx'), /pt: 1\.25,\n\s+pb: 'max\(20px, env\(safe-area-inset-bottom\)\)'/)
})
