// Mounts every action that declares an HTTP route under /api/v1, plus the generated OpenAPI
// document. Each request is turned into (principal, input, key) and handed to registry.run.
import { announced, answerUnread, bodyPlace, limitBytes } from './body-places.mjs'
import { requestAddress, requestBucket } from '../metering/client-address.mjs'
import { ActionError, errorBody, problem, requestFault } from './errors.mjs'
import { pathParams } from './registry.mjs'
import { refusalForHook } from './older-hook.mjs'
import { buildOpenApi } from './openapi.mjs'
import { buildServedClient } from './client-render.mjs'
import { inClient, inReference } from './studio-gate.mjs'
import { declaredProperty, resolveRef } from './schema.mjs'
import { principalFromVisitor } from './principal.mjs'
import { withAuditContext } from '../audit/recorder.mjs'

export const API_BASE = '/api/v1'
const expressPath = (path) => path.replace(/\{([A-Za-z0-9]+)\}/g, ':$1')
const hasBody = (req) =>
  Number(req.get('content-length')) > 0 || Boolean(req.get('transfer-encoding'))

function coerceQuery(schema, value, components) {
  const s = resolveRef(schema, components) || {}
  if (typeof value !== 'string') return value
  if (s.type === 'integer' && /^-?\d+$/.test(value)) return Number(value)
  if (s.type === 'number' && /^-?\d{1,12}(\.\d{1,12})?(e-?\d{1,2})?$/i.test(value)) return Number(value)
  if (s.type === 'boolean' && (value === 'true' || value === 'false')) return value === 'true'
  return value
}

// Express routes ignore case, so the JSON body parser must skip /API/V1 as well as /api/v1.
export const isApiPath = (path) => /^\/api\/v1(\/|$)/i.test(path)

// An own data property whatever the name: `input.__proto__ = value` would set the prototype
// instead, hiding the field from validation while every read of input could still find it.
const put = (input, name, value) =>
  Object.defineProperty(input, name, { value, enumerable: true, writable: true, configurable: true })

export function readHttpInput(action, req, components) {
  const { method, path } = action.mounts.http
  const params = pathParams(path)
  const input = {}
  for (const name of params) put(input, name, req.params[name])
  const query = req.query || {}
  const takesBody = !['GET', 'DELETE'].includes(method)
  // ignoreUnknownQuery (a GET that outside readers call, such as oEmbed): a parameter it does not
  // declare is left out, and so is a whole-number parameter whose value is not one.
  const lenient = !takesBody && action.mounts.http.ignoreUnknownQuery === true
  for (const [name, value] of Object.entries(query)) {
    const declared = declaredProperty(action.input, name)
    if (lenient && !params.includes(name)) {
      if (!declared) continue
      if (resolveRef(declared, components)?.type === 'integer' && !(typeof value === 'string' && /^-?\d{1,9}$/.test(value))) continue
    }
    if (takesBody || !declared || params.includes(name))
      throw problem(400, 'invalid_request', `The query parameter ${name} is not accepted here.`)
    put(input, name, coerceQuery(declared, value, components))
  }
  if (!takesBody) {
    if (hasBody(req)) throw problem(400, 'invalid_request', 'This request takes no body.')
    return input
  }
  const body = req.body === undefined ? {} : req.body
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw problem(400, 'invalid_request', 'Send the request fields as one JSON object.')
  for (const [name, value] of Object.entries(body)) {
    if (params.includes(name))
      throw problem(400, 'invalid_request', `${name} belongs in the address, not the body.`)
    put(input, name, value)
  }
  return input
}

function sendError(res, error) {
  const failure = error instanceof ActionError ? error : problem(500, 'internal_error', 'The request could not be completed.')
  if (failure.retryAfter !== undefined) res.setHeader('Retry-After', String(failure.retryAfter))
  if (res.req && !res.req.complete && hasBody(res.req)) return answerUnread(res.req, res, failure.status, errorBody(failure))
  return res.status(failure.status).json(errorBody(failure))
}

function setRateHeaders(res, rateLimit) {
  if (!rateLimit) return
  res.setHeader('RateLimit-Limit', String(rateLimit.limit))
  res.setHeader('RateLimit-Remaining', String(rateLimit.remaining))
  res.setHeader('RateLimit-Reset', String(rateLimit.resetSeconds))
}

