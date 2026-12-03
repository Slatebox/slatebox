// Save to Canva: a file Slatebox made, handed to the person's own Canva through their Canva connection
// (the gallery's canva card, Canva's hosted MCP server). Shared by every Canva path: an infographic's
// Send to Canva (server/infographics/export.mjs) and Save to > Canva for any slate
// (server/actions/slate-canva.mjs).
//   design:  the PowerPoint file under a 15-minute download address (export-files.mjs), imported by
//            Canva as a design the person can edit (import-design-from-url).
//   graphic: an SVG under the same kind of address, uploaded to their Canva uploads (upload-asset-from-url).
// The Canva call itself is enterprise code (enterprise/server/canva-handoff.mjs), set here by
// setCanvaHandoff when the connectors run. Without it, or without a Canva connection, the answer is
// needsConnect with the file to download instead. Only the file's address is sent; Canva fetches it.
import { CANVA_TARGETS, CANVA_TOOLS } from '../../imports/api/common/infographics/contract.mjs'

let canvaHandoff = null
/** Enterprise code (canva-handoff.mjs) sets the Canva call: ({ principal, target, tool, url, title, what }) → { url, editUrl?, name? } | { needsConnect: true, reason? }. */
export function setCanvaHandoff(fn) {
  canvaHandoff = typeof fn === 'function' ? fn : null
}
export const canvaHandoffSet = () => Boolean(canvaHandoff)

/**
 * Keep a made file under a download address and hand it to the person's Canva.
 * made: { bytes, mimeType, fileName }. what: what the file is, in a word ('infographic', 'slate',
 * 'presentation'), for the plain sentence Canva's import asks for. deps: { exportFiles, appOrigin, handoff? }.
 * → { target, download: { url, fileName, expiresAt }, returnUrl?, url?, editUrl?, name?, needsConnect?, reason? }
 */
export async function sendFileToCanva({ principal, slate, made, target = 'design', title = '', what = 'slate', deps = {} }) {
  if (!CANVA_TARGETS.includes(target)) throw Object.assign(new Error('target is design or graphic.'), { status: 400, code: 'invalid_request' })
  if (!deps.exportFiles || typeof deps.appOrigin !== 'function') throw Object.assign(new Error('This server cannot hand out export files.'), { status: 503, code: 'unavailable' })
  const { ticket, expiresAt } = await deps.exportFiles.put({ userId: principal?.userId ?? null, tokenId: principal?.tokenId ?? null, shareId: slate.shareId, fileName: made.fileName, mimeType: made.mimeType, bytes: made.bytes })
  const fileUrl = new URL(`/exports/${ticket}/${encodeURIComponent(made.fileName)}`, deps.appOrigin()).href
  const download = { url: fileUrl, fileName: made.fileName, expiresAt }
  // The way back: the slate this came from (Canva keeps the design; the slate stays the source).
  const returnUrl = slate.shareId ? new URL(`/canvas/${encodeURIComponent(slate.shareId)}`, deps.appOrigin()).href : null
  const base = { target, download, ...(returnUrl && { returnUrl }) }
  const handoff = deps.handoff ?? canvaHandoff
  if (!handoff) return { ...base, needsConnect: true }
  const sent = await handoff({ principal, target, tool: CANVA_TOOLS[target], url: fileUrl, title, what })
  if (!sent || sent.needsConnect) return { ...base, needsConnect: true, ...(sent?.reason && { reason: sent.reason }) }
  return { ...base, ...(sent.url && { url: sent.url }), ...(sent.editUrl && { editUrl: sent.editUrl }), ...(sent.name && { name: sent.name }) }
}
