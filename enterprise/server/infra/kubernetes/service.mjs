// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Kubernetes connection service the actions and routes share: connections (connections.mjs),
// the snapshot intake (intake.mjs), and, on a self-hosted install, the clusters its admin named by
// kubeconfig (settings.infra.kubernetes.kubeconfigs: [{ id, name, path, context? }]).
import { createConnections, publicConnection } from './connections.mjs'
import { createIntake } from './intake.mjs'

const problem = (status, code, message) => Object.assign(new Error(message), { status, code })
const signedIn = (principal) => {
  if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') throw problem(401, 'sign_in', 'Save your account to connect a cluster.')
  return principal.userId
}

/** deps: { store, clock, origin(), log, via, settings } */
export function createKubernetesService({ store, clock = Date.now, origin = () => '', log = () => {}, via = 'cloud', settings = {}, held = undefined }) {
  const connections = createConnections({ store, clock, origin })
  const intake = createIntake({ connections, store, clock, log, held })
  // admin-named kubeconfigs: self-hosted only, and only their names and ids ever leave the server
  const kubeconfigs = () => (via === 'self-host' && Array.isArray(settings?.infra?.kubernetes?.kubeconfigs) ? settings.infra.kubernetes.kubeconfigs : [])
    .filter((entry) => entry && /^[a-z0-9-]{1,40}$/.test(entry.id) && typeof entry.path === 'string')

  return {
    origin,
    connections,
    intake,
    kubeconfigs,
    async list(principal) {
      const ownerId = signedIn(principal)
      const fromServer = kubeconfigs().map((entry) => ({ id: `kubeconfig:${entry.id}`, name: String(entry.name || entry.id).slice(0, 80), mode: 'kubeconfig', state: 'active' }))
      return { clusters: [...(await connections.list({ ownerId })), ...fromServer] }
    },
    async connect(principal, input) {
      const ownerId = signedIn(principal)
      return connections.create({ ownerId, projectId: input?.projectId ?? null, name: input?.name })
    },
    async installCommand(principal, input) {
      return connections.installCode({ ownerId: signedIn(principal), connectionId: input?.connectionId })
    },
    async helmToken(principal, input) {
      return connections.issueToken({ ownerId: signedIn(principal), connectionId: input?.connectionId })
    },
    async disconnect(principal, input) {
      return connections.revoke({ ownerId: signedIn(principal), connectionId: input?.connectionId })
    },
    publicConnection,
  }
}
