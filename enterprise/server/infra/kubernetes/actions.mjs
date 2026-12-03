// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Kubernetes clusters as registry actions (infra.kubernetes.*). Connecting makes a one-line install
// command for a read-only reporter in the cluster; nothing in a cluster is ever changed by Slatebox.
// Connect, install and disconnect are people's own (in the app); agents may list.
import { defineAction } from '/server/actions/registry.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }
const ID = { type: 'string', pattern: '^[a-f0-9]{24}$', description: 'The cluster connection\'s id.' }
const BY_ID = { type: 'object', properties: { connectionId: ID }, required: ['connectionId'], additionalProperties: false }
const CLUSTER = (input) => ({ type: 'integration', id: input?.connectionId || 'kubernetes', name: 'Kubernetes' })
const INSTALL = obj({ code: { type: 'string' }, command: { type: 'string' }, expiresAt: {} })

/** The actions, over a getter for the running service (set at server start). */
export function kubernetesActions(service) {
  const run = (name) => async (principal, input) => ({ status: 200, body: await service()[name](principal, input) })
  const common = { toolset: 'connectors', mounts: { ddp: true } }
  const write = { ...common, kind: 'write', idempotency: 'optional', changesNoSlate: true, scope: 'slates:write', principals: ['person'] }
  // No idempotency record for the answers that carry a secret (an install code, a reporter token):
  // a stored answer would keep it on the server in plain text for a day, where only hashes belong.
  const secretWrite = { ...write, idempotency: 'none' }
  return [
    defineAction({
      ...common,
      id: 'infra.kubernetes.list',
      title: 'Connected clusters',
      description: 'Your connected Kubernetes clusters: name, state and when the last snapshot came in. Never a token.',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      input: NONE,
      output: obj({ clusters: { type: 'array', items: obj({ id: { type: 'string' }, name: { type: 'string' }, mode: { type: 'string' }, state: { type: 'string' }, lastSnapshotAt: {} }) } }),
      handler: run('list'),
    }),
    defineAction({
      ...secretWrite,
      id: 'infra.kubernetes.connect',
      title: 'Connect a Kubernetes cluster',
      description: 'Names a cluster and answers a one-line command (kubectl apply) that installs a small read-only reporter in it. The reporter reads names, workloads, services and routing (never Secrets, never ConfigMap contents) and sends them to Slatebox; Slatebox never connects in. The command works once, for 30 minutes. People only.',
      input: { type: 'object', properties: { name: { type: 'string', maxLength: 80 }, projectId: { type: 'string', maxLength: 64 } }, required: ['name'], additionalProperties: false },
      output: obj({ connection: obj({ id: { type: 'string' }, name: { type: 'string' }, state: { type: 'string' } }), install: INSTALL }),
      audit: { action: 'integration.changed', target: (input, output) => ({ type: 'integration', id: output?.connection?.id || 'kubernetes', name: 'Kubernetes' }), details: () => ({ actionId: 'infra.kubernetes.connect' }) },
      handler: run('connect'),
    }),
    defineAction({
      ...secretWrite,
      id: 'infra.kubernetes.installCommand',
      title: 'New install command',
      description: 'Another one-line install command for a connected cluster (the last one expired, or to install again). Installing again replaces the reporter\'s token. People only.',
      input: BY_ID,
      output: INSTALL,
      audit: { action: 'integration.changed', target: CLUSTER, details: () => ({ actionId: 'infra.kubernetes.installCommand' }) },
      handler: run('installCommand'),
    }),
    defineAction({
      ...secretWrite,
      id: 'infra.kubernetes.helmToken',
      title: 'Reporter token for Helm',
      description: 'The reporter token for installing with the Helm chart instead of kubectl, shown this once. It replaces the earlier token. People only.',
      input: BY_ID,
      output: obj({ token: { type: 'string' }, snapshotUrl: { type: 'string' } }),
      audit: { action: 'integration.changed', target: CLUSTER, details: () => ({ actionId: 'infra.kubernetes.helmToken' }) },
      handler: run('helmToken'),
    }),
    defineAction({
      ...write,
      id: 'infra.kubernetes.disconnect',
      title: 'Disconnect a cluster',
      description: 'Stops accepting the cluster\'s snapshots at once and forgets the last one. Answers the command that removes the reporter from the cluster (Slatebox never changes the cluster itself). People only.',
      input: BY_ID,
      output: obj({ removed: { type: 'boolean' }, uninstall: { type: 'string' } }),
      audit: { action: 'integration.removed', target: CLUSTER },
      handler: run('disconnect'),
    }),
  ]
}
