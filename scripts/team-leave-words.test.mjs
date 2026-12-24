// Leaving a team (1224): the window says the slates made in it, private ones too, stay with it and go to its owner;
// after the full load that follows, "You left <team>." is said once. Removal has a window and words of its own.
// Run: node --test scripts/team-leave-words.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leftTeamWords, sayAfterReload, takeAfterReloadMessage } from '../web/app/imports/ui/common/after-reload-message.mjs'
import { holdTeamReload, teamReloadHeld, teamWatch } from '../web/app/imports/ui/common/team-reload.js'
import { leaveFailedWords, leaveTeam } from '../web/app/imports/ui/components/teams/leave-team.mjs'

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

// the page's own watch of the account (InitSubscriptions.jsx): a change of team reloads the page unless that is held
function watchedPage(orgId) {
  const page = { reloads: 0, seen: { userId: 'mia', orgId } }
  page.teamIs = (next) => {
    const step = teamWatch(page.seen, { userId: 'mia', orgId: next, userLoaded: true, meReady: true })
    page.seen = step.seen
    if (step.reload) page.reloads += 1
  }
  return page
}

// leaving, with the account's team gone from the page before the server's answer is here
async function leaving({ next = null, refused = null, hold = holdTeamReload } = {}) {
  const page = watchedPage('printers'), storage = memory(), steps = []
  let release = null
  const answer = await leaveTeam({
    leave: async () => {
      if (refused) throw refused
      page.teamIs(next)
      await new Promise(setImmediate)
    },
    hold: () => { release = hold(); return release },
    say: () => { steps.push('said'); sayAfterReload(storage, leftTeamWords('Printers Guild')) },
    go: () => { steps.push('gone') },
  }).then(() => null, (error) => error)
  const held = teamReloadHeld()
  release() // (the full load does this in a browser)
  return { page, storage, steps, answer, held }
}

test('the team is gone from the page before the answer is here: the sentence is kept first, then the person goes on', async () => {
  for (const next of [null, 'their-other-team']) {
    const { page, storage, steps, held } = await leaving({ next })
    assert.deepEqual([page.reloads, steps, held], [0, ['said', 'gone'], true], `now in: ${next}`)
    assert.equal(takeAfterReloadMessage(storage), 'You left Printers Guild.')
    // without the hold the page loads again by itself in the middle
    assert.equal((await leaving({ next, hold: () => () => {} })).page.reloads, 1, `now in: ${next}`)
  }
})

test('leaving refused: nothing is said, and a later change of team loads the page again as ever', async () => {
  const error = new Error('The owner cannot leave.')
  const { page, storage, steps, answer, held } = await leaving({ refused: error })
  assert.deepEqual([answer, steps, held, takeAfterReloadMessage(storage)], [error, [], false, ''])
  page.teamIs('another')
  assert.equal(page.reloads, 1)
})

test('leaving failed: the server\'s own reason, and "try again" when it broke off without one', () => {
  // as Meteor hands them to the page: a refusal of ours, a server that broke off, a lost connection
  assert.equal(leaveFailedWords({ error: 'owner-stays', reason: 'The owner stays with the team.', message: 'The owner stays with the team. [owner-stays]' }), 'The owner stays with the team.')
  for (const error of [{ error: 500, reason: 'Internal server error', message: 'Internal server error [500]' }, new Error('Connection lost'), undefined]) assert.equal(leaveFailedWords(error), 'Leaving the team did not finish. Try again.')
  assert.match(read('imports/ui/components/teams/ManageOrganization.jsx'), /say\(leaveFailedWords\(error\), 'error'\)/)
})

test('the leave window\'s words, the message after it, and the remove window untouched', () => {
  const page = read('imports/ui/components/teams/ManageOrganization.jsx')
  assert.match(page, /The slates you made in \{org\?\.name\}, private ones too, stay with it: they go to its owner\./)
  assert.match(page, /await leaveTeam\(\{\n\s+leave: \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.teams\.leave, org\._id\),\n\s+hold: holdTeamReload,\n\s+say: \(\) => sayAfterReload\(window\.sessionStorage, leftTeamWords\(org\.name\)\),\n\s+go: \(\) => window\.location\.assign\('\/'\),\n\s+\}\)/)
  assert.match(read('imports/ui/Main.jsx'), /const said = takeAfterReloadMessage\(window\.sessionStorage\)\n\s+if \(said\) setGlobalMessage\(/)
  assert.doesNotMatch(read('imports/ui/components/teams/remove-member-model.mjs'), /go to its owner/, 'removal has its own words')
})

test('the tab that deleted its team keeps its own answer: a later "was deleted" sentence does not replace it', async () => {
  const { afterReloadWaiting } = await import('../web/app/imports/ui/common/after-reload-message.mjs')
  const storage = memory()
  assert.equal(afterReloadWaiting(storage), false)
  sayAfterReload(storage, 'The team and your slates in it are removed. Afterwards, sign in with your password.')
  assert.equal(afterReloadWaiting(storage), true)
  // a long sentence (a long team name and five ways in) is kept whole up to 400 letters
  const long = `${'A'.repeat(150)} was deleted, and its single sign-on with it. ${'b'.repeat(200)}`
  const kept = memory()
  sayAfterReload(kept, long)
  assert.equal(takeAfterReloadMessage(kept), long.slice(0, 400))
  assert.ok(long.length > 300)
  assert.equal(afterReloadWaiting({ getItem: () => { throw new Error('private mode') } }), false)
  // the watcher and the page ask it before they say the shorter sentence
  assert.match(read('imports/ui/sso/sso.jsx'), /if \(ended\) sayEndedAfterReload\(window\.sessionStorage, message\.error\.reason\)/)
  assert.match(read('imports/ui/Main.jsx'), /if \(error\?\.details\?\.ended && error\.reason && !answerShownFor\(error\.reason\)\) setGlobalMessage\(/)
})

test('the deleting tab\'s answer, already shown at this load, is said again when a refused session reloads the tab', async () => {
  const { sayEndedAfterReload, namesSameWays, answerShownFor } = await import('../web/app/imports/ui/common/after-reload-message.mjs')
  const ways = 'Afterwards, sign in with your password or a link sent to your email address.'
  const answer = `The team and your slates in it are removed. Your account stays. ${ways}`
  const ended = `Walk team was deleted, and its single sign-on with it. ${ways}`
  // waiting, not shown yet: it stays
  const waiting = memory()
  sayAfterReload(waiting, answer)
  sayEndedAfterReload(waiting, ended)
  assert.equal(takeAfterReloadMessage(waiting), answer)
  // that take was this load's: the refusal after it says the answer again for the next load, not the shorter sentence
  const next = memory()
  sayEndedAfterReload(next, ended)
  assert.equal(takeAfterReloadMessage(next), answer)
  // a message shown at this load that names other ways (or none) is no answer: the refusal says itself
  assert.equal(namesSameWays('You left Printers Guild.', ended), false)
  assert.equal(namesSameWays(answer, 'Your session ended.'), false, 'a refusal with no ways matches nothing')
  assert.equal(answerShownFor(`Other team was deleted, and its single sign-on with it. Afterwards, ask this server's administrator.`), '')
  const other = memory()
  sayEndedAfterReload(other, `Other team was deleted, and its single sign-on with it. Afterwards, ask this server's administrator.`)
  assert.match(takeAfterReloadMessage(other), /^Other team was deleted/)
  // a long message (the answer with its ways) stays 20 seconds, a short one 10
  assert.match(read('imports/ui/Main.jsx'), /autoHide: said\.length > 120 \? 20000 : 10000/)
})
