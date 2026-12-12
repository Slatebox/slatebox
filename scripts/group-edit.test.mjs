// Editing inside a group on the canvas (owner report 2026-12-07, on a copy of the SOC 2 path infographic: "how do I
// edit these individually?"). The engine enters a group and draws its dots (slateboxjs group-editing); the page:
//   - loads the engine's stylesheet, so a line's ends are hidden until the line is hovered or selected (they showed
//     on every step line and caught the pointer, so a drag off a badge pulled the line off the next one);
//   - keeps plug dots off the paper under other notes (a section card, a frame, the page, artwork);
//   - names the note being edited inside the group in a chip at the top of the canvas, with Exit group (Esc).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { UNPLUGGED_ROLES, groupCrumbName, mergeNoteLimits, roleNoteLimits } from '../web/app/imports/api/common/group-edit.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('the paper under other notes shows no plug dots; what sits on it keeps them', () => {
  for (const role of ['card', 'frame', 'background', 'backdrop', 'art', 'hero', 'divider']) {
    assert.deepEqual(roleNoteLimits({ options: { sbRole: role } }), { canConnect: false }, role)
  }
  for (const role of ['icon', 'badge', 'title', 'body', 'label', 'stat', 'callout', undefined]) {
    assert.equal(roleNoteLimits({ options: { sbRole: role } }), null, String(role))
  }
  assert.equal(roleNoteLimits(null), null)
  assert.ok(Object.isFrozen(UNPLUGGED_ROLES))
})

test('a note keeps every limit that applies, later ones winning (role, then a phone, then a kept note)', () => {
  assert.equal(mergeNoteLimits(null, false, null), null)
  assert.deepEqual(mergeNoteLimits({ canConnect: false }, null, null), { canConnect: false })
  assert.deepEqual(mergeNoteLimits(null, { canConnect: false, canRotate: false }, { canMove: false }), { canConnect: false, canRotate: false, canMove: false })
  assert.deepEqual(mergeNoteLimits({ canConnect: false }, false, { canConnect: true }), { canConnect: true })
  assert.ok(Object.isFrozen(mergeNoteLimits({ canConnect: false })))
})

test('the chip names the note inside the group by its words, short', () => {
  assert.equal(groupCrumbName({ options: { text: 'Pick criteria' } }), 'Pick criteria')
  assert.equal(groupCrumbName({ options: { text: '  Map\n controls ' } }), 'Map controls')
  assert.equal(groupCrumbName({ options: { text: '' } }), null)
  assert.equal(groupCrumbName({ options: {} }), null)
  const long = groupCrumbName({ options: { text: 'Choose the Trust Services Criteria that fit what you sell' } })
  assert.ok(long.length <= 32 && long.endsWith('…'), long)
})

test('the page loads the engine stylesheet first, and keeps notes flat on hover', () => {
  const main = app('client/main.jsx')
  const css = main.indexOf("import 'slateboxjs/dist/slateboxjs.css'")
  assert.ok(css > 0, 'client/main.jsx imports the engine stylesheet')
  assert.ok(css < main.indexOf("import App from '../imports/ui/App'"), 'before the app (its main.css overrides it)')
  assert.match(app('imports/ui/common/main.css'), /#slateCanvas g\[data-node-id\]:hover \{ filter: none; \}/)
})

test('the canvas hears the group entered and left, and the bar shows the chip with Exit group', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /onGroupEntered: \(groupId\) => setEnteredGroup\(groupId\)/)
  assert.match(canvas, /return mergeNoteLimits\(roleNoteLimits\(node\), onPhoneRef\.current && !phoneLineLifted\.current && PHONE_NOTE_LIMITS, maintained\)/)
  assert.match(canvas, /<StyleBar [^>]*enteredGroup=\{enteredGroup\}/s)
  const bar = app('imports/ui/components/stylebar/StyleBar.jsx')
  assert.match(bar, /className="sb-group-crumb" role="status"/)
  assert.match(bar, /onClick=\{\(\) => slate\?\.exitGroup\?\.\(\)\}/)
  assert.match(bar, /Exit group <kbd>Esc<\/kbd>/)
  assert.match(app('imports/ui/components/stylebar/bar.css'), /\.sb-group-crumb \{[^}]*min-height: 44px;/)
})

test('a slate opened in place (a drill link, the trail) starts outside any group: no chip left from the old one', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  const destroy = canvas.indexOf('slate.current?.destroy?.()\n    // The new slate starts outside any group')
  assert.ok(destroy > 0, 'the old slate is destroyed before the new one')
  const reset = canvas.indexOf('setEnteredGroup(null)', destroy)
  assert.ok(reset > destroy && reset < canvas.indexOf('slate.current = await createSlate(', destroy), 'the chip clears before the new slate is made')
})

test('the engine stylesheet does not crop the minimap on a narrow screen (its 768px clamp is undone at the map size)', () => {
  assert.match(app('imports/ui/common/main.css'), /@media ?\(max-width:768px\)\{#slateCanvas \.slateboxjs-birdseye\{width:200px!important;height:150px!important\}\}/)
  // The app keeps the engine's default minimap size (no sizeOfbirdsEye), which the rule above matches.
  assert.doesNotMatch(app('imports/api/client/createSlate.js'), /sizeOfbirdsEye/)
})
