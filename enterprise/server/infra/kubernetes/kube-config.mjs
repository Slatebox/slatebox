// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Self-hosted installs only: read a cluster straight from a kubeconfig file on the Slatebox server
// (settings.infra.kubernetes.kubeconfigs: [{ id, name, path, context? }]), instead of the in-cluster
// reporter. Never on Slatebox Cloud: Cloud holds no cluster credentials, and reaches no cluster.
//
// The file is JSON (no YAML parser ships with the server): make it with
//   kubectl config view --raw --minify --flatten -o json > /etc/slatebox/kube/prod.json
// It is read when a run needs it and never stored, copied, logged or returned. Supported
// credentials: a bearer token (token or tokenFile) or a client certificate, with the cluster's CA.
// Refused: exec plugins and auth-provider (they run programs on the server), username/password,
// and insecure-skip-tls-verify. For EKS, GKE and AKS, make a ServiceAccount token kubeconfig bound
// to the same read-only ClusterRole the reporter uses (enterprise/infra-agent/kubernetes/README.md).
import { readFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { createKubeClient } from './kube-client.mjs'

const refused = (message) => Object.assign(new Error(message), { code: 'refused' })
const named = (list, name) => (Array.isArray(list) ? list.find((entry) => entry?.name === name) : undefined)
const b64 = (value) => (typeof value === 'string' && value ? Buffer.from(value, 'base64') : undefined)

/**
 * text: the kubeconfig as JSON; options: { context?, via, baseDir?, readFile? }
 * → the options for createKubeClient (never returned to a person)
 */
export function clientOptionsFromKubeconfig(text, { context, via, baseDir = '/', readFile = readFileSync } = {}) {
  if (via !== 'self-host') throw refused('A kubeconfig on the server works on self-hosted installs only. On Slatebox Cloud, install the read-only reporter in the cluster.')
  let config
  try {
    config = JSON.parse(String(text || ''))
  } catch {
    throw refused('The kubeconfig is not JSON. Write it with: kubectl config view --raw --minify --flatten -o json')
  }
  const contextName = context || config?.['current-context']
  const ctx = named(config?.contexts, contextName)?.context
  if (!ctx) throw refused(`The kubeconfig has no context named ${String(contextName || '(none)').slice(0, 80)}.`)
  const cluster = named(config?.clusters, ctx.cluster)?.cluster
  const user = named(config?.users, ctx.user)?.user || {}
  if (!cluster?.server) throw refused('The kubeconfig context names no cluster address.')
  if (cluster['insecure-skip-tls-verify']) throw refused('The kubeconfig turns off certificate checks (insecure-skip-tls-verify). Slatebox always checks the cluster\'s certificate.')
  if (user.exec || user['auth-provider']) throw refused('The kubeconfig signs in by running a program (exec or auth-provider). Use a ServiceAccount token kubeconfig instead.')
  if (user.username || user.password) throw refused('The kubeconfig signs in with a password. Use a ServiceAccount token kubeconfig instead.')
  const file = (path) => readFile(isAbsolute(path) ? path : resolve(baseDir, path))
  const options = { server: cluster.server }
  const ca = b64(cluster['certificate-authority-data']) || (cluster['certificate-authority'] ? file(cluster['certificate-authority']) : undefined)
  if (ca) options.ca = ca
  if (user.token) options.token = String(user.token)
  else if (user.tokenFile) options.tokenFile = isAbsolute(user.tokenFile) ? user.tokenFile : resolve(baseDir, user.tokenFile)
  else {
    const cert = b64(user['client-certificate-data']) || (user['client-certificate'] ? file(user['client-certificate']) : undefined)
    const key = b64(user['client-key-data']) || (user['client-key'] ? file(user['client-key']) : undefined)
    if (!cert || !key) throw refused('The kubeconfig user has no token and no client certificate.')
    options.cert = cert
    options.key = key
  }
  return options
}

/** A GET-only client for one configured kubeconfig ({ path, context? }). */
export function kubeconfigClient(entry, { via, readFile = readFileSync, transport } = {}) {
  if (!entry || typeof entry.path !== 'string' || !isAbsolute(entry.path)) throw refused('A kubeconfig is named by its absolute path on the server.')
  const options = clientOptionsFromKubeconfig(readFile(entry.path, 'utf8'), { context: entry.context, via, baseDir: dirname(entry.path), readFile })
  return createKubeClient({ ...options, readFile, ...(transport && { transport }) })
}
