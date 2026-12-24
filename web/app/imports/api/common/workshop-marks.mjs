// A "Moved anyway by Sam · Nov 23" mark (a workshop card's `override`) is written by the server, from who made the
// move and when, never by a page. A board that comes from a page, an AI draft or an imported file starts with none:
// they are taken off before the board is read, so a board the rules would refuse without them is refused too.
export function withoutMoveMarks(board) {
  if (!board || typeof board !== 'object' || !Array.isArray(board.cards) || !board.cards.some(card => card && typeof card === 'object' && 'override' in card)) return board
  return { ...board, cards: board.cards.map(card => {
    if (!card || typeof card !== 'object' || !('override' in card)) return card
    const { override: _mark, ...plain } = card
    return plain
  }) }
}

// Who set a rule, when nobody did: a board's own kind, and the agent that drafted it.
const OURS = new Set(['Slatebox', 'Slatebox agent', 'Slatebox course compiler'])

/** A new slate's board as its page sent it, with the rules somebody set named after who makes the slate (`by`, mover-name.mjs). */
export function rulesSetBy(board, by) {
  const rules = board?.behaviour?.rules
  if (!Array.isArray(rules) || !rules.some(rule => rule?.set && rule.set.by !== by && !OURS.has(rule.set.by))) return board
  return { ...board, behaviour: { ...board.behaviour, rules: rules.map(rule => rule?.set && !OURS.has(rule.set.by) ? { ...rule, set: { ...rule.set, by } } : rule) } }
}
