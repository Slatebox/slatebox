// The screen in front of Mailgun sends (web/app/server/email/setup.js, Email.hookSend, installed only
// when MAIL_URL is a Mailgun host): reserved, undeliverable addresses (RFC 2606 / 6761) never reach the
// mail service, real recipients on the same mail still do, a mail with only reserved recipients is dropped
// without an error, and a mail with no to/cc/bcc passes through untouched. On a self-hosted instance (its
// own SMTP, a local catcher, or no server) the screen is not installed at all.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { domainOf, undeliverable, screenField, screenEmail, isMailgunHost, installTestAddressScreen } from '../web/app/server/email/no-test-addresses.mjs'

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
    'a@mail.example.com', 'a@deep.sub.example.net', 'a@x.example.org',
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

  // no to/cc/bcc at all (recipients ride in an envelope or raw message): nothing dropped, passes through
  assert.deepEqual(screenEmail({ subject: 'x' }), { deliver: true, dropped: 0 })
  const enveloped = { envelope: { to: ['who@real.com'] }, raw: 'From: a\r\n\r\nhi' }
  assert.deepEqual(screenEmail(enveloped), { deliver: true, dropped: 0 })
  assert.deepEqual(enveloped, { envelope: { to: ['who@real.com'] }, raw: 'From: a\r\n\r\nhi' })

  // a { name, address } recipient is kept untouched even when a string beside it is dropped
  const objs = { to: [{ name: 'Ada', address: 'ada@real.com' }, 'x@a.invalid'] }
  assert.deepEqual(screenEmail(objs), { deliver: true, dropped: 1 })
  assert.deepEqual(objs.to, [{ name: 'Ada', address: 'ada@real.com' }])
})

test('isMailgunHost is true only for Mailgun, parsing the host and ignoring userinfo, port and path', () => {
  for (const u of [
    'smtp://user:pass@smtp.mailgun.org:587', 'smtp://postmaster%40d:p@mailgun.org',
    'smtps://u:p@email.eu.mailgun.org:465', 'https://api.mailgun.org/v3',
  ]) assert.equal(isMailgunHost(u), true, u)
  for (const u of [
    'smtp://u:p@smtp.mycompany.com:587', 'smtp://localhost:1025', 'smtp://u:p@mailcatcher.local',
    'smtp://u:p@notmailgun.org.evil.com', 'smtp://u:p@mailgun.org.other.com',
    'https://mailgun.example.com', '', null, 42, 'not a url',
  ]) assert.equal(isMailgunHost(u), false, String(u))
})

test('installTestAddressScreen installs the hook only for Mailgun, and the hook drops reserved recipients', () => {
  const fakeEmail = () => { const hooks = []; return { hooks, hookSend(fn) { hooks.push(fn); return { stop() {} } } } }

  // not Mailgun: nothing is installed, so logs and catchers are untouched
  for (const u of ['smtp://u:p@mailcatcher.local', 'smtp://localhost:1025', '', undefined]) {
    const E = fakeEmail()
    assert.equal(installTestAddressScreen(E, u), false, String(u))
    assert.equal(E.hooks.length, 0, String(u))
  }

  // Mailgun: one hook is installed (deleting it from setup.js would leave E.hooks empty → this goes red)
  const E = fakeEmail()
  const logged = []
  assert.equal(installTestAddressScreen(E, 'smtp://u:p@smtp.mailgun.org:587', (m) => logged.push(m)), true)
  assert.equal(E.hooks.length, 1)
  const hook = E.hooks[0]

  // a reserved recipient is dropped; a real one still sends (hook returns true)
  const mixed = { to: ['real@slatebox.com', 'qa@qa.slatebox.invalid'] }
  assert.equal(hook(mixed), true)
  assert.deepEqual(mixed.to, ['real@slatebox.com'])

  // only reserved recipients: the send is cancelled (hook returns false), no address is logged
  const allBad = { to: 'qa@qa.slatebox.invalid', cc: 'x@foo.test' }
  assert.equal(hook(allBad), false)

  // a real mail with nothing reserved sails through
  assert.equal(hook({ to: 'real@slatebox.com' }), true)
  assert.doesNotMatch(logged.join('\n'), /invalid|foo\.test|qa\.slatebox/)
})

test('setup.js wires the screen right after MAIL_URL is set (red if the line is removed, commented out, or moved up)', () => {
  const source = readFileSync(new URL('../web/app/server/email/setup.js', import.meta.url), 'utf8')
  // the install line must be a real line (not inside a comment), and must come after MAIL_URL is set,
  // with only comment lines between — so switching the screen off on Cloud can't pass unnoticed
  assert.match(source, /process\.env\.MAIL_URL = Meteor\.settings\.mailGun\.server\n(?:  \/\/.*\n)*  installTestAddressScreen\(Email, process\.env\.MAIL_URL\)\n/)
})
