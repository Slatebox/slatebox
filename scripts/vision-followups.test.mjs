// Vision follow-ups (audit 2026-12-06, from the PROD vision rebind of 2026-12-05):
//   1. A roster picture the agent did not read answered 502. Cloudflare, in front of the API, answers a 502 with its own
//      page, so an HTTP or MCP caller got no message (TEST probe: status 502, body null; the picture import's 503 kept
//      its words). It answers 503 now, with words that say what to do, and retryAfter when trying again can help; the
//      Add a class dialog shows the words and Try again with the same picture.
//   2. "ai-control: unknown surface infographic-hero" (and personal.build, start.build): the meter asks AI control with
//      the feature an action is metered under, which is not always a request feature. A meter feature now names the
//      row that lists it, instead of falling to the conversation's choice.
// Run: node --test scripts/vision-followups.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { photoProblem } from '../web/app/server/roster/photo.mjs'
import { METER_FEATURE_SURFACES, REQUEST_FEATURES, SURFACES, surfaceForRequest } from '../web/app/server/ai-control/catalogue.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('1. a failed roster read is never a 502, and keeps its words', () => {
  const failed = photoProblem({ abort: true, abortMessage: 'Sorry, I ran into a problem. socket hang up.', failure: 'other' })
  assert.equal(failed.status, 503)
  assert.equal(failed.code, 'agent_unavailable')
  assert.equal(failed.message, 'Sorry, I ran into a problem. socket hang up.')
  assert.equal(failed.retryAfter, 5, 'a failure trying again can help with says so')
  const silent = photoProblem({ abort: true })
  assert.equal(silent.status, 503)
  assert.match(silent.message, /could not read the picture just now\. Try again in a moment, or type the names\./)
  assert.equal(silent.retryAfter, 5)
})

test('1. a model that cannot read pictures, a school or an administrator: no retry offered', () => {
  const vision = photoProblem({ abort: true, abortMessage: 'Qwen3 235B (this server\'s model) cannot read images. Choose another model for reading roster pictures in your AI settings.', fallbackBlocked: true, capability: 'vision', failure: 'config' })
  assert.equal(vision.status, 503)
  assert.match(vision.message, /cannot read images/)
  assert.equal(vision.retryAfter, undefined)
  const school = photoProblem({ abort: true, code: 'classroom_blocked', abortMessage: 'Your school turned agents off.' })
  assert.deepEqual([school.status, school.code, school.message], [403, 'classroom_blocked', 'Your school turned agents off.'])
  const off = photoProblem({ abort: true, disabled: true, abortMessage: 'Turned off by your administrator.' })
  assert.deepEqual([off.status, off.code, off.retryAfter], [403, 'feature_off', undefined])
})

test('1. the server path throws photoProblem, and no roster status is 502 any more', () => {
  const meteor = read('web/app/server/roster/meteor.js')
  assert.match(meteor, /if \(response\?\.abort\) throw photoProblem\(response\)/)
  assert.doesNotMatch(read('web/app/server/roster/photo.mjs') + meteor, /problem\(\s*502|\? 403 : 502/)
})

test('1. the dialog shows the words and offers Try again with the same picture when the server says it can help', async () => {
  const page = read('web/app/imports/ui/pages/Classes.jsx')
  assert.match(page, /if \(photoRetryable\(error\)\) setRetryPhoto\(file\)/)
  assert.match(page, /onClick=\{\(\) => readPicture\(retryPhoto\)\} data-classes-photo-retry="">Try again<\/Button>/)
  // the rule itself (the page module needs Meteor and React, so its one-line rule is read and run here)
  const rule = page.match(/export const photoRetryable = (\(error\) => [\s\S]*?)\n(?:\n|const|export|function)/)[1]
  const photoRetryable = new Function(`return ${rule}`)()
  assert.equal(photoRetryable({ error: 'agent_unavailable', reason: 'x', details: { status: 503, retryAfter: 5 } }), true)
  assert.equal(photoRetryable({ error: 'agent_unavailable', reason: 'cannot read images', details: { status: 503 } }), false)
  assert.equal(photoRetryable({ error: 'agent_allowance', details: { status: 402 } }), false)
  assert.equal(photoRetryable(new Error('Network request failed')), true)
})

test('2. every meter feature names a surface, and none is looked up as the conversation by default', () => {
  const warned = []
  const warn = console.warn
  console.warn = (text) => warned.push(text)
  try {
    for (const row of SURFACES.filter((s) => !s.builtinOnly)) {
      for (const feature of row.meterFeatures) {
        const at = surfaceForRequest(feature)
        assert.equal(at, Object.hasOwn(REQUEST_FEATURES, feature) ? REQUEST_FEATURES[feature] : row.id, feature)
      }
    }
  } finally {
    console.warn = warn
  }
  assert.deepEqual(warned, [])
  assert.equal(surfaceForRequest('infographic-hero'), 'images.accent')
  assert.equal(surfaceForRequest('personal.build'), 'workshop.draft')
  assert.equal(METER_FEATURE_SURFACES['start.build'], 'workshop.draft')
})

test('2. request features keep their own rows (a meter feature never moves one)', () => {
  for (const [feature, id] of Object.entries(REQUEST_FEATURES)) assert.equal(surfaceForRequest(feature), id, feature)
  assert.equal(Object.keys(METER_FEATURE_SURFACES).some((f) => Object.hasOwn(REQUEST_FEATURES, f)), false)
})
