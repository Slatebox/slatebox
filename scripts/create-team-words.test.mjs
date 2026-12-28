// A team made while its invitations could not be sent: the team stands, and its page says what happened.
// Run: node --test scripts/create-team-words.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inviteSentWords, refusedIn, teamMadeNotInvited } from '../web/app/imports/ui/components/teams/create-team-words.mjs'
import { afterReloadShown, leftTeamWords, sayAfterReload, takeAfterReloadMessage } from '../web/app/imports/ui/common/after-reload-message.mjs'

const read = (file) => readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8')
const memory = () => { const rows = new Map(); return { setItem: (k, v) => rows.set(k, v), getItem: (k) => rows.get(k) ?? null, removeItem: (k) => rows.delete(k) } }
const REASON = 'cleo@local.invalid: This person is already in another team on this server, and people here are in one team at a time.'

test('the sentence: the team is there, then the reason', () => {
  assert.equal(teamMadeNotInvited('Printers Guild', { reason: REASON }), `Printers Guild is ready, but not everyone was invited. ${REASON}`)
  assert.equal(teamMadeNotInvited('Printers Guild', new Error('socket')), 'Printers Guild is ready, but not everyone was invited. Try again from the team page.')
  assert.equal(teamMadeNotInvited('', null), 'Your team is ready, but not everyone was invited. Try again from the team page.')
})

test('an answer that names refused addresses is said the same way; one that names nobody says nothing', () => {
  assert.equal(teamMadeNotInvited('Printers Guild', refusedIn({ sent: 1, refused: ['a: no.', 'b: no.'] })), 'Printers Guild is ready, but not everyone was invited. a: no. b: no.')
  for (const all of [undefined, true, { success: true, sent: 2 }, { sent: 2, refused: [] }]) assert.equal(refusedIn(all), null)
})

test('after a full load it is said whole and as a warning, once; leaving a team is said as before', () => {
  const storage = memory()
  const text = teamMadeNotInvited('Printers Guild', { reason: REASON })
  sayAfterReload(storage, text, 'warning')
  assert.deepEqual(afterReloadShown(takeAfterReloadMessage(storage)), { text, severity: 'warning' })
  assert.equal(takeAfterReloadMessage(storage), '')
  sayAfterReload(storage, leftTeamWords('Printers Guild'))
  assert.deepEqual(afterReloadShown(takeAfterReloadMessage(storage)), { text: 'You left Printers Guild.', severity: 'success' })
})

test('the form: refused invitations never read as a team that was not made, and never leave the form standing on a made team', () => {
  const form = read('components/teams/CreateOrganization.jsx')
  const finalize = form.slice(form.indexOf('async function finalize()'), form.indexOf('const handleNext'))
  const caught = finalize.indexOf('const text = teamMadeNotInvited(teamName, notSent)')
  assert.ok(caught > finalize.indexOf('methods.users.invite'), 'the invitations have their own answer')
  assert.match(finalize, /\}\)\.then\(\(answer\) => \{ notSent = refusedIn\(answer\) \}, \(err\) => \{ notSent = err \}\)/)
  assert.ok(caught < finalize.indexOf('setCurrentInvites([])'), 'and the flow goes on: the list is emptied, the team page opens')
  assert.match(finalize, /if \(another\) sayAfterReload\(window\.sessionStorage, text, 'warning'\)\n\s+else setGlobalMessage\(\{ visible: true, isSnackBar: true, text, severity: 'warning'/)
  assert.match(finalize, /setWarningText\(`The team could not be made: \$\{err\.reason \|\| err\.message\}`\)/)
  assert.match(read('Main.jsx'), /if \(said\) setGlobalMessage\(\{ visible: true, isSnackBar: true, \.\.\.afterReloadShown\(said\), autoHide: said\.length > 120 \? 20000 : 10000 \}\)/)
})

test('the team page says how many invitations went out, and names each refused address', () => {
  assert.equal(inviteSentWords({ sent: 2 }), '2 invitations sent.')
  assert.equal(inviteSentWords({ sent: 0 }), 'These invitations were already sent.')
  assert.equal(inviteSentWords({ sent: 1, refused: ['b@x.invalid: one.', 'c@x.invalid: two.'] }), 'Invitation sent. Not sent: b@x.invalid: one. c@x.invalid: two.')
  assert.equal(inviteSentWords({ sent: 0, refused: ['c@x.invalid: one.'] }), 'Nothing new was sent. c@x.invalid: one.')
})
