// Leaving a team (1224): the window says the slates made in it, private ones too, stay with it and go to its owner;
// after the full load that follows, "You left <team>." is said once. Removal deletes those slates instead, so its window
// keeps its own words.
// Run: node --test scripts/team-leave-words.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leftTeamWords, sayAfterReload, takeAfterReloadMessage } from '../web/app/imports/ui/common/after-reload-message.mjs'

const read = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
const memory = () => { const rows = new Map(); return { setItem: (k, v) => rows.set(k, String(v)), getItem: (k) => (rows.has(k) ? rows.get(k) : null), removeItem: (k) => rows.delete(k) } }

test('"You left Printers Guild." is said once, on the load after leaving', () => {
  const storage = memory()
  assert.equal(takeAfterReloadMessage(storage), '')
  sayAfterReload(storage, leftTeamWords('Printers Guild'))
  assert.equal(takeAfterReloadMessage(storage), 'You left Printers Guild.')
  assert.equal(takeAfterReloadMessage(storage), '', 'once')
  const broken = { setItem: () => { throw new Error('private mode') }, getItem: () => { throw new Error('private mode') }, removeItem: () => {} }
  sayAfterReload(broken, 'x')
  assert.equal(takeAfterReloadMessage(broken), '')
  assert.equal(takeAfterReloadMessage(undefined), '')
})

test('the leave window\'s words, the message after it, and the remove window untouched', () => {
  const page = read('imports/ui/components/teams/ManageOrganization.jsx')
  assert.match(page, /The slates you made in \{org\?\.name\}, private ones too, stay with it: they go to its owner\./)
  assert.match(page, /await Meteor\.callAsync\(CONSTANTS\.methods\.teams\.leave, org\._id\)\n\s+sayAfterReload\(window\.sessionStorage, leftTeamWords\(org\.name\)\)\n\s+window\.location\.assign\('\/'\)/)
  assert.match(read('imports/ui/Main.jsx'), /const said = takeAfterReloadMessage\(window\.sessionStorage\)\n\s+if \(said\) setGlobalMessage\(/)
  assert.doesNotMatch(read('imports/ui/components/teams/remove-member-model.mjs'), /go to its owner/, 'removal deletes them: its own words')
})
