// Every address the enterprise code opens has said how it treats a student account (enterprise/server/student-apps.mjs). The server
// asks the same as it starts, and does not start without: this names the address, before any test that loads the server does.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './meteor-stubs.mjs'
import { createEnterpriseHost, loadEnterprise } from '../web/app/server/enterprise-loader.mjs'
import { DOORS } from '../enterprise/server/student-apps.mjs'

test('a new route or socket says how it treats a student account', async () => {
  const enterprise = await import('../enterprise/server/index.js')
  const there = new Set()
  for (const edition of ['cloud', 'self-host']) {
    const host = createEnterpriseHost()
    // (without the rule, so that every one of them registers)
    loadEnterprise({ settings: { public: { edition }, infra: { kubernetes: { enabled: true } } }, host, log() {}, access: () => ({ unlocked: true, via: edition }), load: () => enterprise })
    for (const { method, path } of host.routes) there.add(`${method} ${path}`)
    for (const { path } of host.sockets) there.add(`SOCKET ${path}`)
  }
  assert.ok(there.size > 15, `${there.size} addresses`)
  const silent = [...there].filter((door) => !DOORS.includes(door)).sort()
  assert.equal(silent.length, 0, `The whole server will not start: ${silent.join(', ')} ${silent.length === 1 ? 'is' : 'are'} new and not in enterprise/server/student-apps.mjs. `
    + 'If a student account can come there, ask the rule in the handler and name the address in DOORS_ASK, with a test in PROOFS (scripts/student-outside-apps.test.mjs). '
    + 'If none can, name it in DOORS_WITHOUT_STUDENTS under the reason why.')
})
