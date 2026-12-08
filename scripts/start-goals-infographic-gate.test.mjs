import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INFOGRAPHIC_CHIP_PREVIEW_ENVS, infographicStartChipOn, startGoals } from '../web/app/imports/api/common/start-goals.mjs'
import { PREVIEW_ENVS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { HELD_LIBRARY_INFOGRAPHICS, LIBRARY_INFOGRAPHICS, seededLibraryInfographics } from '../web/app/imports/api/common/library-infographics/index.mjs'

// Train c11 next 2 gate (coordinator, 2026-12-06): until the infographic Keep fix ships, PROD shows no infographic start
// chip and keeps the built-in infographics held; TEST (a preview server) still shows the chips for its walks.

test('the infographic start chips are off unless set, on a preview server, and an explicit setting wins', () => {
  for (const env of [undefined, 'prod', 'production', 'selfhost', 'cloud']) assert.equal(infographicStartChipOn({ env }), false, String(env))
  assert.equal(infographicStartChipOn(undefined), false)
  for (const env of ['dev', 'test', 'stage']) assert.equal(infographicStartChipOn({ env }), true, env)
  assert.equal(infographicStartChipOn({ env: 'prod', startGoals: { infographic: true } }), true)
  assert.equal(infographicStartChipOn({ env: 'test', startGoals: { infographic: false } }), false)
  assert.deepEqual([...INFOGRAPHIC_CHIP_PREVIEW_ENVS].sort(), [...PREVIEW_ENVS].sort(), 'the same preview envs as the library holds')
})

test('with the gate off the first turn offers no infographic goal; with it on (and infographics on) it does', () => {
  const ids = (on) => [...startGoals(on).shown, ...startGoals(on).more].map((goal) => goal.id)
  assert.ok(!ids({ infographics: true && infographicStartChipOn({ env: 'prod' }) }).includes('infographic'))
  assert.ok(ids({ infographics: true && infographicStartChipOn({ env: 'test' }) }).includes('infographic'))
  assert.ok(!ids({ infographics: false && infographicStartChipOn({ env: 'test' }) }).includes('infographic'), 'infographics off still hides it')
})

test('both infographic chips in the conversation read the gate', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(page, /infographics=\{infographicsHere\(\) && infographicStartChipHere\(\)\}/, 'the first turn goals')
  assert.match(page, /\{infographicsHere\(\) && infographicStartChipHere\(\) && <Button size="small" data-from-document-goal="infographic"/, 'Turn a document into an infographic')
})

// Restated (released 2026-12-06, owner/coordinator decision, train c11 t3, with fix/infographic-keep): the 8 built-in
// infographics are no longer held; production, self-host and previews all seed every one. The start chips stay gated
// by Meteor.settings.public.startGoals.infographic (a settings flip after PROD), above. Restated (catalog wave 3,
// 2026-12-06, owner-greenlit with no per-item review): six more built-ins, released the same way (14); wave 4 (2026-12-08, teachers and agents) brought it to 16.
test('the 16 built-in infographics are released: every server seeds every one', () => {
  assert.equal(LIBRARY_INFOGRAPHICS.length, 16)
  assert.equal(HELD_LIBRARY_INFOGRAPHICS.size, 0)
  for (const env of ['prod', 'production', 'selfhost', undefined, 'test']) assert.equal(seededLibraryInfographics(env).length, 16, String(env))
})
