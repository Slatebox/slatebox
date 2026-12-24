// The start conversation's plan of a design, made on the server (server/start/interview-core.mjs). Apart from start-kind.mjs,
// which every start page reads: this one brings the whole reading of a design's words (request.mjs) with it. Pure.
import { ASKING, BOARD_NAME } from '../start-kind.mjs'
import { designBrief, designSaid } from './request.mjs'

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
  const name = designName(turns[0], design.label), said = designSaid(design)
  return { title: name, blurb: `${said.charAt(0).toUpperCase()}${said.slice(1)} with your words on it.`, icon: 'plan', boards: [{ kind: 'slate', name, ...board, why: `You asked for ${said}.` }] }
}
