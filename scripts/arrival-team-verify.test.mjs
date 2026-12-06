// Business and team invites for a new sign-up (arrival-friction-2, LAUNCH-CRITICAL). The HN walk on PROD (2026-12-06,
// hn-journey/desktop/13a-business-app.png): /business?plan=monthly → /team → "Confirm your email address before you make
// a team." with only a Close button. The rule now (team-verify.mjs): an account makes its team at once and shares slates
// by link; on Slatebox Cloud, emailed invitations and paying for Business wait for a confirmed email (Pro paid with a card
// counts), with Resend verification email and I've verified as the way on.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { UNVERIFIED_REFUSALS, VERIFY_WORDS, teamAllows } from '../web/app/imports/ui/components/teams/team-verify.mjs'
import { BUSINESS_WALL_COPY, businessWall } from '../web/app/imports/ui/components/teams/business-wall.mjs'
import { TEAM_STEP } from '../web/app/imports/ui/components/billing/pay/pay-copy.mjs'
import { memberStatus } from '../web/app/imports/ui/components/teams/team-roles.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('the rule: a team at once; email invites and Business after the email is confirmed (Cloud only)', () => {
  assert.deepEqual(teamAllows('member'), { makeTeam: true, emailInvites: true, payBusiness: true })
  assert.deepEqual(teamAllows('unverified'), { makeTeam: true, emailInvites: false, payBusiness: false })
  assert.deepEqual(teamAllows('unverified', { proActive: true }), { makeTeam: true, emailInvites: false, payBusiness: true }, 'Pro paid with a card')
  assert.deepEqual(teamAllows('unverified', { cloud: false }), { makeTeam: true, emailInvites: true, payBusiness: true }, 'self-hosted: unchanged')
  for (const account of ['guest', 'signed-out', undefined]) assert.equal(teamAllows(account).makeTeam, false, String(account))
})

test('the way on is named: Resend verification email and I\'ve verified; nothing says only Close', () => {
  assert.equal(VERIFY_WORDS.resend, 'Resend verification email')
  assert.equal(VERIFY_WORDS.recheck, "I've verified")
  assert.match(VERIFY_WORDS.team, /make your team and share any slate by its link now/)
  assert.equal(TEAM_STEP.saveFirst, 'Save your work before you make a team.')
  assert.equal(Object.values(TEAM_STEP).some((t) => /Confirm your email address before you make a team/.test(t)), false)
  const unverified = businessWall({ pay: 'business', plan: 'monthly', here: true, account: 'unverified', prices: null })
  assert.equal(unverified.action, null)
  assert.match(unverified.next, /Make your team below now/)
  assert.equal(BUSINESS_WALL_COPY.action.unverified, undefined)
  for (const words of [...Object.values(VERIFY_WORDS).filter((w) => typeof w === 'string'), ...Object.values(UNVERIFIED_REFUSALS)]) {
    assert.doesNotMatch(words, /\bAI\b|colour|licence|organis/, words)
  }
})

test('the pages: /team makes the team with the panel above it; the sheet makes it too and waits only to pay', () => {
  const team = app('imports/ui/pages/Team.jsx')
  assert.match(team, /const blocked = user && !teamAllows\(account\)\.makeTeam/)
  assert.match(team, /<CreateOrganization privateBetaAccess inviteLater=\{confirming\} \/>/)
  assert.match(team, /\{confirming && <VerifyEmailPanel /)
  assert.doesNotMatch(team, /verify your email before making a/)
  const create = app('imports/ui/components/teams/CreateOrganization.jsx')
  assert.match(create, /const steps = inviteLater \? getSteps\(\)\.slice\(0, 1\) : getSteps\(\)/)
  // an unconfirmed Cloud account never sends invitations left over in the shared atom (the server would refuse after the team was made)
  assert.match(create, /if \(!inviteLater && currentInvites\.length\) \{\n\s*await Meteor\.callAsync\(CONSTANTS\.methods\.users\.invite/)
  const step = app('imports/ui/components/billing/pay/TeamStep.jsx')
  assert.match(step, /teamAllows\(wallAccount\(Meteor\.user\(\)\)\)\.makeTeam/)
  assert.doesNotMatch(step, /emails\?\.\[0\]\?\.verified/)
  const pane = app('imports/ui/components/billing/pay/BusinessPane.jsx')
  assert.match(pane, /if \(!canPay\) \{/)
  const invite = app('imports/ui/components/teams/InvitePeopleDialog.jsx')
  assert.match(invite, /\{!mayEmail && <VerifyEmailPanel lead=\{VERIFY_WORDS\.invite\}/)
  assert.match(invite, /disabled=\{sending \|\| !mayEmail \|\|/)
  const panel = app('imports/ui/components/teams/VerifyEmailPanel.jsx')
  assert.match(panel, /Meteor\.callAsync\(CONSTANTS\.methods\.users\.sendVerification\)/)
  assert.match(panel, /data-verify-recheck/)
})

test('the server holds the same rule: users.invite and business.checkout refuse an unconfirmed email', () => {
  const users = app('server/methods/users.js')
  const invite = users.slice(users.indexOf('async function inviteTeam('), users.indexOf('method[CONSTANTS.methods.users.invite]'))
  assert.match(invite, /const cloud = Meteor\.settings\.public\?\.payments\?\.cloud === true\n\s*if \(!teamAllows\(actor\.emails\?\.\[0\]\?\.verified === true \? 'member' : 'unverified', \{ cloud \}\)\.emailInvites\) \{\n\s*throw new Meteor\.Error\('unverified', UNVERIFIED_REFUSALS\.invite\)/)
  // before any mail or account is made
  assert.ok(invite.indexOf('UNVERIFIED_REFUSALS.invite') < invite.indexOf('deliverTeamInvitations('))
  const business = app('server/methods/business.js')
  const checkout = business.slice(business.indexOf('async [CONSTANTS.methods.business.checkout]'), business.indexOf('async [CONSTANTS.methods.business.confirm]'))
  assert.match(checkout, /if \(!teamAllows\(user\.emails\?\.\[0\]\?\.verified === true \? 'member' : 'unverified', \{ proActive: proActive\(user\.pro\) \}\)\.payBusiness\) \{\n\s*throw new Meteor\.Error\('unverified', UNVERIFIED_REFUSALS\.business\)/)
  assert.ok(checkout.indexOf('UNVERIFIED_REFUSALS.business') < checkout.indexOf('startBusinessCheckout('))
  // making a team never needed a confirmed email on the server
  const orgs = app('server/methods/organizations.js')
  const create = orgs.slice(orgs.indexOf('method[CONSTANTS.methods.organizations.create]'), orgs.indexOf('// A subscription still billing'))
  assert.doesNotMatch(create, /verified/)
})

test('the owner who made the team before confirming the email is not shown as an invitation', () => {
  // the local walk (d10-team-made.png) found "1 member · 1 invitation not accepted yet", the owner marked Invited
  assert.deepEqual(memberStatus({ isOrgOwner: true, emails: [{ address: 'a@x.test', verified: false }] }), { id: 'active', label: 'Active · email not confirmed yet' })
  assert.equal(memberStatus({ emails: [{ address: 'b@x.test', verified: false }] }).id, 'invited', 'an invited person still is')
})
