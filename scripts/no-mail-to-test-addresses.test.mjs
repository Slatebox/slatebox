// The screen in front of every send (web/app/server/email/setup.js, Email.hookSend): reserved,
// undeliverable addresses (RFC 2606 / 6761) never reach the mail service, real recipients on the same
// mail still do, and a mail with only reserved recipients is dropped without an error.
import assert from 'node:assert/strict'
import test from 'node:test'
import { domainOf, undeliverable, screenField, screenEmail } from '../web/app/server/email/no-test-addresses.mjs'

test('domainOf reads the domain, with a display name or a trailing dot, and nothing from a non-address', () => {
  assert.equal(domainOf('a@b.com'), 'b.com')
  assert.equal(domainOf('Name <a@qa.slatebox.invalid>'), 'qa.slatebox.invalid')
  assert.equal(domainOf('  Name Here <A@B.COM>  '), 'b.com')
  assert.equal(domainOf('a@b.com.'), 'b.com')
  assert.equal(domainOf('nope'), '')
  assert.equal(domainOf(''), '')
  assert.equal(domainOf(null), '')
  assert.equal(domainOf(42), '')
})

test('undeliverable is true for the reserved names, and only those', () => {
  for (const r of [
    'qa+1@qa.slatebox.invalid', 'x@foo.test', 'y@sub.example', 'z@host.localhost',
    'a@invalid', 'a@localhost', 'u@example.com', 'u@example.net', 'u@example.org',
    'Name <q@qa.slatebox.invalid>', 'A@EXAMPLE.COM', 'a@b.com.invalid',
  ]) assert.equal(undeliverable(r), true, r)
  for (const r of [
    'real@slatebox.com', 'a@gmail.com', 'a@example.company.com', 'a@test.com',
    'a@notexample.com', 'a@invalid.com', 'a@localhost.io', '', 'garbage', 'a@', 'a@.',
  ]) assert.equal(undeliverable(r), false, r)
})

test('screenField drops the reserved recipients and keeps the field in the shape it came in', () => {
  // array in, array out
  assert.deepEqual(screenField(['real@slatebox.com', 'x@qa.slatebox.invalid']), { value: ['real@slatebox.com'], dropped: 1 })
  // comma string in, comma string out
  assert.deepEqual(screenField('a@example.com, b@slatebox.com'), { value: 'b@slatebox.com', dropped: 1 })
  // all reserved
  assert.deepEqual(screenField(['x@a.invalid', 'y@b.test']), { value: [], dropped: 2 })
  // nothing reserved: returned unchanged (same reference, dropped 0)
  const clean = ['one@slatebox.com', 'two@slatebox.com']
  const kept = screenField(clean)
  assert.equal(kept.value, clean)
  assert.equal(kept.dropped, 0)
  // absent fields
  assert.deepEqual(screenField(null), { value: null, dropped: 0 })
  assert.deepEqual(screenField(undefined), { value: undefined, dropped: 0 })
})

test('screenEmail mutates in place, keeps real recipients, and says whether to deliver', () => {
  const mixed = { to: ['real@slatebox.com', 'x@qa.slatebox.invalid'], subject: 's' }
  assert.deepEqual(screenEmail(mixed), { deliver: true, dropped: 1 })
  assert.deepEqual(mixed.to, ['real@slatebox.com'])

  const str = { to: 'a@example.com, b@slatebox.com' }
  assert.deepEqual(screenEmail(str), { deliver: true, dropped: 1 })
  assert.equal(str.to, 'b@slatebox.com')

  // real recipient only in cc/bcc still delivers
  const spread = { to: 'bad@x.invalid', cc: 'ok@slatebox.com', bcc: 'also@qa.slatebox.invalid' }
  assert.deepEqual(screenEmail(spread), { deliver: true, dropped: 2 })
  assert.equal(spread.to, '')
  assert.equal(spread.cc, 'ok@slatebox.com')
  assert.equal(spread.bcc, '')

  // every recipient reserved: nothing to deliver
  const none = { to: ['x@qa.slatebox.invalid'], cc: 'y@foo.test' }
  assert.deepEqual(screenEmail(none), { deliver: false, dropped: 2 })

  // all real: unchanged, delivers
  const clean = { to: 'real@slatebox.com', cc: ['team@slatebox.com'] }
  assert.deepEqual(screenEmail(clean), { deliver: true, dropped: 0 })
  assert.equal(clean.to, 'real@slatebox.com')

  // no recipients at all: do not deliver, nothing dropped
  assert.deepEqual(screenEmail({ subject: 'x' }), { deliver: false, dropped: 0 })
})
