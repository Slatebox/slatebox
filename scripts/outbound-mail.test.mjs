import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createOutbox, snapshot } from '../web/app/server/email/outbox.mjs'
import { sendFailure } from '../web/app/server/email/send-failure.mjs'
import { mailgunEvent } from '../web/app/server/email/mailgun-event.mjs'
import { verifyEmail, loginLink, resetPassword, enrollAccount } from '../web/app/server/email/templates.mjs'
import { renderTip } from '../web/app/server/tips/mail.mjs'

const address = 'sample@example.org'
const secret = 'sensitive_account_token'
const url = 'https://app.slatebox.com/login-link/' + secret
const msg = { from: 'Slatebox <info@slatebox.com>', to: address, ...loginLink({ firstName: 'Sam-Archive-Test', url }) }
function setup() {
  const docs = [], views = []
  const rows = {
    async insertMany(items) { docs.push(...items) },
    async updateOne(filter, patch) { Object.assign(docs.find(d => d._id === filter._id), patch.$set) },
    async findOne(filter) { return docs.find(d => d._id === filter._id) },
    async deleteMany({ userId }) { for (const d of docs.slice()) if (d.userId === userId) docs.splice(docs.indexOf(d), 1) },
  }
  const reads = { async insertOne(item) { views.push(item) } }
  const service = createOutbox({ rows, reads, master: { key: randomBytes(32), keyId: 'demo' }, userOf: async to => to === address ? 'member' : null })
  return { docs, views, rows, service }
}

