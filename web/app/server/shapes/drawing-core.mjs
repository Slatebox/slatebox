// Drawings from a description: full-color pictures for a slate (the AI feature `shape`, the same allowance and hourly
// limit as a custom outline). slateboxjs/draw writes the request, finds the SVG in the answer, holds it to the artwork
// sanitizer and its quality checks, and asks once more with the reasons; this file is the app around it: the published
// prompts, the cache, the limit and one metered request. Pure, like shape-core.mjs: the model,
// the meter and the store come in as deps. Nothing here names a model or provider.
import { createHash } from 'node:crypto'
import { DRAW_LIMITS, cleanPalette, drawSvg, readDrawing, titleFrom } from 'slateboxjs/draw'
import { cleanColors, drawArt, isArtKind, readArt } from 'slateboxjs/art'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { promptText, promptsKey } from '../ai-control/prompts/index.mjs'
import { inPlace } from './drawing-places.mjs'
import { MAX_DESCRIBE, ShapeProblem, askModel, modelWasAsked, tooMany } from './shape-core.mjs'

/** A drawing nobody named is called what was asked for, without the asking: "Draw two chairs" → "Two chairs". */
const named = (title, asked) => {
  if (title !== titleFrom(asked)) return title
  const what = title.replace(/^(?:please )?(?:draw|sketch|paint)(?: (?:me|us|it))?(?: again)?[, ]*/i, '')
  return what ? what[0].toUpperCase() + what.slice(1) : 'A drawing'
}

export const MAX_DRAWING_DESCRIBE = DRAW_LIMITS.maxDescribe
export const LOOKS = Object.freeze(['flat', 'line art', 'isometric', 'watercolor', 'badge', 'cartoon'])
// The meter's ceiling for one request (metering/prices.mjs) was reached before there was a drawing to use.
export const DRAWING_TOO_BIG = 'That drawing was too detailed to finish in one request. Try describing something simpler.'
export const DRAWING_UNAVAILABLE = 'That drawing did not come out well enough to show. Try saying it more simply, or try again.'
// The most a drawing's answer may be, a reasoning model's thinking included: room for a detailed drawing. A model whose
// answer of that length would cost more than one request may (the ceiling, $0.06) gets what the ceiling buys, and never
// less than DRAWING_LEAST_TOKENS, which a drawing needs to come whole.
export const DRAWING_MAX_TOKENS = 16000
export const DRAWING_LEAST_TOKENS = 8000
/**
 * The answer cap for a model, by its price (microsPerToken: millionths of a dollar for one token out).
 *
 * What one drawing can cost at worst: the ceiling is checked between calls, never during one, so a request may spend just
 * under $0.06 on a first answer nobody can use and then make one whole call more. That call is this cap out, plus the
 * prompt in: about 3,300 characters, and up to 60,000 more when it changes a drawing (some 31,000 tokens). With the
 * prices in metering/prices.mjs that is at most $0.28 for a change and $0.19 for a new drawing at the dearest row ($3 in,
 * $15 out), $0.15 and $0.13 at $0.75 / $3.75, and $0.10 and $0.09 at $0.30 / $1.50. A custom outline has the same cap
 * and costs what a new drawing does. A picture the chat's agent chose ("draw a quokka") is part of that ask, whose ceiling
 * is $0.15 (metering/canvas-ask.mjs): at most $0.28 at the dearest row. An attempt that failed on the way (a
 * timeout, a 5xx) is Slatebox's own cost, outside this and under its daily limit (metering/absorbed.mjs). An own key has no
 * ceiling, and the same cap.
 */
export function drawingTokens(microsPerToken, ceilingMicros) {
  const buys = microsPerToken > 0 ? Math.floor(ceilingMicros / microsPerToken) : DRAWING_MAX_TOKENS
  return Math.max(DRAWING_LEAST_TOKENS, Math.min(DRAWING_MAX_TOKENS, buys))
}
const MAX_TRY_CHARS = 60000
const CANNOT_CHANGE = 'That drawing cannot be changed here. Describe a new one instead.'

/**
 * Whether this server may answer the model's unchecked text (tries): a dev or test site whose own settings say so
 * (settings.shapes.answerTries: true). Never production or a self-hosted install, whatever their settings say, and never
 * because a caller asked. Anything unknown is no.
 */
export const triesAllowed = (settings) => ['dev', 'test'].includes(settings?.public?.env) && settings?.shapes?.answerTries === true

/**
 * What a caller sent, held to its length before anything reads it (a drawing to change is parsed, and words are matched):
 * throws past the limits. outline: the words are for a custom outline (shapes.generate), which takes fewer.
 */
