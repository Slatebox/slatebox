// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The clouds vendor as the recipes runtime starts it (enterprise/server/recipes/index.mjs
// VENDOR_FACTORIES): the credentials vault and a guarded fetch borrowed from the running integrations
// (connectors-hand-off, set by enterprise/server/meteor.js). MCP sessions go through mcp-session.mjs (the
// person's token bound to the server's own origin); Hetzner's API through a fetch that reaches
// api.hetzner.cloud only, GET only. Until the integrations start, or with them off, a cloud answers
// "connect it again", never a token from anywhere else. The registry clouds (registry-clouds.mjs) borrow
// the same vault and fetch, the server's settings (each one's owner setup) and the Kubernetes service
// (infra/kubernetes, set at its start: kubernetes-hand-off.mjs).
import { open } from '/server/metering/vault.mjs'
import { recipeConnectors } from '../connectors-hand-off.mjs'
import { kubernetesService } from '../../../infra/kubernetes/hand-off.mjs'
import { createRegistryClouds } from './registry-clouds.mjs'
import { listAllTools, withSession } from '../../../mcp-session.mjs'
import { createCloudsVendor } from './index.mjs'
import { judgeCall } from '../../../money.mjs'

const HETZNER_HOST = 'api.hetzner.cloud'
const signInNeeded = () => Object.assign(new Error('Connect this cloud again.'), { name: 'SignInNeeded', code: 'needs_sign_in' })

export function cloudsVendorFactory({ log = () => {}, settings = {}, master = null } = {}) {
  const found = () => recipeConnectors()
  const vault = () => {
    const c = found()
    if (!c?.vault || !c.clouds?.fetch) throw signInNeeded()
    return c.vault
  }
  const registry = createRegistryClouds({
    vault,
    fetch: () => {
      vault()
      return found().clouds.fetch
    },
    settings: () => settings,
    env: process.env,
    master,
    open,
    kubernetes: kubernetesService,
    signIns: () => found()?.clouds?.signIns || null,
    log: (entry) => log({ ...entry }),
  })
  return createCloudsVendor({
    registry,
    tokenFor: (userId, address) => vault().tokenFor(userId, address),
    saveKey: (userId, address, token) => vault().save({ userId, address, resource: address, issuer: 'key', kind: 'key', tokens: { accessToken: token } }),
    removeKey: (userId, address) => vault().remove(userId, address),
    hasCredential: async (userId, address) => {
      const doc = await vault().describe(userId, address).catch(() => null)
      return Boolean(doc && doc.status !== 'needs_sign_in')
    },
    accountKey: (userId, address) => vault().signInOf(userId, address),
    mcpSession: (address, token, fn) => withSession(address, found().clouds.fetch, (client) => fn({
      listTools: () => listAllTools(client),
      // It only reads: a call that waits for its connection's owner, for whatever reason, is never sent from here.
      callTool: async (name, args) => {
        const verdict = judgeCall({ name }, args || {}, address)
        if (verdict.refused || verdict.money) throw Object.assign(new Error('That is not a lookup.'), { status: 403, code: 'blocked' })
        return client.callTool({ name, arguments: args || {} })
      },
    }), { token }),
    restGet: async (url, token) => {
      const target = new URL(url)
      if (target.protocol !== 'https:' || target.hostname !== HETZNER_HOST) throw Object.assign(new Error('Not Hetzner Cloud\'s API.'), { status: 400, code: 'blocked' })
      const res = await found().clouds.fetch(target.href, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
      if (!res.ok) throw Object.assign(new Error(`Hetzner Cloud answered ${res.status}.`), { status: res.status, code: res.status === 401 ? 'needs_sign_in' : 'unreachable' })
      return res.json()
    },
    log: (entry) => log({ ...entry }),
  })
}
cloudsVendorFactory.routes = () => []
