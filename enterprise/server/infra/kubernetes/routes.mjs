// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The two web addresses a cluster uses (Express handlers, registered through api.addRoute):
//   GET  /infra/k8s/agent.yaml?code=<code>  the reporter manifest, with a token minted for it; the code
//                                           works once (connections.mjs redeem)
//   POST /infra/k8s/snapshots               a reporter's snapshot (intake.mjs), its raw body read here
//                                           (server/raw-body-paths.mjs keeps express.json off it)
// Neither echoes what was sent, and neither logs a code or a token.
import { requestBucket } from '/server/metering/client-address.mjs'
import { MANIFEST_PATH, SNAPSHOT_PATH } from './connections.mjs'
import { renderManifest } from './manifest.mjs'
import { INTAKE_LIMITS } from './intake.mjs'

const noStore = (res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
}
const sendJson = (res, status, body, headers = {}) => {
  res.statusCode = status
  noStore(res)
  res.setHeader('Content-Type', 'application/json')
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(JSON.stringify(body))
}

export const readRaw = (req, limit) => new Promise((resolve, reject) => {
  if (Buffer.isBuffer(req.body)) return resolve(req.body)
  const chunks = []
  let size = 0
  req.on('data', (chunk) => {
    size += chunk.length
    if (size > limit) {
      reject(Object.assign(new Error('too large'), { status: 413 }))
      req.destroy?.()
      return
    }
    chunks.push(chunk)
  })
  req.on('end', () => resolve(Buffer.concat(chunks)))
  req.on('error', reject)
})

/** deps: { running() → { connections, intake } | null, origin(), log } → [{ method, path, handler }] */
export function kubernetesRoutes({ running, origin, log = () => {} }) {
  return [
    {
      method: 'GET',
      path: MANIFEST_PATH,
      async handler(req, res) {
        const service = running()
        if (!service) return sendJson(res, 503, { error: { code: 'starting', message: 'Slatebox is starting. Try again in a moment.' } }, { 'Retry-After': '10' })
        try {
          const { connection, token } = await service.connections.redeem(req.query?.code)
          const text = renderManifest({ origin: origin(), token, clusterName: connection.name })
          log({ kind: 'k8s_manifest', connectionId: connection.id })
          res.statusCode = 200
          noStore(res)
          res.setHeader('Content-Type', 'application/yaml; charset=utf-8')
          return res.end(text)
        } catch (error) {
          if (error?.status === 404) return sendJson(res, 404, { error: { code: 'not_found', message: error.message } })
          log({ kind: 'k8s_manifest_failed' })
          return sendJson(res, 500, { error: { code: 'internal_error', message: 'The manifest could not be made. Try again.' } })
        }
      },
    },
    {
      method: 'POST',
      path: SNAPSHOT_PATH,
      async handler(req, res) {
        const service = running()
        if (!service) return sendJson(res, 503, { error: { code: 'starting', message: 'Slatebox is starting. Try again in a moment.' } }, { 'Retry-After': '30' })
        try {
          // the body is read only once the token checks out (intake.mjs)
          const rawBody = () => readRaw(req, INTAKE_LIMITS.bodyBytes + 1)
          const out = await service.intake.handle({ headers: req.headers, rawBody, ip: requestBucket(req) })
          return sendJson(res, out.status, out.body, out.headers)
        } catch (error) {
          if (error?.status === 413) return sendJson(res, 413, { error: { code: 'too_large', message: 'The snapshot is over 4 MB.' } })
          log({ kind: 'k8s_snapshot_failed' })
          return sendJson(res, 500, { error: { code: 'internal_error', message: 'The snapshot could not be kept. It will be sent again.' } })
        }
      },
    },
  ]
}
