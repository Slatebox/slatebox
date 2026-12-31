// The points of a presentation planned from a one-line topic (A16b, growth-1213): create_presentation with a topic
// alone ("Why our team should adopt OKRs") answered 422 needs_points, and agents stalled. Now the Slatebox agent plans a
// title's sections and their key points (presentation.points, counted like Present's plan, in the same request), they
// are drawn as a mind map on a new slate, and Present's planner presents it as any slate. This file is the pure part:
// the request's words and tool, what it may cost, and the answer made into an outline (actions/presentations.mjs
// deckSourceModel reads it as an outline under the person's own topic). The model call is presentations.js
// planDeckPointsFor.
import { TALK_LOOKS } from '../../imports/api/common/talk-drawing.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { readOwnFacts, unmarked, withOwnFacts } from '../own-facts.mjs'

export const POINTS_LIMITS = Object.freeze({ sectionsMin: 3, sectionsMax: 6, pointsMax: 3, headingChars: 80, pointChars: 140 })
/** The answer's most tokens: six sections of three short points, with room. */
export const POINTS_OUTPUT_TOKENS = 1200
/** How long the agent has to plan the points (Present's plan then has its own time). */
export const POINTS_TIME_LIMIT_MS = 30_000

const LOOK_SAYS = { shape: 'The outline it is drawn with', body: 'What it becomes when the presentation rises into 3D', surface: 'What it is made of in 3D', drawing: 'The drawing on it' }
/** The planPoints tool: the sections in the order they are presented, each a heading and its key points; with `looks` (3D is on), how each is drawn too. */
export function pointsFunctions(text = promptText, { looks = false } = {}) {
  return [withOwnFacts({
    name: 'planPoints',
    description: text('tool.plan-presentation-points'),
    parameters: {
      type: 'object',
      properties: {
        sections: {
          type: 'array',
          description: `${POINTS_LIMITS.sectionsMin} to ${POINTS_LIMITS.sectionsMax} sections, in the order they are presented`,
          items: {
            type: 'object',
            properties: {
              heading: { type: 'string', description: 'The section\'s heading, at most 6 words' },
              points: { type: 'array', description: `Its key points, 2 to ${POINTS_LIMITS.pointsMax}, each at most 12 words`, items: { type: 'string' } },
              ...(looks && Object.fromEntries(Object.entries(TALK_LOOKS).map(([key, names]) => [key, { type: 'string', enum: [...names], description: LOOK_SAYS[key] }]))),
            },
            required: ['heading', 'points', ...(looks ? ['shape', 'drawing'] : [])],
          },
        },
      },
      required: ['sections'],
    },
  })]
}

/**
 * The answer by what it decided (own-facts.mjs): { asks } where the points are things only the person knows and nobody gave
 * them, else { outline, says? }: points that are examples say so, in their words and in `says`.
 */
export function pointsBy(raw, wrote = '') {
  const { own } = readOwnFacts(raw, wrote)
  if (own.kind === 'missing') return { asks: own.say }
  const outline = pointsOutline(raw)
  if (own.kind !== 'examples' || !outline) return { outline }
  const mark = unmarked(own, outline.split('\n').filter((line) => line.startsWith('  ')).map((line) => line.trim()))
  return { outline: mark ? outline.replace(`  ${mark.from}`, () => `  ${mark.to}`) : outline, ...(own.say && { says: own.say }) }
}

/** The request's system text and its user turn: the topic and any brief as JSON strings (the person's words, data). */
export function pointsPrompts({ topic, brief = '', looks = false }, text = promptText) {
  const asked = String(brief || '').trim()
  return {
    system: looks ? `${text('presentation.points')} ${text('presentation.points.looks')}` : text('presentation.points'),
    user: text('presentation.points.user', { topic: JSON.stringify(String(topic)), hasBrief: Boolean(asked), brief: asked ? JSON.stringify(asked) : '' }),
  }
}

/** What the request may cost, in micro-dollars, at the dearest of `prices` ({ inPerMillion, outPerMillion }). */
export function pointsEstimateMicros(chars, prices) {
  const tokensIn = Math.ceil(Math.max(0, chars) / 3)
  const list = Array.isArray(prices) && prices.length ? prices : [{ inPerMillion: 0, outPerMillion: 0 }]
  return Math.max(...list.map((price) => Math.ceil(tokensIn * price.inPerMillion + POINTS_OUTPUT_TOKENS * price.outPerMillion)))
}

// Words never kept: a blank left in brackets or braces for someone to fill in, an all-caps placeholder, a marker.
const PLACEHOLDER = /[[\]{}<>]|\b(?:TODO|TBD|XXX|LOREM|IPSUM)\b|\b[A-Z]{2,}(?:\s+[A-Z]{2,}){2,}\b/
const clean = (value, max) => {
  const words = String(value ?? '').replace(/\s+/g, ' ').trim().replace(/^(?:[-*+•]|\d{1,2}[.)])\s+/, '').trim()
  if (!words || PLACEHOLDER.test(words)) return ''
  return words.length > max ? words.slice(0, max).replace(/\s+\S*$/, '').trim() : words
}

/**
 * The planned answer as an outline (one heading per line, its points indented under it), or null when it holds too
 * little to present: fewer than two sections with a heading. Each heading and point is kept as written, trimmed and
 * cut short; a placeholder is dropped; at most POINTS_LIMITS.sectionsMax sections of POINTS_LIMITS.pointsMax points.
 */
export function pointsOutline(raw) {
  const sections = Array.isArray(raw?.sections) ? raw.sections : []
  const lines = []
  let kept = 0
  const seen = new Set()
  for (const section of sections) {
    if (kept >= POINTS_LIMITS.sectionsMax) break
    const heading = clean(section?.heading, POINTS_LIMITS.headingChars)
    if (!heading || seen.has(heading.toLowerCase())) continue
    seen.add(heading.toLowerCase())
    kept += 1
    lines.push(heading)
    const points = (Array.isArray(section?.points) ? section.points : []).map((p) => clean(p, POINTS_LIMITS.pointChars)).filter(Boolean)
    for (const point of [...new Set(points)].slice(0, POINTS_LIMITS.pointsMax)) lines.push(`  ${point}`)
  }
  return kept >= 2 ? lines.join('\n') : null
}

/** What the answer says of each section's look (talk-drawing.mjs looksFor), by its heading as the outline has it. */
export const pointsLooks = (raw) => (Array.isArray(raw?.sections) ? raw.sections : []).slice(0, POINTS_LIMITS.sectionsMax * 2).flatMap((section) => {
  const heading = clean(section?.heading, POINTS_LIMITS.headingChars)
  const look = Object.fromEntries(Object.entries(TALK_LOOKS).filter(([key, names]) => names.includes(section?.[key])).map(([key]) => [key, section[key]]))
  return heading && Object.keys(look).length ? [{ heading, ...look }] : []
})
