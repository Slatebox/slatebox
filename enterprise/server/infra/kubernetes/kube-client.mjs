// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A GET-only client for a Kubernetes API server, with no dependencies (the reporter image carries
// nothing else). Read-only by design: the one thing it can do is get(path), and that path must be a
// list endpoint collect.mjs reads (ALLOWED_PATH). There is no other method, no body, no watch
// stream, no exec, no proxy. A refused path never leaves the process.
//
// Auth: a bearer token (a ServiceAccount's, read fresh from its file each call so a rotated token
// is used) or a client certificate. The server's CA is always checked: there is no "insecure" mode.
import { request as httpsRequest } from 'node:https'
import { readFileSync } from 'node:fs'
import { ALLOWED_PATH } from './collect.mjs'

export const CLIENT_LIMITS = Object.freeze({ timeoutMs: 20_000, maxBodyBytes: 32 * 1024 * 1024 })
export const IN_CLUSTER = Object.freeze({
  tokenFile: '/var/run/secrets/kubernetes.io/serviceaccount/token',
  caFile: '/var/run/secrets/kubernetes.io/serviceaccount/ca.crt',
})

const refused = (message, extra = {}) => Object.assign(new Error(message), { code: 'refused', ...extra })

/**
 * options: { server: 'https://host:port', ca?, cert?, key?, token?, tokenFile?, transport?, readFile?, limits? }
 * → { get(path, { accept }) }
 */
export function createKubeClient({ server, ca, cert, key, token, tokenFile, transport = httpsRequest, readFile = readFileSync, limits = CLIENT_LIMITS } = {}) {
  let base
  try {
    base = new URL(server)
  } catch {
    throw refused('The cluster address is not a URL.')
  }
  if (base.protocol !== 'https:') throw refused('The cluster address must use https.')
  const bearer = () => (tokenFile ? String(readFile(tokenFile, 'utf8')).trim() : token)

  function get(path, { accept = 'application/json' } = {}) {
    if (typeof path !== 'string' || !ALLOWED_PATH.test(path)) return Promise.reject(refused('Slatebox reads only the lists it names.', { path: String(path).slice(0, 120) }))
    const headers = { Accept: accept, 'User-Agent': 'slatebox-k8s-reader/1' }
    const auth = bearer()
    if (auth) headers.Authorization = `Bearer ${auth}`
    return new Promise((resolve, reject) => {
      const req = transport({
        method: 'GET',
        protocol: 'https:',
        hostname: base.hostname,
        port: base.port || 443,
        path: (base.pathname.replace(/\/$/, '') || '') + path,
        headers,
        ...(ca && { ca }),
        ...(cert && { cert }),
        ...(key && { key }),
        rejectUnauthorized: true,
        timeout: limits.timeoutMs,
      }, (res) => {
        const chunks = []
        let size = 0
        res.on('data', (chunk) => {
          size += chunk.length
          if (size > limits.maxBodyBytes) {
            req.destroy(Object.assign(new Error('The answer is too large.'), { status: 413 }))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) return reject(Object.assign(new Error(`The cluster answered ${res.statusCode}.`), { status: res.statusCode }))
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
          } catch {
            reject(Object.assign(new Error('The cluster did not answer JSON.'), { status: 502 }))
          }
        })
        res.on('error', reject)
      })
      req.on('timeout', () => req.destroy(Object.assign(new Error('The cluster did not answer in time.'), { status: 504 })))
      req.on('error', reject)
      req.end()
    })
  }

  return Object.freeze({ get })
}

/** The client a pod uses: its ServiceAccount's token and the cluster's CA, as Kubernetes mounts them. */
export function inClusterClient({ env = process.env, readFile = readFileSync, transport } = {}) {
  const host = env.KUBERNETES_SERVICE_HOST
  const port = env.KUBERNETES_SERVICE_PORT || '443'
  if (!host) throw refused('This is not running in a cluster (KUBERNETES_SERVICE_HOST is not set).')
  const server = `https://${host.includes(':') ? `[${host}]` : host}:${port}`
  return createKubeClient({ server, ca: readFile(IN_CLUSTER.caFile), tokenFile: IN_CLUSTER.tokenFile, readFile, ...(transport && { transport }) })
}
