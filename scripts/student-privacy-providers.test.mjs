// Guards docs/education/student-privacy.md against the shipped provider presets.
//
// The school privacy page must name every company a student's or teacher's request
// can reach. This test reads web/app/server/ai-control/provider-presets.mjs and fails
// when a preset names a company the page does not account for, so adding a provider to
// the code forces a decision: name it on the page, or mark it here as admin-only
// (reached only when an administrator binds it, covered by the page's "Other agent
// providers a school's admin turns on" row) or self-hosted (no outside company).
//
// It can only see the presets in the repo, NOT a binding an administrator sets by hand
// on Cloud. That gap is held by docs/ai-provider-rollout.md: "Changing a provider on
// Cloud: update docs/education/student-privacy.md first."

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(repoRoot, p), 'utf8')

const presetsSrc = read('web/app/server/ai-control/provider-presets.mjs')
const page = read('docs/education/student-privacy.md')

// Every preset id in the file, from preset('<id>', ...).
const presetIds = [...presetsSrc.matchAll(/preset\('([a-z0-9-]+)'/g)].map((m) => m[1])
assert.ok(presetIds.length >= 10, `expected to read the presets, found ${presetIds.length}`)

// What each preset id resolves to for the school page:
//   a company name  -> that word must appear on the page (a default-reachable company)
//   'admin-only'    -> reached only when an admin binds it (the page's catch-all row covers it)
//   'self-hosted'   -> the person supplies the endpoint; no outside company
const COMPANY_OF = {
  meta: 'Meta',
  openai: 'OpenAI',
  deepinfra: 'DeepInfra',
  gemini: 'Google',
  'openai-realtime': 'OpenAI',
  'gemini-live': 'Google',
  'deepgram-live': 'Deepgram',
  'openai-transcribe': 'OpenAI',
  anthropic: 'admin-only',
  together: 'admin-only',
  groq: 'admin-only',
  fireworks: 'admin-only',
  openrouter: 'admin-only',
  mistral: 'admin-only',
  xai: 'admin-only',
  'whisper-local': 'self-hosted',
  other: 'self-hosted',
}

// Services beside the models that are reached by default and must stay named on the page.
const REQUIRED_SERVICES = ['Stability AI', 'The Noun Project', 'Google', 'Deepgram', 'Daily', 'Mailgun', 'Cloudflare', 'Amazon Web Services', 'Stripe']

test('every provider preset is accounted for on the student privacy page', () => {
  for (const id of presetIds) {
    const resolved = COMPANY_OF[id]
    assert.ok(
      resolved,
      `provider preset '${id}' is new: name its company on docs/education/student-privacy.md and add it to COMPANY_OF here, or mark it 'admin-only' / 'self-hosted'`,
    )
    if (resolved !== 'admin-only' && resolved !== 'self-hosted') {
      assert.ok(
        page.includes(resolved),
        `preset '${id}' can be reached by default but its company (${resolved}) is not named on docs/education/student-privacy.md`,
      )
    }
  }
})

test('the default services beside the models are named on the page', () => {
  for (const name of REQUIRED_SERVICES) {
    assert.ok(page.includes(name), `${name} is not named on docs/education/student-privacy.md`)
  }
})

test('no placeholder rows are left on the page', () => {
  assert.ok(!/to be named/i.test(page), 'student-privacy.md still has a "to be named" placeholder')
})
