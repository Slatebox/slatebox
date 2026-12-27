// Team settings (/team/settings): who sees which section, the team-name rule, what the danger
// zone says and allows, and that the page keeps the same server paths and permission checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CLASSES_END, SECTIONS, confirmsName, deleteTeamState, pickSection, settingsIntro, teamNameProblem, teamSettingsSections,
} from '../web/app/imports/ui/components/teams/team-settings-model.mjs'
import {
  BUSINESS_GATE_SURFACE, BUSINESS_SECTION, BUSINESS_SECTION_PATH, GATED_FEATURES, SELF_HOST_LINK, businessGate, businessPriceLine, gatePrompt,
} from '../web/app/imports/ui/components/teams/security/business-gate-model.mjs'
import { BUSINESS } from '../web/app/imports/api/business/catalog.mjs'
import { PAY_SURFACES, payKind } from '../web/app/imports/api/common/growth.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const ids = (list) => list.map((s) => s.id)

test('sections: admins see every real section; members read the basics and the brand kit; no team, no sections', () => {
  assert.deepEqual(ids(SECTIONS), ['general', 'members', 'security', 'billing', 'ai', 'branding', 'data', 'activity', 'danger'])
  assert.deepEqual(ids(teamSettingsSections({ inTeam: true, admin: true, owner: true, billing: true })), ids(SECTIONS))
  assert.deepEqual(ids(teamSettingsSections({ inTeam: true, admin: true, owner: false, billing: false })), ['general', 'members', 'security', 'ai', 'branding', 'data', 'activity', 'danger'])
  // members read the brand kit, as they could on the old /team/branding page; only admins change it
  assert.deepEqual(ids(teamSettingsSections({ inTeam: true, admin: false, owner: false, billing: true })), ['general', 'members', 'billing', 'branding'])
  assert.deepEqual(teamSettingsSections({ inTeam: false, admin: true, owner: true, billing: true }), [])
})

test('the asked section opens only when this person sees it', () => {
  const member = teamSettingsSections({ inTeam: true, admin: false, owner: false, billing: false })
  assert.equal(pickSection(member, 'danger'), 'general')
  assert.equal(pickSection(member, 'members'), 'members')
  assert.equal(pickSection(member, null), 'general')
  assert.equal(pickSection([], 'general'), null)
})

test('team name: the same characters as before, never empty, no outer spaces, 120 at most', () => {
  for (const ok of ['SBTEST', 'Design Team', 'team_2026', 'North-East']) assert.equal(teamNameProblem(ok), null, ok)
  assert.match(teamNameProblem(''), /Give the team a name/)
  assert.match(teamNameProblem('   ', 'classroom'), /Give the classroom a name/)
  assert.match(teamNameProblem('Team '), /start or end with a space/)
  assert.match(teamNameProblem("Tim's team"), /letters, numbers/)
  assert.match(teamNameProblem('a'.repeat(121)), /under 120/)
})