export function holdToSize({ describe, change }, { outline = false } = {}) {
  const most = outline ? MAX_DESCRIBE : MAX_DRAWING_DESCRIBE
  if (typeof describe === 'string' && describe.length > most) throw new ShapeProblem('invalid_request', `Describe the ${outline ? 'shape' : 'drawing'} in 1 to ${most} characters.`)
  if (typeof change === 'string' && change.length > DRAW_LIMITS.maxChars) throw new ShapeProblem('invalid_request', CANNOT_CHANGE)
}

export function cleanDrawingDescribe(describe) {
  if (typeof describe !== 'string') return null
  const clean = describe.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return clean && clean.length <= MAX_DRAWING_DESCRIBE ? clean : null
}

/** The text of a model's answer, wherever its connection puts it. */
export function answerText(response) {
  const parts = (content) => (Array.isArray(content) ? content.filter((part) => part?.type === 'text' && typeof part.text === 'string').map((part) => part.text).join('\n') : typeof content === 'string' ? content : '')
  return parts(response?.message?.content) || parts(response?.json?.content) || (typeof response?.text === 'string' ? response.text : '')
}

/** One drawing request, as the model gets it. */
export function drawingPrompts(user) {
  return [{ role: 'user', content: [{ type: 'text', text: promptText('drawing.user', { request: user }) }] }]
}

export function drawingKey({ describe, look, colors, change, model, scope, prompts = '', art = null }) {
  return createHash('sha256').update(JSON.stringify(['drawing', describe.toLowerCase(), look || '', colors, change || '', model || '', scope, prompts, ...(art ? [art] : [])])).digest('hex')
}

/**
 * What a drawing made for a design adds to a request (design-drawing.mjs), as drawArt takes it, or null for an ordinary
 * one: { kind, colors: [{ name, hex }], hand, sample, aspect, width }.
 */
export function cleanArt(art) {
  if (!art || typeof art !== 'object') return null
  const number = (value, least, most) => (Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : undefined)
  const kind = isArtKind(art.kind) ? art.kind : null
  const aspect = number(art.aspect, 0.2, 5)
  const width = number(art.width, 20, 20000)
  return {
    ...(kind && { kind }),
    colors: cleanColors(art.colors),
    ...(aspect && { aspect: Math.round(aspect * 100) / 100 }),
    // to the nearest 40 units: a slot a hair wider is not another drawing
    ...(width && { width: Math.max(40, Math.round(width / 40) * 40) }),
    ...(art.hand && { hand: art.hand }),
    ...(typeof art.sample === 'string' && art.sample.length <= 5000 && { sample: art.sample }),
  }
}

/**
 * One request, one drawing, one count: draw what `describe` says, or change the drawing `change` (markup) as it says. deps as shape-core.mjs generateShapes.
 * tries: also answer every answer the model gave, refused ones too, as text with the reasons (drawing-eval.mjs judges the
 * model by them; never stored; the request counts like any other). Then a request that drew nothing answers no candidates instead of an error.
 * art: what the design it is for asks of it (cleanArt); words: what the design says beside it, kept with it as real text.
 * → { requestId, candidates: [{ candidateId, title, svg, width, height, viewBox, kind?, tokens?, fit?, parts?, source?, words? }], cached, charged }
 */
