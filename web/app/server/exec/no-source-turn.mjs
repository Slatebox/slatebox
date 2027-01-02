// What a person answers once an infographic is drawn with numbers that have no source (infographics/no-source.mjs): use them as they
// are, take them out, go on, or where they come from (infographics/given-source.mjs). The server does it from the page it made, by its own code: no model is asked, no program is written and
// nothing is charged. Only an infographic that was never drawn is made now, from the words that asked for it, as any other is.
// No Meteor here: the conversation's preview, the kept plans and the board are given.
import { recordOf } from '../actions/infographics/shared.mjs'
import { sourceName, sourceSaid, withSource } from '../infographics/given-source.mjs'
import { answerToNoSource, infographicBefore, noSourceSaid, sourceGivenSaid, toldOfNoSource, unsourcedIds, unsourcedShown, withoutUnsourced } from '../infographics/no-source.mjs'

// The page a preview would put on the slate: what it was made with, its record and its plan.
function pageOf(preview) {
  const made = (preview?.writes ?? []).filter(({ method }) => String(method).startsWith('infographics.'))
  const write = made.length === 1 && made[0].method === 'infographics.create' ? made[0] : null
  const record = (write?.drawn?.operations ?? write?.body?.operations ?? []).find((op) => op?.kind === 'update_slate' && op.changes?.infographic)?.changes.infographic
  const content = record?.provenance?.content
  return content ? { content, look: record.provenance.look ?? {}, planIds: preview.planIds ?? [], planId: preview.planIds?.at(-1) ?? null, variant: preview.answer?.picker?.picked ?? preview.picker?.picked ?? write.input?.variant } : null
}

/**
 * previewCall({ principal, shareId, board, id, method, input, tell, planIds }): one call of an action, previewed (exec/conversation.mjs).
 * plans: infographics/meteor.js plans (get, putLike).
 */
export function createNoSourceTurn({ previewCall, plans }) {
  const reply = (content, message, kind = 'drawn') => ({ reply: noSourceSaid(kind, { said: message, page: content.lang }, unsourcedShown(content)) })

  /**
   * A page that waits for Keep, answered about (answer: 'use' | 'out' | 'go'), or given the source of its numbers (given: { ids, source }).
   * → a preview that takes its place, { reply }, or null
   */
  async function ofPreview({ answer = null, given = null, preview, message, ...at }) {
    const page = pageOf(preview), ids = unsourcedIds(page?.content)
    if (!given && (!ids.length || !unsourcedShown(page.content))) return null
    const { content, look, planIds, planId } = page
    if (answer === 'go') return reply(content, message)
    const userId = at.principal.userId, kept = planId ? await plans().get(userId, planId) : null
    const out = answer === 'out' ? withoutUnsourced(content) : null
    if (out?.empty) return reply(content, message, 'little')
    // (after half an hour the plan is gone; the page it made is still here, and so is all it was made from)
    const looks = (kept?.variants ?? []).length ? kept.variants : [{ variantId: page.variant ?? 'v1', styleId: look.styleId, layout: look.layout, fixes: [] }]
    const next = given ? withSource(content, given.ids, given.source) : out?.content ?? content
    const plan = { ...kept, content: next, variants: out ? looks.map((variant) => ({ ...variant, fixes: [] })) : looks, prompts: kept?.prompts ?? [], frame: look.frame ?? kept?.frame }
    const made = await plans().putLike(userId, plan, kept ? planId : null), still = []
    for (const one of planIds) if (await plans().get(userId, one)) still.push(one)
    return previewCall({ ...at, method: 'infographics.create', planIds: [...still, made],
      input: { shareId: at.shareId, planId: made, ...(page.variant && { variant: page.variant }), ...(look.styleId && { styleId: look.styleId }), ...(look.layout && { layout: look.layout }), ...(look.frame && { frame: look.frame }), ...(!out && !given && { approve: ids }) },
      tell: given ? sourceGivenSaid(sourceName(given.source), unsourcedShown(next), { said: message, page: content.lang }) : noSourceSaid(out ? 'out' : 'used', { said: message, page: content.lang }, out?.left ?? 0) })
  }

  /** The infographic on the slate, answered about. → a preview of it laid out again, { reply }, or null */
  async function ofSlate({ answer = null, given = null, message, ...at }) {
    const content = recordOf(at.board)?.content, ids = unsourcedIds(content)
    if (given) {
      const { source } = given
      return previewCall({ ...at, method: 'infographics.update', input: { shareId: at.shareId, sources: [{ numbers: given.ids, ...(source.title && { name: source.title }), ...(source.kind === 'url' && { url: source.ref }) }] },
        tell: sourceGivenSaid(sourceName(source), unsourcedShown(withSource(content, given.ids, source)), { said: message, page: content.lang }) })
    }
    if (!ids.length || !unsourcedShown(content)) return null
    if (answer === 'go') return reply(content, message)
    const out = answer === 'out' ? withoutUnsourced(content) : null
    if (out?.empty) return reply(content, message, 'little')
    const planId = out ? await plans().putLike(at.principal.userId, { content: out.content }) : null
    return previewCall({ ...at, method: 'infographics.update', planIds: planId ? [planId] : [], input: { shareId: at.shareId, ...(out ? { planId } : { approve: ids }) },
      tell: noSourceSaid(out ? 'out' : 'used', { said: message, page: content.lang }, out?.left ?? 0) })
  }

  return {
    /**
     * These words, when they only answer about numbers with no source. waits: the preview they are about, or null.
     * → a preview, { reply }, { again: { words, answer } } (an infographic that was never drawn: made from those words, then
     * settled), or null: they say something else, and the agent reads them.
     */
    async answered({ message, history = [], selection = null, waits = null, ...at }) {
      if (selection) return null
      const page = waits ? pageOf(waits)?.content : recordOf(at.board)?.content, given = page ? sourceSaid(message, page, { told: Boolean(waits) || toldOfNoSource(history.at(-1)?.reply) }) : null
      if (given) return waits ? ofPreview({ given, preview: waits, message, ...at }) : ofSlate({ given, message, ...at })
      const said = answerToNoSource(message)
      if (!said) return null
      // ("ok" to a question is a yes; to "they are marked" it is none)
      const last = history.at(-1)?.reply, answer = said === 'yes' ? 'use' : said === 'ok' ? (!waits && toldOfNoSource(last) && /\?\s*$/.test(last) ? 'use' : 'go') : said
      if (waits) return ofPreview({ answer, preview: waits, message, ...at })
      // (said of anything else, "take them out" is not about these numbers)
      if (!toldOfNoSource(last)) return null
      const there = await ofSlate({ answer, message, ...at })
      if (there) return there
      const words = infographicBefore(history)
      return words ? { again: { words, answer } } : null
    },
    /** What was made again from the words that asked for it, with what the person said of its numbers done to it. */
    async settled(preview, { answer, message, ...at }) {
      if (answer === 'go' || preview?.reply) return preview
      const next = await ofPreview({ answer, preview, message, ...at })
      return next && !next.reply ? { ...preview, ...next, provider: preview.provider, warnings: [...new Map([...(preview.warnings ?? []), ...(next.warnings ?? [])].map((one) => [one.rule, one])).values()] } : { ...preview, ...(next?.reply && { tell: next.reply }) }
    },
  }
}
