// "A poster and an Instagram story": the three designs are made of the first, and the one that is kept is then made in the
// other sizes with the studio's own resizing (imports/api/common/design/act.mjs), beside it, so they are one design. Pure.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { act } from '../../imports/api/common/design/act.mjs'

const cap = (text) => text[0].toUpperCase() + text.slice(1)
const listed = (all) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0])

/** What they asked for beside the first: [{ id, label, page }]. */
export const alsoIn = (design) => (design?.pieces ?? []).slice(1)

/** What the reply says of them, beside the three to choose from and once one is on the slate; '' when they asked for one thing. */
export function formatsSay(design) {
  const also = alsoIn(design)
  return also.length ? `The ${listed(also.map(({ label }) => label))} ${also.length > 1 ? 'come' : 'comes'} from the same design, beside it.` : ''
}

/** The plans that make a kept page in the other sizes. plan: the one that puts it on `board`; pageId: its page. */
export function formatPlans({ design, board, plan, pageId }) {
  const also = alsoIn(design)
  if (!also.length) return []
  const { slate } = applyPlanToJSON({ options: board.options ?? {}, nodes: board.nodes ?? [] }, plan)
  const made = act('sizes', { sizes: also.map(({ label, page: { width, height, said } }) => ({ width, height, said, name: cap(label) })) }, { slate, target: { ids: [pageId], page: pageId } })
  const message = `Made the ${listed(also.map(({ label }) => label))}`
  return (made?.plans ?? (made?.ops?.length ? [made.ops] : [])).map((operations) => ({ message, operations }))
}
