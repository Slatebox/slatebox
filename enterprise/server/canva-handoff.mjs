// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Send to Canva (docs/infographics-contract.md §7) and Save to > Canva for any slate: the person's own
// Canva connection (Canva's Connect API, ./canva/canva.mjs) brings a file Slatebox made into their
// Canva (web/app/server/canva/send.mjs makes the file and its download address).
//   design:  the PowerPoint file (an infographic's editable PPTX, a slate's notes, or its
//            presentation's slides) sent to Canva's design import: Canva makes a design from it and
//            answers with its links.
//   graphic: the SVG uploaded to their Canva uploads: one picture.
// The file goes straight to Canva with the person's own token; nothing else from the slate is sent.
// Not set up on this server (no Canva integration), or not connected: needsConnect with the reason
// (not_configured, not_connected, needs_sign_in), and the file to download instead.
// Integrations are free everywhere: no plan check here.
import { CanvaRefused } from './canva/canva.mjs'

const SVG_MIME = 'image/svg+xml'
const CONNECT_REASONS = new Set(['not_configured', 'not_connected', 'needs_sign_in'])

/**
 * The hand-off every Canva path calls (web/app/server/canva/send.mjs setCanvaHandoff).
 * canva: () → the running Canva service (./canva/canva.mjs createCanvaService), or null while it is not.
 * refusal({ userId, where }) → why this person may not send this slate to an outside app (classroom/outside-apps.mjs), or null
 * saving(principal, { shareId, action, format }, save): runs a slate's save so that a card an agent asked for hears of it.
 * → async ({ principal, target, title, what, shareId?, file: { bytes, mimeType } }) → { url, editUrl?, name? } | { needsConnect: true, reason }
 */
export function createCanvaHandoff(canva, { audit = () => {}, refusal = async () => null, saving = (_principal, _what, save) => save() } = {}) {
  return (asked) => saving(asked.principal, { shareId: asked.shareId, action: 'slates.saveToCanva', format: asked.target }, () => handoff(asked))

  async function handoff({ principal, target, title, what, file, shareId = null }) {
    const refused = await refusal({ userId: principal?.userId, where: { shareId } })
    if (refused) throw Object.assign(new Error(refused), { status: 403, code: 'classroom_blocked' })
    const service = canva()
    if (!service || !(await service.configured())) return { needsConnect: true, reason: 'not_configured' }
    if (!file?.bytes?.length) throw Object.assign(new Error('There is no file to send to Canva.'), { status: 400, code: 'invalid_request' })
    let result
    try {
      if (target === 'graphic') {
        const asset = await service.uploadAsset(principal, { bytes: file.bytes, name: title, mimeType: file.mimeType || SVG_MIME })
        result = { url: null, editUrl: null, name: asset.name }
      } else {
        const design = await service.importFile(principal, { bytes: file.bytes, mimeType: file.mimeType, title })
        result = { url: design.url || design.editUrl || null, editUrl: design.editUrl || null, name: design.title || null }
      }
    } catch (error) {
      if (error instanceof CanvaRefused && CONNECT_REASONS.has(error.code)) return { needsConnect: true, reason: error.code }
      audit({ kind: 'canva_send', userId: principal?.userId ?? null, target, ...(what && { what }), ok: false, code: error?.code || 'failed' })
      throw error
    }
    audit({ kind: 'canva_send', userId: principal?.userId ?? null, target, ...(what && { what }), ok: true })
    return result
  }
}