export async function generateDrawings({ principal, describe, look, colors, change, fresh = false, tries = false, take: takeNumber = 0, art: asked = null, words = null }, deps) {
  // a guest's only where the caller asked their free agent requests first (the chat: methods/no-agent.js noGuestPicture)
  if (!principal?.userId || (principal.isAnonymous && principal.allowanceAsked !== true)) throw new ShapeProblem('sign_in', 'Sign in to describe a drawing.', 401)
  if (tries && deps.allowTries !== true) throw new ShapeProblem('not_allowed', 'This server does not answer unchecked tries.', 403)
  const text = cleanDrawingDescribe(describe)
  if (!text) throw new ShapeProblem('invalid_request', `Describe the drawing in 1 to ${MAX_DRAWING_DESCRIBE} characters.`)
  const palette = cleanPalette(colors)
  const art = cleanArt(asked)
  const said = art && typeof words === 'string' ? words.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  let from
  if (change !== undefined && change !== null) {
    const safe = typeof change === 'string' && change.length <= DRAW_LIMITS.maxChars ? sanitizeArtwork(change) : { ok: false }
    if (!safe.ok) throw new ShapeProblem('invalid_request', CANNOT_CHANGE)
    from = safe.svg
  }
  // which take of these words this is (0 the first): each is asked for a different one
  const first = Number.isInteger(takeNumber) && takeNumber > 0 ? Math.min(takeNumber, 50) : 0
  const style = typeof look === 'string' ? look.trim().slice(0, 80) : ''
  const scope = principal.teamId ? `team:${principal.teamId}` : `user:${principal.userId}`
  const model = typeof deps.model === 'function' ? await deps.model(principal) : deps.model ?? null
  const key = drawingKey({ describe: text, look: first ? `${style}#${first}` : style, colors: palette, change: from, model, scope, prompts: promptsKey('shape'), ...(art && { art: said ? { ...art, words: said } : art }) })
  const now = deps.now ? deps.now() : new Date()

  if (!fresh && !tries && deps.cache) {
    const hit = await deps.cache.get(key)
    if (hit?.candidates?.length) return { requestId: hit._id, candidates: hit.candidates, cached: true, charged: false }
  }

  const seen = []
  let spentMicros = null
  const tried = (attempt, started, words, response, problems) => seen.push({
    attempt, ok: !problems.length, problems, seconds: Math.round((Date.now() - started) / 100) / 10,
    ...(deps.spent && { spent: deps.spent(response) }), answer: words.slice(0, MAX_TRY_CHARS), chars: words.length,
  })
  const work = async (countIt) => {
    const draw = art ? drawArt : drawSvg
    const answer = await draw({
      describe: text,
      ...(art ? { ...art, ...(art.kind && { kindGuide: promptText(`drawing.kind.${art.kind}`) }) } : { palette }),
      ...(style && { look: style }),
      ...(from && { change: from }),
      take: first,
      guide: promptText('drawing.system'),
      generate: async (_prompt, { system, user, attempt }) => {
        // The first answer could not be used and has spent what one request may: no second one is paid for.
        if (attempt > 1 && deps.spentUp?.()) throw Object.assign(new ShapeProblem('drawing_too_big', DRAWING_TOO_BIG, 422), { tried: true })
        const started = Date.now()
        const response = await askModel(() => deps.request({ system, prompts: drawingPrompts(user), maxTokens: DRAWING_MAX_TOKENS }, principal), countIt)
        const sent = modelWasAsked(response)
        if (response?.abort) {
          const error = deps.stoppedAtCeiling?.(response) ? new ShapeProblem('drawing_too_big', DRAWING_TOO_BIG, 422)
            : new ShapeProblem('drawing_unavailable', response.abortMessage || DRAWING_UNAVAILABLE, 422)
          if (tries && sent) tried(attempt, started, '', response, [{ code: error.code, message: error.message }])
          throw Object.assign(error, { tried: sent })
        }
        const words = answerText(response)
        if (tries) {
          const read = art ? readArt(words, { describe: text, ...art, ...(from && { change: from }) }) : readDrawing(words)
          tried(attempt, started, words, response, read.ok ? [] : read.problems)
        }
        return words
      },
    }).catch((error) => {
      // a test site that asked for the tries gets them, whatever ended the request after a model was asked
      if (tries && error?.tried) return { ok: false }
      throw error
    }).finally(() => { spentMicros = deps.requestSpent?.() ?? null })
    if (answer.ok) return answer
    if (tries) return null
    throw new ShapeProblem('drawing_unavailable', `${answer.problems[0]?.message ?? 'That drawing did not come out.'} Try saying it more simply, or try again.`, 422)
  }
  // The place in the hour is taken before a model is asked, and kept once one may have been, drawn or not. A drawing that
  // failed leaves nothing else behind, so it never hides an earlier answer to the same words.
  const drawn = await inPlace(deps.places, principal.userId, tooMany, (countIt) => deps.run(() => work(countIt), principal))

  const requestId = deps.newId()
  const candidates = drawn ? [{ candidateId: deps.newId(), title: named(drawn.title, text), svg: drawn.svg, width: drawn.width, height: drawn.height, viewBox: drawn.viewBox, ...(art && artFields(drawn, asked, said)) }] : []
  if (drawn && deps.cache) {
    await deps.cache.put({
      _id: requestId, key, kind: 'drawing', userId: principal.userId, teamId: principal.teamId ?? null,
      describe: text, model, candidates, createdAt: now,
    })
  }
  return { requestId, candidates, cached: false, charged: true, ...(tries && { tries: seen, spentMicros }) }
}

/** What a design's drawing carries beyond its picture. fit: a changed drawing fills its note as it did. */
const artFields = ({ kind, tokens, fit, parts, source }, asked, words) => ({
  ...(kind && { kind }), tokens, fit: !kind && asked.fit === 'slice' ? 'slice' : fit, ...(parts && { parts }), ...(source && { source }), ...(words && { words }),
})
