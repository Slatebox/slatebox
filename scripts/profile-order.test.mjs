import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planName } from '../web/app/imports/ui/common/planName.mjs'

// Profile opened on "Change Email" with the Danger Zone above Integrations (design walk 2026-12-21).
const profile = readFileSync(new URL('../web/app/imports/ui/pages/Profile.jsx', import.meta.url), 'utf8')
const tab = profile.slice(profile.indexOf('<TabPanel value={tabValue} index={1}>'), profile.indexOf('<TabPanel value={tabValue} index="sign-in">'))

test('the person first, the plan second, deleting the account last', () => {
  const at = ['data-profile-person', 'data-profile-plan', 'title="Change email"', 'data-profile-integrations', 'data-profile-server-admin', 'handleAccountDeletion', 'Would you like to remove your account?'].map((part) => {
    assert.ok(tab.includes(part), part)
    return tab.indexOf(part)
  })
  assert.deepEqual(at, [...at].sort((a, b) => a - b))
  assert.match(tab, /\{credits && \(\s*<AccountSection title="Your plan"/, 'no plan where nothing is sold, nor for a student')
})

test('the plan is named only when it is known', () => {
  assert.equal(planName(null), null)
  assert.equal(planName({ metered: false }), null)
  assert.equal(planName({ metered: true, proState: { active: true }, pro: true }), 'Slatebox Pro')
  assert.match(planName({ metered: true, proState: { pastDue: true } }), /card/)
  assert.equal(planName({ metered: true, education: true, pro: true }), 'Free Slatebox Pro for educators')
  assert.equal(planName({ metered: true, pro: true, proAvailable: true }), 'Pro features included', 'a team seat is never called free')
  assert.equal(planName({ metered: true, pro: false, proAvailable: true }), 'Slatebox Free')
  assert.equal(planName({ metered: true, pro: false, proAvailable: false }), null)
})
