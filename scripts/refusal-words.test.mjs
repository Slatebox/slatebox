// Today's free amount is used up: the person reads it in the language they asked in (used-up-words.mjs). The server's own sentences are asked for
// here, all of them, so one that is changed there and not in the table is red.
import test from 'node:test'
import assert from 'node:assert/strict'
import { TRANSLATED, refusalFor, requestLanguage, translated } from '../web/app/imports/api/common/used-up-words.mjs'
import { GUEST_NO_ADDRESS, guestUsedUpWords, usedUpWords } from '../web/app/server/metering/allowance.mjs'
import { agentPausedWords, agentUsedUpWords } from '../web/app/server/metering/agent-allowance.mjs'
import { GUEST_CONFIRM_WAY } from '../web/app/server/metering/policy.mjs'
import { START_TALK_WORDS, START_WORDS } from '../web/app/imports/api/common/start-interview.mjs'
import { inlineRefusalText } from '../web/app/imports/ui/components/billing/pay/pay-notice.mjs'
import { GUEST_AGENT_REASON } from '../web/app/imports/api/common/guest-save.mjs'

const TIERS = ['guest', 'unconfirmed', 'member'], REASONS = ['address', 'address-one', 'cloud', 'guest-cloud', 'paused', 'stopped', 'no-address', 'busy', 'too-large', 'crowded', 'part', 'address-part', 'guest-cloud-part', 'cloud-part', 'person']
const said = new Set(['Save your work', inlineRefusalText({ reason: '' }, [{ action: 'pro' }, { action: 'topup' }]), GUEST_NO_ADDRESS, GUEST_AGENT_REASON, START_WORDS.guestOnly, START_TALK_WORDS.outOfTurns, START_TALK_WORDS.emptyBoard, START_TALK_WORDS.goesOn, START_TALK_WORDS.needsAccount])
for (const feature of ['start.interview', 'start.build']) for (const reason of [null, 'address', 'cloud', 'tried']) said.add(guestUsedUpWords(feature, reason))
for (const settings of [{ ownKeys: true }, { ownKeys: false }]) {
  for (const feature of ['interview', 'start.interview', 'personal.build']) for (const reason of [null, 'tried']) said.add(usedUpWords(feature, settings, reason))
  for (const tier of TIERS) for (const perDay of [1, 10, 13]) for (const inside of [true, false]) for (const proPaused of [true, false]) said.add(agentUsedUpWords(tier, perDay, settings, 0, { inside, proPaused }))
}
for (const tier of TIERS) for (const reason of REASONS) {
  const words = agentPausedWords(reason, tier)
  assert.ok(words, reason)
  said.add(words)
  // (what policy.mjs agentRefusal puts behind it for a guest)
  if (tier === 'guest') for (const more of [GUEST_CONFIRM_WAY, 'To make it today, save your work and confirm your email.', 'Save your work to keep your slate.']) said.add(`${words} ${more}`)
}

test('every sentence the meter refuses with, and the short one over both ways to pay, is there in each of the languages, with the same numbers and prices', () => {
  assert.ok(said.size > 60, `${said.size} different ones`)
  for (const words of said) for (const language of TRANSLATED) {
    const out = translated(words, language)
    assert.ok(out, `${language}: ${words}`)
    assert.notEqual(out, words)
    assert.doesNotMatch(out, /[{}]|undefined|null/, out)
    assert.deepEqual((out.match(/\d+/g) ?? []).sort(), (words.match(/\d+/g) ?? []).sort(), `${words}\n${out}`)
  }
})

test('the request says the language, and one that is in none of them reads English', () => {
  const words = guestUsedUpWords('start.interview')
  for (const [request, language] of [['Plane den Umzug unseres Teams von Jira zu Linear', 'de'], ['Haz un plan de lanzamiento para nuestra aplicación', 'es'], ['Fais un plan de lancement pour notre application', 'fr'], ['Faça um plano de lançamento para o nosso aplicativo', 'pt']]) {
    assert.equal(requestLanguage(request), language, request)
    assert.equal(refusalFor(words, request), translated(words, language))
  }
  for (const request of ['Make a launch plan for our app', 'Add a retro', '', null, 'アプリの計画を作って', 'https://example.com/de/plan']) assert.equal(refusalFor(words, request), words, String(request))
})

test('a message with a sentence nobody put in the table stays as it came, whole', () => {
  const words = 'Save your work to keep your slate. Something new is said here.'
  assert.equal(refusalFor(words, 'Plane den Umzug unseres Teams'), words)
  assert.equal(refusalFor('', 'Plane den Umzug unseres Teams'), '')
})
