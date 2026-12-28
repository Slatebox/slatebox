// A request's points as Linear documents them (linear.app/developers/rate-limiting): 0.1 a property, 1 an object, and a
// list times its page size (50 when none is named), rounded up. A request over 10,000 is always refused.
// No schema is needed: in Linear's API a list is what holds `nodes`, and its pageInfo is counted a page size times too,
// which is the most the rule can mean.
export const LINEAR_MAX_POINTS = 10000
const DEFAULT_PAGE = 50

/** The points of one query or mutation. variables: what is sent with it (a page size may be one of them). */
export function pointsOf(query, variables = {}) {
  const list = String(query).match(/"(?:\\.|[^"\\])*"|\.\.\.|[$\w]+|[^\s,]/g) || []
  let i = list.indexOf('{')
  if (i < 0) throw new Error('not a request')
  // `(first: 50, filter: { ... })`: the page size asked for, or null
  const pageSize = () => {
    let depth = 0
    let first = null
    do {
      const t = list[i]
      if (t === '(' || t === '{' || t === '[') depth += 1
      else if (t === ')' || t === '}' || t === ']') depth -= 1
      else if (t === 'first' && depth === 1 && list[i + 1] === ':') {
        const asked = list[i + 2]
        first = Number(asked.startsWith('$') ? variables?.[asked.slice(1)] ?? DEFAULT_PAGE : asked)
      }
      i += 1
    } while (depth)
    return first
  }
  const fields = () => {
    let points = 0
    let isList = false
    i += 1
    while (list[i] !== '}') {
      if (list[i] === undefined || list[i] === '...') throw new Error('this request is not read here')
      const name = list[i + 1] === ':' ? list[(i += 2)] : list[i]
      i += 1
      const size = list[i] === '(' ? pageSize() : null
      if (list[i] !== '{') {
        points += 0.1
        continue
      }
      const inside = fields()
      if (name === 'nodes' || name === 'edges') isList = true
      points += inside.isList ? (size ?? DEFAULT_PAGE) * inside.points : 1 + inside.points
    }
    i += 1
    return { points, isList }
  }
  return Math.ceil(Number(fields().points.toFixed(6)))
}
