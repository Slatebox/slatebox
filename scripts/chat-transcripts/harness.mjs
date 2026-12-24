// Chat transcripts for conversational parity (MIT, test support). A transcript is a scripted Ask
// Slatebox conversation: what the person types, the intent, action, args and card it must give
// (chat-intents/index.mjs matchChatIntent), and optionally a click on that card with the exact action
// calls it must make. Action calls are stubbed: nothing reaches a server, and every call is recorded.
//
// Each area adds scripts/chat-transcripts/<area>.test.mjs and, for a new card kind, a driver
// (registerCardDriver): how its card opens (the reads it makes) and what each of its buttons runs.
// Drivers call the same functions the cards do (e.g. chat-intents/connect-card.mjs), so a transcript
// proves what a click in the app does.
// Run: npm run test:chat-transcripts
import assert from 'node:assert/strict'
import '../../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { matchChatIntent } from '../../web/app/imports/api/common/chat-intents/index.mjs'
import { connectState, connectView, connectedRows, runConnect, runDisconnect, runInvite } from '../../web/app/imports/api/common/chat-intents/connect-card.mjs'

/**
 * Stubbed action calls. answers: { [actionId]: value | (args) => value }; an action with no answer
 * throws as an unknown action would. → { call(actionId, args), calls: [{ actionId, args }], reset() }
 */
export function stubCalls(answers = {}) {
  const calls = []
  return {
    calls,
    reset: () => void calls.splice(0),
    async call(actionId, args = {}) {
      calls.push({ actionId, args: structuredClone(args) })
      if (!(actionId in answers)) throw Object.assign(new Error(`No stub for ${actionId}`), { error: 'unknown_action' })
      const answer = answers[actionId]
      return typeof answer === 'function' ? answer(args) : structuredClone(answer)
    },
  }
}

// In the app the sign-in window opens here (enterprise/client/chat-connect.js); a transcript records
// the call that starts it, and the person's window is taken to have finished.
const windowSignIn = (call) => async (plan) => {
  await call(plan.actionId, plan.args)
  return { ok: true }
}

const DRIVERS = new Map()

/** A card kind's driver: { open(intent, env) → model, click(model, button, env) → outcome }. */
export function registerCardDriver(kind, driver) {
  if (DRIVERS.has(kind)) throw new Error(`card driver ${kind} is registered twice`)
  DRIVERS.set(kind, driver)
}

registerCardDriver('connect', {
  async open(intent, { call, shareId }) {
    const link = await call('integrations.connectLink', { cardId: intent.args.cardId, ...(shareId && { shareId }) })
    return { link, state: connectState(link), view: connectView(link, { onSlate: Boolean(shareId) }) }
  },
  async click(model, button, { call, shareId }) {
    if (button === 'connect' || button === 'add') return runConnect({ link: model.link, call, signIn: windowSignIn(call), shareId })
    if (button === 'invite') return runInvite({ link: model.link, call, shareId })
    throw new Error(`the connect card has no ${button} button`)
  },
})

registerCardDriver('disconnect', {
  async open(intent, { call, shareId }) {
    const link = await call('integrations.connectLink', { cardId: intent.args.cardId, ...(shareId && { shareId }) })
    return { link, from: intent.args.from || 'account', state: connectState(link) }
  },
  async click(model, button, { call }) {
    if (button === 'cancel') return { ok: true, cancelled: true }
    if (button === 'confirm') return runDisconnect({ link: model.link, call, from: model.from })
    throw new Error(`the disconnect card has no ${button} button`)
  },
})

registerCardDriver('connected', {
  async open(intent, { call, shareId }) {
    const list = await call('integrations.list', {})
    const agents = shareId ? ((await call('connectors.list', { shareId }))?.connections || []) : []
    return { rows: connectedRows(list, agents) }
  },
  async click() {
    throw new Error('the connected list has no buttons that run an action')
  },
})

registerCardDriver('invite', {
  async open(intent, { call, shareId }) {
    const link = await call('integrations.connectLink', { cardId: intent.args.cardId, ...(shareId && { shareId }) })
    return { link, state: connectState(link) }
  },
  async click(model, button, { call, shareId }) {
    if (button === 'invite') return runInvite({ link: model.link, call, shareId })
    throw new Error(`the invite card has no ${button} button`)
  },
})

const subset = (actual, expected, where) => {
  for (const [key, value] of Object.entries(expected || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value)) subset(actual?.[key], value, `${where}.${key}`)
    else assert.deepEqual(actual?.[key], value, `${where}.${key}`)
  }
}

/**
 * Plays one transcript. steps: [{ say, expect: { intent, actionId, args?, card, confirm?, personOnly?,
 * mcpTool? } | null, opens?: [actionId...], model?: (model) => void, click?: { button, calls: [{ actionId,
 * args? }] } }]. ctx: matchChatIntent's ({ vendors, shareId }). answers: the stubbed actions.
 * → the last step's { intent, model, outcome, calls }.
 */
export async function playTranscript({ ctx = {}, answers = {}, steps = [] }) {
  const stub = stubCalls(answers)
  const env = { call: stub.call, shareId: ctx.shareId || null }
  let last = null
  for (const [i, step] of steps.entries()) {
    const where = `step ${i + 1} ("${step.say}")`
    const intent = matchChatIntent(step.say, ctx)
    if (step.expect === null) {
      assert.equal(intent, null, `${where}: no intent, so the message goes on to the drawing model`)
      last = { intent, model: null, outcome: null, calls: [] }
      continue
    }
    assert.ok(intent, `${where}: an intent`)
    subset(intent, step.expect, where)
    const driver = DRIVERS.get(intent.card)
    assert.ok(driver, `${where}: a driver for the ${intent.card} card`)
    stub.reset()
    const model = await driver.open(intent, env)
    if (step.opens) assert.deepEqual(stub.calls.map((c) => c.actionId), step.opens, `${where}: the reads the card makes as it opens`)
    step.model?.(model)
    let outcome = null
    if (step.click) {
      stub.reset()
      outcome = await driver.click(model, step.click.button, env)
      assert.equal(stub.calls.length, step.click.calls.length, `${where}: ${step.click.button} makes exactly ${step.click.calls.length} call(s), made ${JSON.stringify(stub.calls.map((c) => c.actionId))}`)
      step.click.calls.forEach((expected, at) => {
        assert.equal(stub.calls[at].actionId, expected.actionId, `${where}: call ${at + 1}`)
        subset(stub.calls[at].args, expected.args, `${where}: call ${at + 1} args`)
      })
    }
    last = { intent, model, outcome, calls: [...stub.calls] }
  }
  return last
}
