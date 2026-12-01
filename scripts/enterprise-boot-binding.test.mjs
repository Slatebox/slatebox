// The server's start, as far as the action registry and the exec client go: the real enterprise
// module registers into a host (server/enterprise.js → loadEnterprise), the app registry takes its
// actions (server/actions/mount.js), and exec builds its client manifest from that registry
// (server/exec/system.mjs → buildClientManifest → checkBinding). Any action that breaks the
// binding contract (a bound write without idempotency, a bound output that is not an object)
// stops the server at boot; this test stops it here first. Both editions, every piece switched on,
// so every action that can be registered is.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/enterprise-boot-binding.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEnterpriseHost, loadEnterprise } from '../web/app/server/enterprise-loader.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import * as enterprise from '../enterprise/server/index.js'

const live = { enabled: true, on: true, zoom: { rtms: true, panel: true, import: true } }
const editions = {
  'self-host': { settings: { public: { env: 'selfhost', edition: 'self-host' }, live }, access: () => ({ unlocked: true, via: 'self-host', reason: 'self_host' }) },
  cloud: { settings: { public: { edition: 'cloud' }, live }, access: () => ({ unlocked: true, via: 'cloud', reason: 'key' }) },
}

for (const [edition, { settings, access }] of Object.entries(editions)) {
  test(`${edition}: every enterprise action registers and binds into the exec client the server builds at start`, () => {
    const host = createEnterpriseHost()
    const result = loadEnterprise({ settings, access, load: () => enterprise, host })
    assert.equal(result.loaded, true)
    assert.equal(result.edition, edition)
    assert.ok(host.actions.length > 0, 'the enterprise module registered actions')
    const registry = createAppRegistry({ extraActions: host.actions })
    const manifest = buildClientManifest(registry)
    const bound = boundActions(registry).map((action) => action.id)
    assert.ok(bound.length > 0)
    // The Zoom sign-in pieces from Listening to calls are among them (the boot crash of train 17).
    for (const id of ['live.zoom.pairings', 'live.zoom.unpair']) assert.ok(bound.includes(id), `${id} is bound`)
    for (const action of boundActions(registry).filter((a) => a.kind === 'write'))
      assert.ok(['optional', 'required'].includes(action.idempotency), `${action.id} declares idempotency`)
    assert.ok(JSON.stringify(manifest).includes('live.zoom.unpair'))
    // Agent parity 2 (2026-11-30): the writes and reads it bound, open-source and enterprise, are in the manifest
    // the server builds at start (each write declares idempotency, checked above for every bound write).
    const methods = new Set(manifest.methods.map((method) => method.name))
    for (const id of ['recipes.pauseMine', 'recipes.team.get', 'smartComponents.refine', 'slates.updateSettings', 'versions.list', 'versions.get', 'versions.restore',
      'presentations.live.start', 'presentations.live.move', 'presentations.live.end', 'presentations.live.get'])
      assert.ok(bound.includes(id) && methods.has(id), `${id} is bound into the exec client`)
    // a person's permissions outside Slatebox are their agent's too since 2026-11-30 (behind recipes:grant)
    for (const id of ['recipes.grant', 'recipes.revoke', 'recipes.decideWrite']) assert.ok(bound.includes(id) && methods.has(id), `${id} is bound into the exec client`)
    // and what stays a team admin's or an administrator's never is
    for (const id of ['recipes.team.set', 'recipes.admin.setEnabled', 'recipes.admin.pauseAll']) assert.equal(methods.has(id), false, `${id} stays a person's`)
  })
}
