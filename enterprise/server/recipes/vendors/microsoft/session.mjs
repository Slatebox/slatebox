// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// ctx.vendor.microsoft for one recipe run: the owner's own Microsoft Graph token (the sign-in
// SharePoint and OneDrive import made, microsoft/graph.mjs: read only), reading only the files the
// recipe was set up with. Every call counts against the run's vendor budget. A refused token is
// renewed once (the vault's lease), then the recipe waits for "connect again".
//   item      GET /drives/{d}/items/{i}           a file's name, link and content tag (cTag: changes with its content)
//   content   GET /drives/{d}/items/{i}/content   its bytes, at most 5 MB
//   diagram   item + content, read by the app's own import (server/diagram-import) into its model
import { spendVendorCall } from '../spend.mjs'
import { IMPORT_FORMATS } from '/server/diagram-import/index.mjs'
import { ReadingError } from '/server/apart/readings.mjs'
import { takeApart as takeApartHere } from '/server/diagram-import/take-apart.mjs'

export const GRAPH_BASE = 'https://graph.microsoft.com'
export const MICROSOFT_RECIPE_LIMITS = Object.freeze({ bytes: 5 * 1024 * 1024, json: 1024 * 1024 })
// A file a recipe reads: "<driveId>:<itemId>" (neither has a colon).
export const ITEM_REF = /^([A-Za-z0-9!_\-]{3,200}):([A-Za-z0-9!_\-]{3,200})$/
const SELECT = 'id,name,size,file,folder,webUrl,eTag,cTag,parentReference'

export const refOf = (driveId, itemId) => `${driveId}:${itemId}`
export function parseRef(ref) {
  const m = ITEM_REF.exec(String(ref || ''))
  return m ? { driveId: m[1], itemId: m[2] } : null
}

export class MicrosoftRecipeError extends Error {
  constructor(code, status) {
    super(`Microsoft answered ${code}`)
    this.name = 'MicrosoftRecipeError'
    this.code = code
    this.status = status
  }
}
export class MicrosoftSignInNeeded extends Error {
  constructor() {
    super('Connect Microsoft again (Import a diagram › SharePoint or OneDrive).')
    this.name = 'SignInNeeded'
    this.code = 'needs_sign_in'
  }
}

const https = (value) => (typeof value === 'string' && /^https:\/\//.test(value) && value.length <= 2000 ? value : null)

/**
 * One Graph call as a person: (what, method, path, { body, raw }) → JSON or bytes. Shared by the run's
 * session (counted against its budget) and the watch (outside a run: its cadence bounds it).
 * deps: { userId, tokenFor(userId, { force }), fetch, base, budget?, signal?, calls? }
 */
export function graphCaller({ userId, tokenFor, fetch, base = GRAPH_BASE, budget = null, signal = null, calls = null }) {
  return async function api(what, method, path, { body = null, raw = false } = {}, retried = false) {
    if (signal?.aborted) throw Object.assign(new Error('timeout'), { name: 'AbortError', code: 'timeout' })
    if (!retried) spendVendorCall(budget)
    if (calls) calls[what] = (calls[what] || 0) + (retried ? 0 : 1)
    let token
    try {
      token = await tokenFor(userId, { force: retried })
    } catch {
      throw new MicrosoftSignInNeeded()
    }
    if (!token) throw new MicrosoftSignInNeeded()
    let response
    try {
      response = await fetch(`${base}/v1.0${path}`, { method, headers: { authorization: `Bearer ${token}`, accept: raw ? '*/*' : 'application/json', ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }), ...(signal && { signal }) })
    } catch (error) {
      if (signal?.aborted) throw Object.assign(new Error('timeout'), { name: 'AbortError', code: 'timeout' })
      if (error?.code === 'too_large') throw new MicrosoftRecipeError('too_large', 413)
      throw new MicrosoftRecipeError('unreachable', 502)
    }
    if (response.status === 401 && !retried) return api(what, method, path, { body, raw }, true)
    if (response.status === 401) throw new MicrosoftSignInNeeded()
    if (response.status === 403) throw new MicrosoftRecipeError('forbidden', 403)
    if (response.status === 404) throw new MicrosoftRecipeError('not_found', 404)
    if (response.status === 429) throw new MicrosoftRecipeError('rate_limited', 429)
    if (!response.ok) throw new MicrosoftRecipeError('failed', response.status >= 500 ? response.status : 502)
    if (response.status === 204) return raw ? Buffer.alloc(0) : {}
    let buffer
    try {
      buffer = Buffer.from(await response.arrayBuffer())
    } catch {
      throw new MicrosoftRecipeError('too_large', 413)
    }
    if (buffer.length > (raw ? MICROSOFT_RECIPE_LIMITS.bytes : MICROSOFT_RECIPE_LIMITS.json)) throw new MicrosoftRecipeError('too_large', 413)
    if (raw) return buffer
    try {
      return JSON.parse(buffer.toString('utf8') || '{}')
    } catch {
      throw new MicrosoftRecipeError('bad_answer', 502)
    }
  }
}

