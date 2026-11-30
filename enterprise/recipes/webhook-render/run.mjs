// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One run of render from a webhook: the posted payload (the trigger's input) as the slate for its
// key. Keys are the poster's, so posting the same graph twice changes nothing, and removing one node
// and adding another is one delete (or "removed" on a note a person touched) and one add, with no
// moves. Prose costs one model call (≤ 8k in, 1.5k out), and only when the owner turned it on.
// A run with nothing posted (Run now without data) redraws nothing.
import { renderPayload, TEXT_SCHEMA } from '../_shared/render.mjs'
import { count, https, plain } from '../_shared/text.mjs'
import { checkRenderInput, RenderInputError } from './input.mjs'

export { TEXT_SCHEMA }

export default async function run(ctx) {
  const config = ctx.instance.config || {}
  const input = ctx.run.trigger?.input
  if (input === undefined || input === null) return { desired: { slates: [] }, summary: 'Nothing was posted, so nothing changed.', stats: { posted: false } }
  const { format, key, title, data } = checkRenderInput(input, config)
  const slate = { role: 'render', key, name: plain(title || `Rendered — ${key}`, 120), notes: [{ key: 'legend', anchor: 'legend', text: `Kept up to date by posts to this recipe's webhook (key ${key}).` }] }
  if (config.targetShareId) slate.target = { shareId: config.targetShareId }
  if (config.merge === 'append') slate.incremental = true
  const { size, modelCalls } = await renderPayload(ctx, { format, data, title }, slate, {
    mermaidError: (error) => new RenderInputError(error.status === 422 ? 422 : 400, error.code || 'bad_payload', error.details?.line ? `/mermaid (line ${error.details.line})` : '/mermaid', error.message),
  })

  ctx.emit('webhook.rendered', { key, format, size, ...(data.callbackUrl && { callbackUrl: https(data.callbackUrl) }) })
  return { desired: { slates: [slate] }, summary: `${format === 'board' ? count(size, 'card', 'cards') : count(size, 'note', 'notes')} for ${key}`, stats: { modelCalls, posted: true } }
}
