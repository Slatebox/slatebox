// POST /sb/leave-save (leave-save-server.mjs): the page's unanswered write, sent again as it was hidden, run as the
// same Meteor method for the same person. The method runs inside a method invocation of its own, so Meteor.userId(),
// Meteor.userAsync() and the registry's checks see that person exactly as over the connection (no connection: a guest's
// keep proof, bound to one, is never taken here).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { DDP } from 'meteor/ddp-client'
import { Random } from 'meteor/random'
import { Slates } from '../imports/api/common/models'
import { LEAVE_SAVE_PATH } from '../imports/api/common/leave-save.mjs'
import { clientAddress } from './actions/http.mjs'
import { handleLeaveSave } from './leave-save-server.mjs'
import { idempotency } from './actions/mount'
import app from './expressApp'

const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0

// at most this many leave saves a minute from one address, in this process (a page sends one or two as it goes)
const PER_MINUTE = 120
const seen = new Map()
function allow(address) {
  const minute = Math.floor(Date.now() / 60000)
  const key = `${address || '-'}:${minute}`
  const count = (seen.get(key) || 0) + 1
  seen.set(key, count)
  if (seen.size > 5000) for (const k of seen.keys()) if (!k.endsWith(`:${minute}`)) seen.delete(k)
  return count <= PER_MINUTE
}

async function userIdOfToken(token) {
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) }, { fields: { _id: 1 } })
  return user?._id ?? null
}

// Whether the registry already answered this person's key (a call from the app is keyed by its user id,
// actions/registry.mjs). learn.respond replays by running again, so a key the connection brought is not run twice: one
// still running is waited for (a few seconds); one given back (it failed) or still running after that is left to the
// registry (request_in_progress, or taken over once stale, when its pod went away).
async function alreadyAnswered(userId, key) {
  const deadline = Date.now() + 5000
  let record = await idempotency.get(userId, key)
  while (record?.state === 'pending' && Date.now() < deadline) {
    await new Promise(resolve => { setTimeout(resolve, 200) })
    record = await idempotency.get(userId, key)
  }
  return record?.state === 'done'
}

function run(method, userId, input, options) {
  const handler = Meteor.server.method_handlers[method]
  if (typeof handler !== 'function') throw new Meteor.Error('not-found', 'No such method.')
  const fields = {
    isSimulation: false,
    userId,
    setUserId: () => { throw new Meteor.Error('not-allowed', 'A leave save signs no one in.') },
    connection: null,
    randomSeed: Random.id(),
  }
  // Meteor's own invocation (ddp-common, there with ddp-server; not a package this app names), or its fields alone
  const MethodInvocation = globalThis.Package?.['ddp-common']?.DDPCommon?.MethodInvocation
  const invocation = MethodInvocation ? new MethodInvocation(fields) : { ...fields, unblock() {} }
  return DDP._CurrentMethodInvocation.withValue(invocation, () => handler.apply(invocation, options ? [input, options] : [input]))
}

app.post(LEAVE_SAVE_PATH, async (req, res) => {
  try {
    const answer = await handleLeaveSave({
      body: req.body,
      headerToken: req.get('x-slatebox-login-token') || null,
      origin: req.get('origin') || null,
      host: req.get('host') || null,
      size: Number(req.get('content-length')) || 0,
    }, { userIdOfToken, slateExists: async id => Boolean(await Slates.findOneAsync({ _id: id }, { fields: { _id: 1 } })), run, allow, address: clientAddress(req, forwardedCount),
      alreadyAnswered })
    res.status(answer.status).type('text/plain').setHeader('Cache-Control', 'no-store')
    res.send(answer.text)
  } catch (error) {
    console.warn('[leave-save]', error?.message) // eslint-disable-line no-console
    res.status(500).type('text/plain').send('Not saved.')
  }
})
