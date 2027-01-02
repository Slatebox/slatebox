// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Microsoft (SharePoint and OneDrive) as a recipe vendor: a run's session as the owner (Graph, read
// only: the sign-in Import from SharePoint or OneDrive made), Graph's change notifications and the
// poll that backs them up (watch.mjs), and the files a new recipe reads resolved from the links its
// owner pasted. A Microsoft recipe changes nothing in Microsoft 365: it offers no writes.
import { createGraphWatch } from './watch.mjs'
import { createMicrosoftRecipeSession, graphCaller, GRAPH_BASE, itemFacts, MicrosoftSignInNeeded, parseRef, refOf } from './session.mjs'

export const MICROSOFT_RECIPE_FILES = 20

/** A SharePoint or OneDrive link as Graph's share id (u!<base64url>), or null. */
export function shareIdOfLink(link) {
  let url
  try {
    url = new URL(String(link || '').trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !/(^|\.)sharepoint\.(com|us)$/i.test(url.hostname) || url.href.length > 2000) return null
  return 'u!' + Buffer.from(url.href, 'utf8').toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')
}

const refused = (message, code = 'microsoft_file') => Object.assign(new Error(message), { status: 422, code })

/**
 * deps:
 *   accountOf(userId) → the owner's Microsoft account row ({ tenantId, status })
 *   tokenFor(userId, { force }) → the owner's Graph token (vault.tokenFor(userId, MICROSOFT_ADDRESS, { force }))
 *   fetch     the guarded fetch (Microsoft's hosts)
 *   base      Graph's address (a development fake on a development server)
 *   watch     { store, instances, secret(), origin() } for Graph's change notifications
 *   trigger(instanceId, trigger), log, now
 *   takeApart reads a file's diagram (session.mjs)
 */
export function createVendor({ accountOf, tokenFor, fetch, base = GRAPH_BASE, watch, trigger = async () => {}, log = () => {}, now = Date.now, takeApart }) {
  async function signedIn(userId) {
    const row = await accountOf(userId)
    if (!row || row.status !== 'active') throw new MicrosoftSignInNeeded()
    return row
  }
  // The owner's calls outside a run (the watch, the poll, setup): not budgeted; their cadence bounds them.
  const ownerApi = (userId, method, path, body) => graphCaller({ userId, tokenFor, fetch, base })('owner', method, path, body ? { body } : {})
  const graph = createGraphWatch({ store: watch.store, api: ownerApi, instances: watch.instances, accountOf, trigger, secret: watch.secret, origin: watch.origin, log, now })

  return {
    name: 'microsoft',

    async session(instance, { signal = null, budget = null } = {}) {
      await signedIn(instance.ownerId)
      return createMicrosoftRecipeSession({ userId: instance.ownerId, tokenFor, fetch, base, budget, signal, takeApart })
    },

    routes: () => graph.routes(),

    /** Lifecycle: an instance turned on is watched; paused or deleted, its drives' subscriptions go when nobody needs them. */
    activated: (instance) => graph.watch(instance),
    deactivated: (instanceId) => graph.unwatch(instanceId),

    matchInstances(event) {
      return { state: 'active', 'match.microsoft.items': { $in: event.items || [] } }
    },

    /**
     * The files a new recipe reads, from what its owner gave (links copied in SharePoint or OneDrive,
     * or driveId:itemId), each read once as the owner: it must be a file they can open. The owner's
     * organization is kept with them, so the watch reaches only their own tenant.
     */
    async resolveMatch(match, ownerId) {
      const given = match?.microsoft?.files
      if (!Array.isArray(given)) return match
      const account = await signedIn(ownerId).catch(() => {
        throw Object.assign(new Error('Connect Microsoft first (Import a diagram › SharePoint or OneDrive).'), { status: 409, code: 'microsoft_not_connected' })
      })
      const items = []
      for (const entry of given.slice(0, MICROSOFT_RECIPE_FILES)) {
        const ref = parseRef(entry)
        const share = ref ? null : shareIdOfLink(entry)
        if (!ref && !share) throw refused('Paste links to files in SharePoint or OneDrive: they start with https:// and have sharepoint.com in them.')
        let json
        try {
          json = ref
            ? await ownerApi(ownerId, 'GET', `/drives/${encodeURIComponent(ref.driveId)}/items/${encodeURIComponent(ref.itemId)}?$select=id,name,file,folder,parentReference`)
            : await ownerApi(ownerId, 'GET', `/shares/${encodeURIComponent(share)}/driveItem?$select=id,name,file,folder,parentReference`)
        } catch (error) {
          if (error?.code === 'needs_sign_in') throw Object.assign(new Error('Connect Microsoft again (Import a diagram › SharePoint or OneDrive).'), { status: 409, code: 'microsoft_not_connected' })
          throw refused(error?.code === 'not_found' || error?.code === 'forbidden' ? 'One of the links is to a file your Microsoft account can\'t open. Check the link, or ask its owner to share it with you.' : 'Microsoft didn\'t answer. Try again in a minute.')
        }
        const facts = itemFacts(json)
        if (facts.folder) throw refused(`${facts.name} is a folder. Paste a link to a file.`)
        items.push(refOf(facts.driveId, facts.itemId))
      }
      const unique = [...new Set(items)]
      return { ...match, microsoft: { tenantId: account.tenantId, items: unique, drives: [...new Set(unique.map((r) => parseRef(r).driveId))] } }
    },

    writesOffered: () => false,
    checkHardLimits: () => 'refused',
    async perform() {
      throw Object.assign(new Error('Microsoft recipes change nothing in Microsoft 365'), { code: 'refused' })
    },

    forget: (instanceId) => graph.forget(instanceId),

    _graph: graph,
  }
}