test('danger zone: only the owner deletes, only once no one else is left, and the copy says what goes', () => {
  const owner = { name: 'Tim Owner', email: 'tim@example.test' }
  assert.equal(deleteTeamState({ implications: null, owner: true, teamName: 'SBTEST' }).state, 'loading')

  const notOwner = deleteTeamState({ implications: { otherUsers: 2, otherSlates: 4, mySlates: 1, orgOwner: owner }, owner: false, teamName: 'SBTEST' })
  assert.equal(notOwner.state, 'not-owner')
  assert.match(notOwner.lines[0], /Only the team's owner, Tim Owner \(tim@example\.test\), can delete SBTEST/)

  const left = deleteTeamState({ implications: { otherUsers: 2, otherSlates: 5, mySlates: 1, orgOwner: owner }, owner: true, teamName: 'SBTEST' })
  assert.equal(left.state, 'members-left')
  assert.match(left.lines[0], /SBTEST still has 2 other members, with 5 slates between them/)
  assert.equal(left.classes, false)
  const teaching = deleteTeamState({ implications: { otherUsers: 2, otherSlates: 0, mySlates: 1, openClasses: 1, orgOwner: owner }, owner: true, teamName: 'SBTEST' })
  assert.equal(teaching.classes, true)
  assert.match(teaching.lines.join(' '), /They leave when you end their class, on the Classes page\./)
  const oneStudent = deleteTeamState({ implications: { otherUsers: 1, otherSlates: 0, mySlates: 0 }, owner: true, teamName: 'Room 4', noun: 'classroom', people: 'students' })
  assert.match(oneStudent.lines[0], /Room 4 still has 1 other student\.$/)

  const ends = { balance: true, business: true, pro: true }
  const ready = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 3, ends }, owner: true, teamName: 'SBTEST' })
  assert.equal(ready.state, 'ready')
  // the team and the slates that go, counted, in advance; the account stays (2026-12-24), and they are told where it goes
  assert.deepEqual(ready.removed, ['The team SBTEST.', 'Your 3 slates in it, private ones too.'])
  assert.equal(ready.kept, 'Your account stays, and you are in no team afterwards.')
  assert.equal(ready.account, 'To delete your account too, choose Delete account in Profile afterwards.')
  assert.ok(ready.first.some((l) => /team balance goes back to the card/.test(l)))
  assert.ok(ready.first.some((l) => /Slatebox Business .* ends at once, with no refund/.test(l)))
  assert.ok(!ready.first.some((l) => /Pro/.test(l)), 'their Slatebox Pro is theirs: it stays with the account')
  assert.equal(ready.safety, 'If any of this fails, nothing is removed.')
  for (const line of [...ready.removed, ready.kept, ...ready.first, ...ready.lines]) assert.doesNotMatch(line, /signed out|account\. You|account is gone/)
  // no balance, no Business (a free team on Cloud, or a server without payments): no lines
  for (const none of [undefined, null, { balance: false, business: false, pro: true }]) {
    const plain = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 1, ends: none }, owner: true, teamName: 'SBTEST' })
    assert.deepEqual(plain.first, [])
    assert.equal(plain.safety, null)
  }
  const businessOnly = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 0, ends: { business: true } }, owner: true, teamName: 'SBTEST' })
  assert.equal(businessOnly.first.length, 1)
  assert.match(businessOnly.first[0], /Slatebox Business for the team ends/)
  // slates outside the team stay with the account, and the window says so
  const outside = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 2, myOtherSlates: 1 }, owner: true, teamName: 'SBTEST' })
  assert.equal(outside.kept, 'Your account stays, with your 1 slate outside the team, and you are in no team afterwards.')
  const none = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 0 }, owner: true, teamName: 'SBTEST' })
  assert.deepEqual(none.removed, ['The team SBTEST.', 'None of your slates: you have none in it.'])
  const room = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 1 }, owner: true, teamName: 'Room 4', noun: 'classroom', people: 'students' })
  assert.deepEqual([room.removed, room.kept], [['The classroom Room 4.', 'Your 1 slate in it, private ones too.'], 'Your account stays, and you are in no classroom afterwards.'])
  // the check failed: say so (the page offers a retry), never "checking" forever
  assert.equal(deleteTeamState({ implications: null, failed: true, owner: true, teamName: 'SBTEST' }).state, 'failed')
  // the window and its button name the team only
  const page = app('imports/ui/pages/TeamSettings.jsx')
  assert.match(page, /<DialogTitle id="delete-team-title">Delete \{teamName\}\?<\/DialogTitle>/)
  assert.match(page, /\{busy \? 'Deleting…' : `Delete \$\{noun\}`\}/)
  assert.doesNotMatch(page, /and your account\?|and account`/)
  assert.match(page, /\{plan\.account && <Typography[^>]*data-delete-account-where="">\{plan\.account\}<\/Typography>\}/)
})

test('typed confirmation: the exact team name', () => {
  assert.equal(confirmsName('SBTEST', 'SBTEST'), true)
  assert.equal(confirmsName('  SBTEST ', 'SBTEST'), true)
  assert.equal(confirmsName('sbtest', 'SBTEST'), false)
  assert.equal(confirmsName('', 'SBTEST'), false)
  assert.equal(confirmsName('x', ''), false)
})

test('the page keeps the same server paths and checks, and links the pages it does not own', () => {
  const page = app('imports/ui/pages/TeamSettings.jsx')
  // the name is written through the Organizations allow rule (team admin only, name only)
  assert.match(page, /Organizations\.updateAsync\(\{ _id: org\._id \}, \{ \$set: \{ name \} \}\)/)
  assert.match(app('server/permissions.js'), /onlyFields\(fieldNames, \['name'\]\)/)
  // team admin is the admin claim, read as before
  assert.match(page, /AuthManager\.userHasClaim\(userId, \[CONSTANTS\.claims\.admin\._id\]\)/)
  // delete: the organization path, and the page leaves only when the server says it is done
  assert.equal(page.split('window.location.href').length, 2, 'one way off the page')
  assert.match(page, /const out = await deleteTeam\(\{[\s\S]*?\n {8}go: \(\) => \{ window\.location\.href = '\/' \},\n/)
  // (the page's own call, run, and what deleteTeam does with each answer: team-delete-answer.test.mjs)
  const leaves = app('imports/ui/components/teams/delete-team.mjs')
  assert.equal(leaves.split(/\bgo\(\)/).length, 2, 'and one place that takes it')
  assert.match(leaves, /if \(!out\?\.success\) \{\n {4}forget\(\)\n {4}if \(letGo\(\)\) reload\(\)\n {4}return out\n {2}\}/)
  assert.match(page, /const ready = confirmsName\(typed, teamName\)/)
  assert.match(page, /if \(busy \|\| !ready\) return/)
  // what was removed and what stays, said on the next page
  assert.match(page, /say: \(words\) => sayAfterReload\(window\.sessionStorage, words\)/)
  // signed in with the deleted team's own sign-on: the page signs out before the next one says how to sign in
  assert.match(page, /signOut: \(\) => new Promise\(\(resolve\) => \{ Meteor\.logout\(\(\) => resolve\(\)\) \}\)/)
  assert.match(leaves, /\n {2}if \(out\.reason\) say\(out\.reason\)\n {2}if \(out\.signedOut\) await signOut\(\)\n {2}go\(\)\n/)
  // and the server never removes the account here: every delete is the team only (deleteTeamOnly), also when an older
  // open page said the account would go too
  const orgs = app('server/methods/organizations.js')
  const del = orgs.slice(orgs.indexOf('async function deleteOwnTeam'), orgs.indexOf('async function admitSlateGuest'))
  assert.match(del, /async function deleteOrganization\(\)/)
  assert.doesNotMatch(del, /Meteor\.users\.remove|users\.removeAsync|endProForRemoval|refundBalance\('user:/)
  // signed out only when the deleted team's own sign-on made the asking session (it ends with the team): never otherwise
  for (const line of del.split('\n').filter((one) => /_setLoginToken|setUserId/.test(one))) assert.match(line, /^\s*(if \(release\) )/, line)
  assert.match(del, /const inTheWay = stillInIt\(implications\)\n {4}if \(!inTheWay\) \{[\s\S]*?\n {6}return whileDeleting\(Organizations\.rawCollection\(\), user\.orgId, taken, async \(\) => \(\n[^\n]*\n {8}stillInIt\(await cancellationImplications\(user\)\) \|\| deleteTeamOnly\(user, /)
  // the page's own name says the team; the one older pages call says none, and deletes none
  assert.match(orgs, /\nmethod\[CONSTANTS\.methods\.organizations\.deleteTeam\] = async function deleteTeam\(orgId\) \{\n {2}check\(orgId, String\)\n {2}return deleteOwnTeam\(this, orgId\)\n\}\n/)
  assert.match(orgs, /\nmethod\[CONSTANTS\.methods\.organizations\.delete\] = async function deleteOrganization\(\) \{\n {2}return \{ success: false, reason: 'Slatebox was updated while this page was open\. Load the page again, then delete the team\.' \}\n\}\n/)
  // the owner-only, no-one-else-left rule is unchanged
  assert.match(del, /if \(user\?\.orgId && \(await ownsTeam\(user\._id, user\.orgId\)\)\)/)
  assert.match(orgs, /const stillInIt = \(\{ otherUsers, otherSlates \}\) => \(otherUsers === 0 && otherSlates === 0 \? null : \{\n {2}success: false,/)
  // no amounts in the page: Business prices come from Stripe through BusinessPanel
  assert.doesNotMatch(page, /\$\s?\d|\d+\s?(USD|per month)/)
  // the team page is linked, never rebuilt here; the brand kit is its one editor, drawn in Branding
  // (owner 2026-12-07), never a link away and never a copy of the editor
  assert.match(page, /to="\/team"/)
  assert.doesNotMatch(page, /to="\/team\/branding"/)
  assert.match(page, /import\('\.\.\/components\/brand\/BrandKitEditor'\)/)
  assert.doesNotMatch(page, /BrandingSettings|ManageOrganization/)
  // the team AI is the same Level the AI tab uses, at level team
  assert.match(page, /<Level settings=\{settings\} level="team"/)
  assert.doesNotMatch(page, /<Level[^>]*title=/) // the card's heading stands; no h2 inside its h3
  assert.match(app('imports/ui/components/profile/AISettings.jsx'), /export function Level\(/)
})

test('the intro names only the sections this person sees', () => {
  const admin = teamSettingsSections({ inTeam: true, admin: true, owner: true, billing: true })
  assert.equal(settingsIntro(admin, 'SBTEST'), 'Everything about SBTEST in one place: its name, people, sign-in, plan, agents and models, brand kit, data and activity log.')
  const member = teamSettingsSections({ inTeam: true, admin: false, owner: false, billing: false })
  assert.equal(settingsIntro(member, 'SBTEST'), 'Everything about SBTEST in one place: its name, people and brand kit.')
  assert.equal(settingsIntro(member, ''), null)
})

test('the delete check names only what applies, from the same rules the delete runs', () => {
  const orgs = app('server/methods/organizations.js')
  const fn = orgs.slice(orgs.indexOf('async function cancellationImplications'), orgs.indexOf('method[CONSTANTS.methods.organizations.getCancellationImplications]'))
  assert.match(orgs, /const ENDED = \['canceled', 'incomplete_expired'\]/)
  assert.match(fn, /business\?\.source === 'stripe' && Boolean\(business\.subscriptionId\) && !ENDED\.includes\(business\.stripeStatus\) && !business\.endedForRemovalAt/)
  assert.match(fn, /balance: await hasBalance\(`org:\$\{user\.orgId\}`\),/, 'the team\'s balance only: their own stays with the account')
  assert.doesNotMatch(fn, /pro:/, 'their Pro stays')
  assert.match(fn, /if \(await ownsTeam\(user\._id, user\.orgId\)\)/) // only the owner is told about balances, Business and Pro
  assert.match(fn, /Slates\.find\(\{ userId: user\._id, orgId: user\.orgId \}\)/) // the slates the delete removes
  // and they match what endBusinessForRemoval skips: also what an earlier try that stopped part way ended already
  assert.match(app('server/methods/business.js'), /business\.endedForRemovalAt \|\| \['canceled', 'incomplete_expired'\]\.includes\(business\.stripeStatus\)/)
})

// ---- single sign-on, SCIM and the activity log without Business ------------------------------

test('without Business on Cloud, each surface says it comes with Slatebox Business and offers one action that works', () => {
  const cloud = { cloud: true, lapsed: false, billingHere: true }
  for (const feature of GATED_FEATURES) {
    assert.equal(businessGate({ feature, available: true, ...cloud, manager: true }), null, `${feature}: on, no notice`)
    const owner = businessGate({ feature, available: false, ...cloud, manager: true })
    assert.match(owner.text, /comes with Slatebox Business/, feature)
    // growth tick 58: the pay sheet opens over the page the owner is on (before: a link to Plan & billing)
    assert.deepEqual(owner.action, { kind: 'sheet', label: 'Get Slatebox Business' }, feature)
    assert.deepEqual(owner.selfHost, SELF_HOST_LINK, feature)
    const member = businessGate({ feature, available: false, ...cloud, manager: false })
    assert.equal(member.action.kind, 'ask', feature)
    assert.match(member.action.label, /^Ask a team admin/)
    assert.match(businessGate({ feature, available: false, ...cloud, manager: false, noun: 'classroom' }).action.label, /^Ask a classroom admin/)
    // a Cloud server that takes no payments: the owner is sent to the same "Talk to us" BusinessPanel shows
    assert.deepEqual(businessGate({ feature, available: false, ...cloud, billingHere: false, manager: true }).action,
      { kind: 'href', href: BUSINESS.contactUrl, label: BUSINESS.contactLabel })
  }
  assert.throws(() => businessGate({ feature: 'nope', available: false, cloud: true }))
})

test('the Business link opens Plan & billing, a section every owner or admin who can buy sees', () => {
  assert.equal(BUSINESS_SECTION_PATH, `/team/settings?section=${BUSINESS_SECTION}`)
  assert.ok(SECTIONS.some((s) => s.id === BUSINESS_SECTION))
  for (const who of [{ admin: true, owner: false }, { admin: false, owner: true }, { admin: true, owner: true }]) {
    // billing: Business is sold here (paymentsHere), the same condition the notice's link needs
    assert.equal(pickSection(teamSettingsSections({ inTeam: true, billing: true, ...who }), BUSINESS_SECTION), 'billing', JSON.stringify(who))
  }
  const page = app('imports/ui/pages/TeamSettings.jsx')
  assert.match(page, /const payments = paymentsHere\(\)/)
  assert.match(page, /billing: metered \|\| payments/)
  assert.match(page, /\{payments && \([\s\S]*?<BusinessPanel \/>/)
  assert.match(page, /searchParams\.get\('section'\)/)
  const gate = app('imports/ui/components/teams/security/BusinessGate.jsx')
  assert.match(gate, /billingHere: paymentsHere\(\)/)
  assert.match(gate, /lapsed: Boolean\(business\) && !businessActive\(\{ business \}\)/)
  assert.match(gate, /manager: Boolean\(orgId && \(user\?\.isOrgOwner === true \|\| admin\)\)/) // mayManageBusiness
  assert.match(app('server/business-billing.mjs'), /mayManageBusiness = \(\{ user, admin \}\) => Boolean\(user\?\.orgId && admin === true\)/)
  assert.match(app('server/methods/business.js'), /const admin = await managesTeam\(user\._id, user\.orgId\)/)
})

test('a team whose Business ended keeps what works, and is told what comes back with Business', () => {
  const lapsed = { available: false, cloud: true, lapsed: true, manager: true, billingHere: true }
  assert.match(businessGate({ feature: 'sso', ...lapsed }).text, /has ended for this team\. People keep signing in with single sign-on as it is set up\. Changing the setup comes back with Business\./)
  assert.match(businessGate({ feature: 'log', ...lapsed }).text, /The log keeps recording, and reading and exporting it come back with Business\./)
  const scim = businessGate({ feature: 'scim', ...lapsed, kept: true }).text
  assert.match(scim, /People SCIM added keep signing in, and you can still revoke a token below\./)
  assert.match(scim, /come back with Business\./)
  assert.doesNotMatch(businessGate({ feature: 'scim', ...lapsed, kept: false }).text, /revoke/)
  assert.match(businessGate({ feature: 'sso', ...lapsed, lapsed: false, kept: true }).text, /keep signing in with what is already set up/)
  assert.match(businessGate({ feature: 'log', ...lapsed, lapsed: false }).text, /Entries are kept in the meantime/)
})

test('self-host never names a plan or a payment; every notice is US spelling, says agent not AI, and is sentence case', () => {
  for (const feature of GATED_FEATURES) {
    for (const lapsed of [false, true]) {
      const self = businessGate({ feature, available: false, cloud: false, lapsed, manager: true, billingHere: true })
      assert.equal(self.action, null, feature)
      assert.equal(self.selfHost, undefined, `${feature}: a self-hosted server is not sent to self-hosting`)
      assert.doesNotMatch(self.text, /Business|plan|pay|\$|price|subscri|upgrade|buy/i, feature)
    }
    for (const manager of [false, true]) {
      for (const lapsed of [false, true]) {
        const notice = businessGate({ feature, available: false, cloud: true, lapsed, manager, kept: true, billingHere: true })
        for (const words of [notice.text, notice.action.label, notice.selfHost.text, notice.selfHost.label]) {
          assert.doesNotMatch(words, /\bAI\b|colour|organisation|behaviour|licence|cancelled/i, words)
          assert.match(words, /^[A-Z]/, words)
          assert.doesNotMatch(words, /\$\d/, `${words}: no amounts in the app`)
        }
        assert.doesNotMatch(notice.action.label, /\b(?!Slatebox|Business|Ask|Get|Talk)[A-Z][a-z]+/, `${notice.action.label}: sentence case`)
      }
    }
  }
})

test('the three surfaces show the notice: Sign-in & security, the SCIM card and the team\'s activity log', () => {
  const sso = app('imports/ui/components/teams/security/SignInSecurity.jsx')
  assert.match(sso, /businessGate\(\{ feature: 'sso', available: view\.available, kept: view\.connections\?\.length > 0, noun, \.\.\.access \}\)/)
  assert.doesNotMatch(sso, /Single sign-on settings are not available/, 'the self-host words live in the model only')
  const scim = app('imports/ui/components/teams/security/ScimCard.jsx')
  assert.match(scim, /view\.state === 'off' && \([\s\S]*?businessGate\(\{ feature: 'scim'/)
  const log = app('imports/ui/components/audit/ActivityLog.jsx')
  assert.match(log, /error\?\.error === 'plan_required'/)
  assert.match(log, /gated && !team && cloud \? businessGate\(\{ feature: 'log'/, 'the team page only: a server admin reading a team\'s log keeps the server\'s words')
  assert.match(app('server/audit/service.mjs'), /throw problem\(403, 'plan_required', AUDIT_WORDS\.gated\)/)
})

// ---- growth tick 58: the offer right where a team admin finds single sign-on off ----------------

test('Get Slatebox Business on the notice opens the pay sheet over the page, counted as business.security', () => {
  assert.equal(BUSINESS_GATE_SURFACE, 'security')
  assert.ok(PAY_SURFACES.includes('security'))
  assert.equal(payKind('pay-sheet-shown', { plan: 'business', surface: 'security' }), 'business.security')
  assert.equal(payKind('checkout-completed', { plan: 'business', surface: 'security' }), 'business.security')
  const owner = { available: false, cloud: true, manager: true, billingHere: true }
  for (const feature of GATED_FEATURES) {
    assert.deepEqual(gatePrompt(businessGate({ feature, ...owner })), { moment: `business-${feature}`, offer: 'business' })
    assert.deepEqual(gatePrompt(businessGate({ feature, ...owner, billingHere: false })), { moment: `business-${feature}`, offer: 'business' }, 'Talk to us still counts')
  }
  const gate = app('imports/ui/components/teams/security/BusinessGate.jsx')
  assert.match(gate, /if \(action\?\.kind === 'sheet'\) \{\n\s*const getBusiness = \(\) => \{ chose\(\); open\(\{ action: 'business', from: 'team', surface: BUSINESS_GATE_SURFACE, choice: \{ interval: 'month' \} \}\) \}/)
  assert.doesNotMatch(gate, /RouterLink|kind === 'link'/, 'no path left that moves the owner away from the page')
  // the price is Stripe's, read with business.offer, and only for a notice with the sheet
  assert.match(gate, /const prices = useBusinessPrices\(gate\?\.action\?\.kind === 'sheet'\)/)
  assert.match(gate, /Meteor\.callAsync\(CONSTANTS\.methods\.business\.offer\)/)
  assert.match(gate, /setPrices\(offer\?\.onSale \? offer\.prices : null\)/)
  assert.match(gate, /const price = action\?\.kind === 'sheet' \? businessPriceLine\(prices\) : null/)
  // and the setting is read again once Business is on, so the notice goes away after paying
  assert.match(gate, /active: Boolean\(business\) && businessActive\(\{ business \}\)/)
  assert.match(app('imports/ui/components/teams/security/SignInSecurity.jsx'), /\}, \[attempt, access\.active\]\)/)
  assert.match(app('imports/ui/components/teams/security/ScimCard.jsx'), /React\.useEffect\(\(\) => \{ load\(\) \}, \[load, access\.active\]\)/)
  assert.match(app('imports/ui/components/audit/ActivityLog.jsx'), /React\.useEffect\(\(\) => \{ load\(\) \}, \[load, access\.active\]\)/)
})

test('Business\'s price in plain words comes from the prices Stripe has, or is not said at all', () => {
  const stripe = [{ interval: 'month', unitAmount: 800, currency: 'usd' }, { interval: 'year', unitAmount: 8000, currency: 'usd' }]
  assert.equal(businessPriceLine(stripe), 'Slatebox Business is $8 per member a month or $80 per member a year, plus tax where applicable.')
  // whatever Stripe charges is what is said
  assert.equal(businessPriceLine([{ interval: 'month', unitAmount: 950, currency: 'usd' }]), 'Slatebox Business is $9.50 per member a month, plus tax where applicable.')
  assert.equal(businessPriceLine([{ interval: 'year', unitAmount: 8000, currency: 'eur' }]), 'Slatebox Business is €80 per member a year, plus tax where applicable.')
  for (const none of [null, undefined, [], [{ interval: 'week', unitAmount: 100 }], [{ interval: 'month', unitAmount: 0 }], [{ interval: 'month', unitAmount: '800' }], 'x']) {
    assert.equal(businessPriceLine(none), null, JSON.stringify(none))
  }
  // never an amount written in the gate's code
  assert.doesNotMatch(app('imports/ui/components/teams/security/business-gate-model.mjs'), /\$8\b|\b800\b|\$80\b|8000/)
})

test('every Cloud notice says the three are free when you self-host, linking the Cloud and self-hosting comparison', () => {
  assert.deepEqual(SELF_HOST_LINK, {
    text: 'Single sign-on, SCIM and the activity log are free when you self-host Slatebox.',
    label: 'Compare Cloud and self-hosting',
    href: 'https://slatebox.com/plans/#compare',
  })
  for (const feature of GATED_FEATURES) {
    for (const manager of [false, true]) {
      for (const billingHere of [false, true]) {
        assert.deepEqual(businessGate({ feature, available: false, cloud: true, manager, billingHere }).selfHost, SELF_HOST_LINK)
      }
    }
  }
  const gate = app('imports/ui/components/teams/security/BusinessGate.jsx')
  assert.match(gate, /\{gate\.selfHost && \([\s\S]*?\{gate\.selfHost\.text\}\{' '\}[\s\S]*?<Link href=\{gate\.selfHost\.href\} target="_blank" rel="noopener noreferrer">\{gate\.selfHost\.label\}<\/Link>/)
})

test('the Business card says single sign-on, SCIM and the activity log are part of it, with Stripe\'s price, and says agent', () => {
  const panel = app('imports/ui/components/teams/BusinessPanel.jsx')
  assert.match(panel, /const BUSINESS_FACTS = 'A shared agent and call pool for the team, plus single sign-on, SCIM and the activity log\.'/)
  assert.match(panel, /facts = \[BUSINESS_FACTS, businessPriceLine\(offer\.prices\)\]\.filter\(Boolean\)\.join\(' '\)/)
  assert.doesNotMatch(panel, /shared AI and call pool/)
})

test('a teacher\'s own classes end only with their account, and only that dialog says so; deleting the team keeps both', () => {
  assert.equal(CLASSES_END, 'Your classes end too: your students\' class accounts and their names are deleted 30 days after they leave the class. A slate a student owns is deleted for everyone then, also the notes classmates added.')
  const ends = { balance: false, business: false, pro: false }
  // deleting a team never deletes the account (2026-12-24), so its classes do not end with it and the window does not say so
  for (const classesEnd of [0, 2]) {
    const plan = deleteTeamState({ implications: { otherUsers: 0, otherSlates: 0, mySlates: 0, ends, classesEnd }, owner: true, teamName: 'Room 4', noun: 'classroom', people: 'students' })
    assert.equal(plan.removed.includes(CLASSES_END), false)
  }
  // the account's own delete counts them and says it (Profile)
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('server/methods/users.js'), /return rosters\.classesEndingWith\(user\._id\)/)
  assert.match(read('imports/ui/pages/Profile.jsx'), /if \(classesEnd > 0\) deleteMessage \+= ` \$\{CLASSES_END\}`/)
  assert.doesNotMatch(read('server/methods/organizations.js'), /classesEndingWith/)
})
