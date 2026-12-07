// meta402 (PROD 2026-12-06): Meta answered every Muse Ember call HTTP 402 billing_error (team monthly spend limit).
// A part with no fallback model of its own never asked the default model, because req.js classed 402 as 'other' and
// its built-in fallback asks the default model only for 'infra'. A provider's billing refusal is the service failing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fallbackFits, providerFailureKind } from '../web/app/server/methods/ai/ai-fallback.mjs'
import { isRetryableProviderFailure } from '../web/app/server/methods/ai/provider.mjs'

test('a provider billing refusal (402) is a service failure, so the default model is asked once', () => {
  assert.equal(providerFailureKind(402), 'infra')
})

test('5xx, 429, 408 and no status stay service failures; other 4xx stay other', () => {
  for (const s of [500, 502, 503, 529, 429, 408, undefined, null]) assert.equal(providerFailureKind(s), 'infra', String(s))
  for (const s of [400, 401, 403, 404, 422]) assert.equal(providerFailureKind(s), 'other', String(s))
})

test('a part with its own fallback model still falls back on a 402', () => {
  const first = { abort: true, failure: providerFailureKind(402) }
  assert.equal(fallbackFits(first, {}), true)
})

test('req.js classes provider errors with providerFailureKind and does not retry a 402 on the same provider', () => {
  const src = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')
  assert.match(src, /failure: providerFailureKind\(responseStatus\)/)
  assert.doesNotMatch(src, /responseStatus === 408 \? 'infra' : 'other'/)
  assert.equal(isRetryableProviderFailure(402, 'Muse Ember from Meta (Muse) returned an error (HTTP 402)'), false)
})
