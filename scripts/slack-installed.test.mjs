// Add to Slack begun at Slack (the Marketplace's direct install link): the page it lands on after
// Allow (/integrations/slack/installed, enterprise/common/slack-installed.mjs) asks a signed-out
// person or a guest to make a free account or sign in, finishes the install for a saved account, and
// then says what to do next; signing in comes back to it (login-return.mjs ?slack=).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/slack-installed.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { slackInstalledView, SLACK_INSTALLED_WORDS } from '../enterprise/common/slack-installed.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'

const FLOW = 'f' + 'A'.repeat(32)
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the page: sign in or make an account first, then it finishes, then the next steps; a refusal is said plainly', () => {
  assert.equal(slackInstalledView({ flowId: '', user: null }).kind, 'no-flow')
  assert.equal(slackInstalledView({ flowId: 'x; evil', user: { _id: 'a' } }).kind, 'no-flow')
  assert.equal(slackInstalledView({ flowId: FLOW, user: null, loggingIn: true }).kind, 'wait')
  const signedOut = slackInstalledView({ flowId: FLOW, user: null })
  assert.deepEqual([signedOut.kind, signedOut.title], ['sign-in', 'Slatebox is added to Slack'])
  assert.match(signedOut.lines.join(" "), /create your Slatebox account, or sign in/)
  // a guest is not an account: the same
  assert.equal(slackInstalledView({ flowId: FLOW, user: { _id: 'g', isAnonymous: true } }).kind, 'sign-in')
  // A saved account: which workspace it is is read first, then the person is asked; only Connect claims.
  const saved = { _id: 'ada', isAnonymous: false, emails: [{ address: 'ada@example.com' }] }
  assert.equal(slackInstalledView({ flowId: FLOW, user: saved }).kind, 'checking')
  const ask = slackInstalledView({ flowId: FLOW, user: saved, preview: { workspace: 'Acme' } })
  assert.deepEqual([ask.kind, ask.title, ask.lines[0]], ['confirm', 'Connect Slack to this account?', 'Connect the Slack workspace Acme to your account ada@example.com?'])
  assert.equal(slackInstalledView({ flowId: FLOW, user: saved, preview: { workspace: 'Acme' }, confirmed: true }).kind, 'claiming')
  assert.equal(slackInstalledView({ flowId: FLOW, user: saved, preview: { ok: false, message: 'This install link is not valid here. Add Slatebox again from this browser.' } }).kind, 'refused')
  const done = slackInstalledView({ flowId: FLOW, user: { _id: 'ada' }, outcome: { ok: true, workspace: 'Acme' } })
  assert.deepEqual([done.kind, done.lines[0]], ['done', 'Slatebox is connected to Acme. Here is what you can do now:'])
  assert.equal(SLACK_INSTALLED_WORDS.nextSteps.length, 3)
  assert.match(SLACK_INSTALLED_WORDS.nextSteps.join(' '), /Send to slate.*\/slatebox help.*approve/s)
  const refused = slackInstalledView({ flowId: FLOW, user: { _id: 'ada' }, outcome: { ok: false, code: 'expired', message: 'That install took too long to finish. Add Slatebox again.' } })
  assert.deepEqual([refused.kind, refused.lines[0]], ['refused', 'That install took too long to finish. Add Slatebox again.'])
  // copy: agent, never AI
  assert.ok(!/\bAI\b/.test(JSON.stringify(SLACK_INSTALLED_WORDS)))
})

test('signing in comes back to finish it; only an install flow id is taken', () => {
  assert.equal(loginDestination(new URLSearchParams(`slack=${FLOW}`)), `/integrations/slack/installed?flow=${FLOW}`)
  assert.equal(loginDestination(new URLSearchParams('slack=../../evil')), '/')
  assert.equal(loginDestination(new URLSearchParams('slack=f123')), '/')
  // an email sign-in link remembers it the same way
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  rememberLoginReturn(storage, `/integrations/slack/installed?flow=${FLOW}`, 1000)
  assert.equal(recalledLoginReturn(storage, 2000), `/integrations/slack/installed?flow=${FLOW}`)
  rememberLoginReturn(storage, '/integrations/slack/installed?flow=https://evil', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/')
})

test('wiring: the route is the enterprise slot, filled whatever the invite switch says; the page claims at the POST route with the login token', () => {
  assert.match(read('web/app/imports/ui/SBRoutes.jsx'), /<Route path="\/integrations\/slack\/installed" element=\{<EnterpriseSlot name="page\.slackInstalled" \/>\} \/>/)
  const index = read('enterprise/client/index.jsx')
  assert.ok(index.indexOf("api.fill('page.slackInstalled', SlackInstalled)") > -1)
  assert.ok(index.indexOf("api.fill('page.slackInstalled'") < index.indexOf('if (!context?.agentInvite) return'))
  const page = read('enterprise/client/SlackInstalled.jsx')
  assert.match(page, /'\/connectors\/oauth\/claim'/)
  assert.match(page, /'X-Slatebox-Login-Token': Accounts\._storedLoginToken\(\)/)
  assert.match(page, /to=\{`\/login\?slack=\$\{encodeURIComponent\(flowId\)\}`\}/)
  assert.match(page, /intent: 'signup'/)
  // the claim waits for Connect: the POST runs only in the claiming state, which only the button sets
  assert.match(page, /onClick=\{\(\) => setConfirmed\(true\)\}/)
  assert.match(page, /fetch\(`\$\{CLAIM_PATH\}\?flow=\$\{encodeURIComponent\(flowId\)\}`/)
})
