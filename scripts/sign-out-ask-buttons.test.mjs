// The "Sign out? You have changes that are not saved yet" question makes Staying the clear, filled choice and
// Sign out the quieter outlined one, so a held Enter does not throw away unsaved work. The shared Confirm dialog
// honors a per-action `variant`, defaulting to outlined so every other dialog is unchanged.
// (card "small four", item 1, 2026-12-24) — reads the source, like class-card-signin.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const signOutSrc = readFileSync(new URL('../web/app/imports/api/client/signOut.js', import.meta.url), 'utf8')
const confirmSrc = readFileSync(new URL('../web/app/imports/ui/common/confirm/Confirm.jsx', import.meta.url), 'utf8')

test('the unsaved sign-out question: "Stay signed in" is filled, "Sign out" is outlined', () => {
  const m = signOutSrc.match(/title: 'Sign out\?'[\s\S]*?actionItems:\s*\[([\s\S]*?)\]\s*\}\)/)
  assert.ok(m, 'the Sign out? dialog lists its action buttons')
  const items = m[1]
  const stay = items.match(/\{[^{}]*key: 'stay'[^{}]*\}/)[0]
  const signout = items.match(/\{[^{}]*key: 'signout'[^{}]*\}/)[0]
  assert.match(stay, /variant: 'contained'/, 'Stay signed in is the filled (contained) button')
  assert.ok(!/variant:/.test(signout), 'Sign out carries no variant, so it stays the outlined default')
})

test('the Confirm dialog renders each action\'s variant, defaulting to outlined', () => {
  assert.match(confirmSrc, /variant=\{a\.variant \|\| 'outlined'\}/,
    'Confirm honors a per-action variant and defaults to outlined, so other dialogs are unchanged')
})