/** The OpenAPI document as served at `origin`: servers names the absolute API base when the origin is known. */
export function servedOpenApi(doc, origin) {
  const base = typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : ''
  if (!/^https?:\/\/[^\s/]+$/.test(base)) return doc
  return { ...doc, servers: [{ url: base + '/api/v1' }] }
}

/** The document without the routes of a part that is off on this server (studio-gate.mjs): a visitor reads of nothing that is not here. */
export function openApiHere(doc, registry) {
  const off = registry.list().filter((action) => action.mounts.http && !inReference(action.id, registry.turnedOn))
  if (!off.length) return doc
  const paths = { ...doc.paths }
  for (const { mounts: { http } } of off) {
    const { [http.method.toLowerCase()]: _off, ...rest } = paths[http.path]
    if (Object.keys(rest).length) paths[http.path] = rest
    else delete paths[http.path]
  }
  return { ...doc, paths }
}
/** The served client in the same way: its methods, and their typed tools. */
export const clientHere = (client, registry) => {
  const ids = new Map(client.methods.map(({ name, id }) => [name, id])), here = (name) => inClient(ids.get(name) ?? name, registry.turnedOn)
  // (the words a method is asked for in are for the studio's search of describe: client-render.mjs)
  const shown = registry.turnedOn('designs.starters') ? (method) => method : ({ words: _words, ...method }) => method
  return { ...client, methods: client.methods.filter(({ name }) => here(name)).map(shown), typed: client.typed.filter(({ method }) => here(method)) }
}

// authenticate(req) -> principal or null. express is passed in so this module loads without it.
// forwardedCount: the number of proxies in front of the app (default HTTP_FORWARDED_COUNT).
// A public read (publicCache) answered to a visitor: cacheable, and readable from any origin
// (no credentials). Vary on Authorization so a cache never hands a visitor's copy to a token holder
// or the other way round. Anything else stays no-store.
export function publicHeaders(res, action) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Vary', 'Authorization')
  res.setHeader('Cache-Control', `public, max-age=${action.publicCache.browserMaxAge ?? 60}, s-maxage=${action.publicCache.maxAge}`)
}

// withPlace: gives a large body its place before it is read (body-places.mjs).
// onAgentCall(principal, action, req): told of every call a token makes (agent-reach counts it by
// action and User-Agent); never fails the request.
// origin(): this server's address. The served OpenAPI document names it in servers, so a client that
// reads the document on its own (a code generator, an agent) gets an absolute base URL; the generated
// copy in the repository keeps the relative /api/v1.
/** What GET /api/v1 answers: where the API's description, the MCP server and the docs are. */
export const API_INDEX = Object.freeze({ openapi: '/api/v1/openapi.json', mcp: '/mcp', docs: 'https://docs.slatebox.com' })