/** A file's facts from Graph's driveItem: { ref, driveId, itemId, name, webUrl, cTag, eTag, size }. */
export function itemFacts(json) {
  const driveId = json?.parentReference?.driveId
  const ref = refOf(driveId, json?.id)
  if (!ITEM_REF.test(ref)) throw new MicrosoftRecipeError('bad_answer', 502)
  return {
    ref, driveId, itemId: json.id, name: String(json.name || 'Untitled').slice(0, 200), webUrl: https(json.webUrl), folder: Boolean(json.folder || !json.file),
    cTag: typeof json.cTag === 'string' ? json.cTag.slice(0, 200) : null, eTag: typeof json.eTag === 'string' ? json.eTag.slice(0, 200) : null, size: Number(json.size) || 0,
  }
}

/** deps: { userId, tokenFor(userId, { force }), fetch (the guarded fetch), base, budget, signal, takeApart (/server/apart/meteor.js) } */
export function createMicrosoftRecipeSession({ userId, tokenFor, fetch, base = GRAPH_BASE, budget = null, signal = null, takeApart = takeApartHere }) {
  const calls = {}
  const api = graphCaller({ userId, tokenFor, fetch, base, budget, signal, calls })
  const pathOf = (ref) => {
    const parsed = parseRef(ref)
    if (!parsed) throw new MicrosoftRecipeError('bad_ref', 400)
    return `/drives/${encodeURIComponent(parsed.driveId)}/items/${encodeURIComponent(parsed.itemId)}`
  }

  const session = {
    name: 'microsoft',
    // Each Graph call is counted against the run's budget here (not per method).
    countsOwnCalls: true,
    calls,

    /** A file's name, link and content tag (changes when its content does). */
    async item(ref) {
      return itemFacts(await api('item', 'GET', `${pathOf(ref)}?$select=${SELECT}`))
    },

    /** A file's bytes (at most 5 MB). */
    async content(ref) {
      return api('content', 'GET', `${pathOf(ref)}/content`, { raw: true })
    },

    /**
     * A diagram file read by the app's own import: its facts and its model (the import's one model,
     * server/diagram-import/common.mjs), or { unsupported: true } for a file it does not read.
     */
    async diagram(ref) {
      const facts = await session.item(ref)
      if (facts.folder) return { ...facts, unsupported: true, reason: 'a folder' }
      if (facts.size > MICROSOFT_RECIPE_LIMITS.bytes) return { ...facts, unsupported: true, reason: 'larger than 5 MB' }
      const bytes = await session.content(ref)
      try {
        const { format, model } = await takeApart(bytes, { fileName: facts.name, name: facts.name }, { person: userId })
        if (!format) return { ...facts, unsupported: true, reason: 'not a diagram Slatebox reads' }
        return { ...facts, format, label: IMPORT_FORMATS[format].label, model }
      } catch (error) {
        if (error instanceof ReadingError) throw error // (no turn or no memory for it now: the file is not at fault)
        return { ...facts, unsupported: true, reason: String(error?.message || 'could not be read').slice(0, 200) }
      }
    },
  }
  return session
}