test('only inert copies of account and campaign links survive, with the animated asset', () => {
  for (const render of [verifyEmail, loginLink, resetPassword, enrollAccount]) {
    const body = snapshot(render({ firstName: 'Sam-Archive-Test', url }))
    assert(!JSON.stringify(body).includes(secret))
    assert(!body.html.includes('href='))
    assert(body.text.includes('[link removed]'))
  }
  const tip = renderTip({ key: 'course', link: 'a'.repeat(48), remove: 'b'.repeat(48), address: 'Example Street' })
  const body = snapshot(tip)
  assert(!JSON.stringify(body).includes('a'.repeat(48)))
  assert(!JSON.stringify(body).includes('b'.repeat(48)))
  assert(body.html.includes('/tips/duet-course.gif'))
  assert(body.html.includes('Visualize everything'))
})
test('outgoing email is unchanged, one encrypted entry per address, detail views logged', async () => {
  const { docs, views, service } = setup()
  let sent
  const response = { accepted: [address], rejected: ['bad@example.org'] }
  const result = await service.send({ ...msg, cc: [address,'bad@example.org'] }, async opts => { sent = opts; return response })
  assert.equal(result, response)
  assert.equal(sent.text, msg.text)
  assert(sent.html.includes(secret))
  assert.equal(docs.length, 2)
  assert.equal(docs[0].status, 'accepted')
  assert.equal(docs[1].status, 'failed')
  for (const value of [secret, address, msg.subject, 'Sam-Archive-Test']) assert(!JSON.stringify(docs).includes(value))
  const detail = await service.detail(docs[0]._id, 'admin')
  assert.equal(detail.recipient, address)
  assert.equal(detail.userId, 'member')
  assert(detail.text.includes('Sam-Archive-Test'))
  assert(!detail.text.includes(secret))
  assert.equal(views[0].adminId, 'admin')
  assert(!JSON.stringify(views).includes(address))
  await service.forget('member')
  assert.equal(docs.length, 1)
})
test('send failure, suppression, missing archive and validation do not invent acceptance or resend', async () => {
  const { docs, service, rows } = setup()
  let count = 0
  await assert.rejects(service.send(msg, async () => { count++; throw Error('smtp') }), /smtp/)
  assert.equal(count, 1)
  assert.equal(docs[0].status, 'failed')
  await service.send(msg, async () => undefined)
  assert.equal(docs[1].status, 'skipped')
  rows.insertMany = async () => { throw Error('offline') }
  await service.send(msg, async () => { count++ })
  await assert.rejects(service.send({ ...msg, headers: { 'X-Slatebox-Tip': 'course' } }, async () => { count++ }), /archive/)
  assert.equal(count, 2)
  await assert.rejects(service.list({ userId: { $ne: null } }))
  await assert.rejects(service.list({ email: { $where: '' } }))
  assert.equal(await service.detail({ $ne: null }, 'admin'), null)
})
test('a mail that asks to confirm an address is marked, and no other', async () => {
  const { docs, service } = setup()
  const ok = async () => ({ accepted: [address] })
  await service.send({ to: address, ...verifyEmail({ firstName: 'Sam-Archive-Test', url: 'https://app.slatebox.com/verify-email/' + secret }) }, ok)
  for (const [render, path] of [[loginLink, 'login-link'], [resetPassword, 'reset-password'], [enrollAccount, 'enroll-account']]) {
    await service.send({ to: address, ...render({ firstName: 'Sam-Archive-Test', url: `https://app.slatebox.com/${path}/${secret}` }) }, ok)
  }
  assert.deepEqual(docs.map((d) => d.purpose), ['confirm', undefined, undefined, undefined])
  assert.equal(docs[0].status, 'accepted')
  assert(!('failure' in docs[0]))
  for (const value of [secret, address, 'Sam-Archive-Test']) assert(!JSON.stringify(docs).includes(value))
})
test('a failed send keeps the mail server\'s codes and never its words', async () => {
  const { docs, service } = setup()
  const refused = Object.assign(Error(`550 5.1.1 <${address}> no such mailbox`), { code: 'EENVELOPE', responseCode: 550, command: 'RCPT TO', response: `550 <${address}>` })
  await assert.rejects(service.send(msg, async () => { throw refused }), (error) => error === refused)
  assert.equal(docs[0].status, 'failed')
  assert.equal(docs[0].failure, 'EENVELOPE 550 RCPT TO')
  assert(!JSON.stringify(docs).includes(address))
  assert.equal(sendFailure(Object.assign(Error('x'), { code: 'ECONNREFUSED' })), 'ECONNREFUSED')
  assert.equal(sendFailure(Object.assign(Error('x'), { code: address, command: `RCPT TO:<${address}>` })), 'Error')
  for (const nothing of [undefined, null, 'x', {}]) assert.equal(sendFailure(nothing), 'unknown')
})
test('a confirmation that could not be sent leaves its reason in the log', () => {
  const read = path => readFileSync(new URL('../web/app/server/' + path, import.meta.url), 'utf8')
  for (const path of ['methods/users.js', 'passkeys/meteor.js']) {
    assert.match(read(path), /catch \(error\) \{\s*(?:console\.warn|log)\(`(?:\[mail\] )?a confirmation was not sent: \$\{sendFailure\(error\)\}`\).*\s*throw new Meteor\.Error\('verification-delivery'/)
  }
})
test('signed Mailgun event, expired and malformed callbacks', () => {
  const now = Date.now()
  const token = 'a'.repeat(50)
  const timestamp = String(Math.floor(now/1000))
  const key = 'local-fixture'
  const signature = createHmac('sha256', key).update(timestamp + token).digest('hex')
  const body = { signature: { timestamp, token, signature }, 'event-data': { timestamp: now/1000, event: 'delivered',
    recipient: address, message: { headers: { 'message-id': '<message@slatebox.com>' } } } }
  assert.equal(mailgunEvent(body,key,now).status,'delivered')
  assert.equal(mailgunEvent(body,key,now).message,'message@slatebox.com')
  assert.equal(mailgunEvent(body,key,now + 3600000), null)
  assert.equal(mailgunEvent(body,'other',now), null)
  assert.equal(mailgunEvent({},key,now), null)
})
test('email route and all admin mail methods require server authorization and a sandboxed preview', () => {
  const read = path => readFileSync(new URL('../web/app/' + path, import.meta.url),'utf8')
  const server = read('server/email/outbox-meteor.js') + read('server/tips/meteor.js')
  const methods = [...server.matchAll(/async 'admin\.mail\.(\w+)'\(.*?\) \{\s*await requireMailAdmin\(this.userId\)/g)]
  assert.deepEqual(methods.map(m=>m[1]).sort(),['configure','detail','heldArt','library','list','preview','priority','settings'])
  assert.match(server, /await isInstanceAdmin\(userId\)/)
  assert.match(read('imports/ui/SBRoutes.jsx'), /path="\/admin\/email" element=\{<PrivateRoute><AdminRoute><AdminEmail/)
  assert.match(read('imports/ui/pages/admin/AdminEmail.jsx'), /sandbox="" referrerPolicy="no-referrer"/)
})