export function mountHttp(app, registry, { express, authenticate, forwardedCount, onAgentCall = null, origin = null, withPlace = bodyPlace, trash = null }) {
  const router = express.Router()
  const openApi = buildOpenApi(registry) // a bad schema stops the server at start
  // The base URL answers what is here (claims P2-8, 2026-12-13): agents probe /api/v1 first, and it was a 404.
  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json(API_INDEX)
  })
  router.get('/openapi.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json(servedOpenApi(openApiHere(openApi, registry), origin?.()))
  })
  // This server's own exec client: the methods a token may call here (enterprise actions included where they run)
  // and their typed MCP tools, as data. The published slatebox-mcp package and the slatebox CLI read it at start, so
  // they reach everything this server serves (recipes, integrations, Live), not only what their own release carried.
  // Public, like openapi.json: it says what the API is, never anything of anyone's.
  // (Built at the first request: exec's own start checks the same binding, scripts/exec-binding.mjs checkBinding.)
  let servedClient = null
  router.get('/client.json', (_req, res) => {
    servedClient ??= buildServedClient(registry)
    res.setHeader('Cache-Control', 'no-store')
    res.json(clientHere(servedClient, registry))
  })
  // The actions' own routes sit in a router of their own, ahead of the 404 below.
  const actionRoutes = express.Router()
  router.use(actionRoutes)
  const mountAction = (action) => {
    const http = action.mounts.http
    if (!http) return
    const router = actionRoutes // eslint-disable-line no-shadow
    const parser = express.json({ limit: action.bodyLimit })
    const limit = limitBytes(action.bodyLimit)
    const read = (req, res) => new Promise((resolve, reject) => {
      parser(req, res, (error) => (error ? reject(Object.assign(error, { unread: true })) : resolve()))
    })
    // A browser on another origin asks first: GET only, no credentials.
    if (action.publicCache)
      router.options(expressPath(http.path), (_req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET')
        res.setHeader('Access-Control-Max-Age', '600')
        res.setHeader('Cache-Control', 'no-store')
        res.status(204).end()
      })
    router[http.method.toLowerCase()](expressPath(http.path), async (req, res, next) => {
      res.setHeader('Cache-Control', 'no-store')
      // A public read's refusal is readable from another origin too (it is never cached).
      if (action.publicCache && !req.get('authorization')) res.setHeader('Access-Control-Allow-Origin', '*')
      let principal = null
      const began = performance.now()
      try {
        principal = await authenticate(req)
        // A request that sends no credentials at all may read what a visitor may (a public
        // slate). One that sends a token that does not authenticate is refused, never demoted.
        if (!principal && !req.get('authorization') && action.principals.includes('visitor'))
          principal = principalFromVisitor(requestBucket(req, { forwardedCount }))
        // Authentication answers first, so a stranger learns nothing about the request shape.
        if (!principal) throw problem(401, 'unauthorized', 'A valid Slatebox API token is required.')
        // Who calls and what they may do come first; then, for a large body, a place; only then is it read.
        const size = announced(req, limit)
        if (size) {
          await registry.mayStart?.(principal, action.id, req.params)
          return await withPlace(req, { who: principal.userId || principal.address || '', size }, () => read(req, res), () => answer(principal, req, res))
        }
        await read(req, res)
        return await answer(principal, req, res)
      } catch (error) {
        // (a body that cannot be read is answered below, with an address that cannot be)
        if (error.unread) return next(error)
        setRateHeaders(res, error.meta?.rateLimit)
        if (error.meta?.execHeld) res.setHeader('Slatebox-Exec-Held', error.meta.execHeld)
        return sendError(res, await refusalForHook(error, { req, principal, began, trash }))
      }
    })
    async function answer(principal, req, res) {
      if (onAgentCall && principal.kind === 'agent') await Promise.resolve(onAgentCall(principal, action, req)).catch(() => {})
      const input = readHttpInput(action, req, registry.components)
      const key = req.get('idempotency-key')
      // A call from a local exec script carries Slatebox-Exec-* headers; the gated registry
      // (mount.js) sends it through the exec gate. Without them an agent's save still meets the
      // gate's holds (gate.directCall), and a person's call is an ordinary call.
      const x = (name) => req.get('slatebox-exec-' + name)
      const exec = x('id') === undefined ? undefined
        : { id: x('id'), key: x('key'), call: x('call'), codeSha256: x('code-sha256'), mode: x('mode'), intent: x('intent'), confirm: x('confirm') }
      // An agent's save the gate held is sent again, once the person agreed, with the
      // confirmation id it answered with.
      const confirm = req.get('slatebox-confirm')
      // The activity log's door and address for what this call records (server/audit/recorder.mjs).
      const result = await withAuditContext({ via: exec ? 'exec' : 'api', address: requestAddress(req, { forwardedCount }) }, () =>
        registry.run(principal, action.id, input, {
          idempotencyKey: key === undefined ? undefined : key.trim(),
          ...(exec && { exec }),
          ...(confirm !== undefined && { confirm: confirm.trim() }),
        }))
      setRateHeaders(res, result.meta?.rateLimit)
      if (result.meta?.replayed) res.setHeader('Idempotent-Replayed', 'true')
      if (action.publicCache && principal.kind === 'visitor') publicHeaders(res, action)
      return res.status(result.status).json(result.body)
    }
  }
  for (const action of registry.list()) mountAction(action)
  router.use((_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    sendError(res, problem(404, 'unknown_route', 'There is no such API route. See /api/v1/openapi.json.'))
  })
  // An address or a body that cannot be read arrives here, answered in the same error shape as everything else.
  router.use((error, _req, res, _next) => {
    res.setHeader('Cache-Control', 'no-store')
    const fault = requestFault(error)
    return sendError(res, fault ? problem(fault.status, fault.code, fault.message) : error)
  })
  app.use(API_BASE, router)
  return router
}
