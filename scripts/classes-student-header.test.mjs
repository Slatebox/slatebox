// After "Stay signed in" on a shared device, the student lands on /classes. The page says who is signed in by
// their shown name (a student's first name, never the made-up class-… username) and offers a clear way back to
// their own slates. (card "small four", item 2, 2026-12-24) — reads the source, like class-card-signin.test.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const src = readFileSync(new URL('../web/app/imports/ui/pages/Classes.jsx', import.meta.url), 'utf8')

test('a student on /classes sees who is signed in, by their shown name (never class-…)', () => {
  assert.match(src, /import \{ signedInName \} from '\.\.\/classes\/signed-in-name\.mjs'/, 'uses signedInName: a student\'s first name, never class-…')
  assert.match(src, /const me = signedInName\(Meteor\.user\(\)\)/, 'computes who is signed in here')
  assert.match(src, /data-classes-whoami=""[^>]*>Signed in as \{me\}/, 'shows "Signed in as <name>" for a student')
  assert.match(src, /student && me && me !== 'your account' &&[\s\S]*?data-classes-whoami/, 'leaves the line out when there is no real name (the "your account" fallback)')
})

test('a student on /classes has a "Back to my slates" button to their own slates', () => {
  const m = src.match(/const actions = student \? \(([\s\S]*?)\) : \(/)
  assert.ok(m, 'students get their own actions')
  const actions = m[1]
  assert.match(actions, /Back to my slates/, 'the student action is Back to my slates')
  assert.match(actions, /to="\/"/, 'it links to their slates (/)')
  assert.match(actions, /data-classes-my-slates/, 'with a test hook')
})
