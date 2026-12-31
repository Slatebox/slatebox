// The start conversation's plan of a design, made on the server (server/start/interview-core.mjs). Apart from start-kind.mjs,
// which every start page reads: this one brings the whole reading of a design's words (request.mjs) with it. Pure.
import { ASKING, BOARD_NAME, namedKind } from '../start-kind.mjs'
import { DESIGN_LABELS, designBrief, designNamedAs, designOf, designOpened, designSaid } from './request.mjs'
import { givesWords, opensSlides, slidesAsked, slidesListed } from './pages-asked.mjs'

const slidesOf = (turns, design) => (design.id === 'slide' ? slidesAsked(turns) : null)

/** A design's name on its board and slate: the first thing they said of it ("Lost cat poster"), else its kind. */
function designName(words, label) {
  const first = String(words ?? '').replace(/[<>"“”]/g, '').split(/[.,:;!?\n]+(?=\s|$)/).map((part) => part.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
  const short = first.replace(ASKING, '')
  const name = short.length >= BOARD_NAME.min && short.length <= BOARD_NAME.max ? short : label
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/**
 * The plan of a design: one drawing, asked for in everything the person said (designBrief), never in a retelling. `turns` is
 * what they said, in order; `design` the one their first message plainly asks for (plainDesign), or the agent's answer
 * names (designOf). `plan`: the agent's, whose other boards and names stand. site: what their own site gave the agent.
 * The brief is null when their words are more than one request holds.
 */
export function designPlan(turns, design, { plan = null, site = null } = {}) {
  const board = { brief: designBrief(turns, design, site), design: [design.label, ...(design.also ?? []).map(({ label }) => label)] }
  if (plan) return { ...plan, boards: plan.boards.map((each) => (each.design ? { ...each, ...board } : each)) }
  const asked = slidesOf(turns, design), count = asked?.wanted ?? asked?.count, name = designName(turns[0], design.label), said = count ? `${count} slides` : designSaid(design)
  return { title: name, blurb: `${said.charAt(0).toUpperCase()}${said.slice(1)} with your words on ${count ? 'them' : 'it'}.`, icon: 'plan', boards: [{ kind: 'slate', name, ...board, why: `You asked for ${said}.` }] }
}

// words that take back what was asked for before
const CHANGED = /(?<!\p{L})(?:instead|rather|better|prefer|make it|make that|turn it into|change it to|switch to|en vez|mejor|plutôt|lieber|stattdessen|em vez|melhor|invece|meglio|liever)(?!\p{L})/iu

/**
 * What they want now, by code: { named, design } of their latest turn that names a thing. design: the design it is, or slides
 * by number; null when it is something else ("make it a mind map instead"), or nothing they said names one (named false).
 */
export function wantedNow(turns) {
  for (const turn of turns.toReversed()) {
    if (opensSlides(turn) || slidesListed(turn)) return { named: true, design: designOf('slide') }
    // ("a poster would be better": said of the thing itself, in any sentence)
    const changed = CHANGED.test(turn) ? DESIGN_LABELS.find((name) => name !== 'design' && new RegExp(`(?<!\\p{L})${name}s?(?!\\p{L})`, 'iu').test(turn)) : null
    const label = designOpened(turn) ?? designNamedAs(turn) ?? changed, kind = namedKind(turn)
    if (label) return { named: true, design: designOf(label) }
    if (kind && kind.id !== 'presentation') return { named: true, design: null }
  }
  return { named: false, design: null }
}

/**
 * An agent's plan for slides they asked for by number: its one drawing, made as that many pages from their own words. Where
 * they gave only the subject, what the agent thought of for each goes along.
 */
export function slidesPlan(turns, design, plan) {
  const [board] = plan.boards
  return designPlan(givesWords(turns) ? turns : [...turns, board.brief], design, { plan: { ...plan, boards: [{ ...board, design: [design.label] }] } })
}

/** The plan of a talk whose agent gave no answer that can be used: a drawing from what they said, whatever it is. */
export function wordsPlan(turns) {
  const said = turns.join('\nThen: '), name = designName(turns[0], 'your slate')
  return { title: name, blurb: 'A drawing from your words.', icon: 'plan', boards: [{ kind: 'slate', name, brief: `Draw what this asks for: ${said}`, why: 'You asked for it.' }] }
}
