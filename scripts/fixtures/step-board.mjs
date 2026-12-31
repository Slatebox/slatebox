/**
 * A Team board on which cards move one column at a time, that rule first in its book. The library's own board had the rule until engine 6233afdbb0
 * and lets a card go straight to Done since; the tests about the rule itself give it to their board here, whichever engine they run on.
 */
export function withStep(board) {
  const { rules } = board.behaviour
  if (rules.some((rule) => rule.kind === 'path' && rule.from === 'any')) return board
  return { ...board, behaviour: { ...board.behaviour, rules: [{ id: 'rule-1', on: true, severity: 'refuse', set: rules[0].set, kind: 'path', from: 'any', noSkip: true }, ...rules.map((rule, i) => ({ ...rule, id: `rule-${i + 2}` }))] } }
}
