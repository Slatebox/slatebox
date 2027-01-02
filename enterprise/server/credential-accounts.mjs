// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Which record says a person connected a sign-in on purpose. The hourly connector sweep
// (service.sweep) revokes only true orphans: a sign-in begun and never finished (signed in to an
// agent server but never connected it as an integration) or tokens left with no account record.
// A connection the person made stays until they disconnect, its grant fails (each service's own
// renewal marks it needs_sign_in), or a documented retention rule ends it (Miro's 14 days unused,
// miro.mjs MIRO_RETENTION, run by the Miro sweep).
//
// Every sign-in the vault holds is one of these kinds (by its address):
//   mcp        https://…        an agent server (GitHub, HubSpot, Asana, Box, Dropbox, Zoom, Notion,
//                               Microsoft, Salesforce, pasted keys, Cloud Connect): its integration row
//   google     google://drive   its integration row (google.mjs makes it with the sign-in)
//   classroom  google://classroom  its classroomLinks row (the app's server/classroom)
//   slack      slack://workspace its integration row (slack.mjs keep makes it with the sign-in)
//   googlecloud google://cloud  its cloudAccounts row, `${userId}:gcp` (infra/cloud-connect.mjs; no integration row)
//   azure      infra:azure      its cloudAccounts row, `${userId}:azure`
//   linear     linear://workspace  its linearAccounts row (no integration row)
//   miro       miro://account   its miroAccounts row (no integration row)
//   canva      canva://account  its canvaAccounts row (no integration row)
//   microsoft  microsoft://graph  its microsoftAccounts row (no integration row; SharePoint and OneDrive)
//   vanta      vanta://documents   its vantaAccounts row (no integration row)
//   evidence   evidence://<id>  its evidenceAccounts row, `${userId}:${id}` (a compliance tool)
//   infra      infra:<cloud>, and Hetzner Cloud's API address
//                               a cloud's read-only key or role the person pasted for Living architecture:
//                               infrastructure (common/recipes/infra-providers.mjs INFRA_KEY_ADDRESSES); the
//                               sealed key is the record: kept until they forget it in the recipe's settings
// A kind not listed here is kept (never revoke on doubt) and named in the sweep's log line, so a new
// native connector shows up there before anyone loses a connection to it.
import { NATIVE_ADDRESSES } from '../common/gallery.mjs'
import { INFRA_KEY_ADDRESSES } from '../common/recipes/infra-providers.mjs'

export const LINEAR_ACCOUNT_ADDRESS = 'linear://workspace'
export const MIRO_ACCOUNT_ADDRESS = 'miro://account'
export const CANVA_ACCOUNT_ADDRESS = 'canva://account'
export const MICROSOFT_ACCOUNT_ADDRESS = 'microsoft://graph'
export const VANTA_ACCOUNT_ADDRESS = 'vanta://documents'
export const EVIDENCE_PREFIX = 'evidence://'
export const CLASSROOM_ACCOUNT_ADDRESS = 'google://classroom'
export const GOOGLE_CLOUD_ADDRESS = 'google://cloud'
export const AZURE_ACCOUNT_ADDRESS = 'infra:azure'

/** The kind of sign-in an address is (see above): 'mcp', 'google', …, or 'unknown'. */
export function credentialKind(address) {
  const value = typeof address === 'string' ? address : ''
  if (INFRA_KEY_ADDRESSES.includes(value)) return 'infra'
  if (/^https?:\/\//i.test(value)) return 'mcp'
  if (value === NATIVE_ADDRESSES.googledrive) return 'google'
  if (value === NATIVE_ADDRESSES.slack) return 'slack'
  if (value === CLASSROOM_ACCOUNT_ADDRESS) return 'classroom'
  if (value === GOOGLE_CLOUD_ADDRESS) return 'googlecloud'
  if (value === AZURE_ACCOUNT_ADDRESS) return 'azure'
  if (value === LINEAR_ACCOUNT_ADDRESS) return 'linear'
  if (value === MIRO_ACCOUNT_ADDRESS) return 'miro'
  if (value === CANVA_ACCOUNT_ADDRESS) return 'canva'
  if (value === MICROSOFT_ACCOUNT_ADDRESS) return 'microsoft'
  if (value === VANTA_ACCOUNT_ADDRESS) return 'vanta'
  if (value.startsWith(EVIDENCE_PREFIX) && /^[a-z][a-z0-9-]{1,30}$/.test(value.slice(EVIDENCE_PREFIX.length))) return 'evidence'
  return 'unknown'
}

// Kinds whose only record is their integration row (the sweep checks that first).
const INTEGRATION_ONLY = new Set(['mcp', 'google', 'slack'])

/**
 * accounts: { linear: { get(userId) }, miro: { get(userId) }, vanta: { get(userId) }, classroom?: { get(userId) },
 *             clouds?: { get(`${userId}:gcp` | `${userId}:azure`) }, evidence: { get(userId, destination) } } (the account stores meteor.js keeps)
 * → hasAccount(row: { ownerId, address }) → Promise<true | false | null>
 *   true   the person's account record for this sign-in exists: keep it
 *   false  no record beyond an integration row: an orphan unless something else uses it
 *   null   a kind this file does not know: keep it (never revoke on doubt)
 * A failing lookup throws; the sweep keeps the sign-in then.
 */
export function createAccountRecords(accounts) {
  return async function hasAccount(row) {
    const kind = credentialKind(row?.address)
    if (INTEGRATION_ONLY.has(kind)) return false
    if (!row?.ownerId) return false
    if (kind === 'linear') return Boolean(await accounts.linear.get(row.ownerId))
    if (kind === 'miro') return Boolean(await accounts.miro.get(row.ownerId))
    if (kind === 'canva') return accounts.canva ? Boolean(await accounts.canva.get(row.ownerId)) : null
    if (kind === 'microsoft') return accounts.microsoft ? Boolean(await accounts.microsoft.get(row.ownerId)) : null
    if (kind === 'classroom') return accounts.classroom ? Boolean(await accounts.classroom.get(row.ownerId)) : null
    if (kind === 'vanta') return Boolean(await accounts.vanta.get(row.ownerId))
    if (kind === 'infra') return true
    if (kind === 'googlecloud' || kind === 'azure') return accounts.clouds ? Boolean(await accounts.clouds.get(`${row.ownerId}:${kind === 'azure' ? 'azure' : 'gcp'}`)) : null
    if (kind === 'evidence') return Boolean(await accounts.evidence.get(row.ownerId, row.address.slice(EVIDENCE_PREFIX.length)))
    return null
  }
}
