// Who changed what on a board, as people and agents read it: "Dana moved Sign-off from Jan 20 to Jan 25". Pure: the server
// makes the sentences (server/board-changes/core.mjs), so the page, Ask Slatebox and an agent read the same ones.

const quoted = (words) => `“${words}”`
const from = (a) => (a ? ` from ${a}` : '')
const to = (b) => (b ? ` to ${b}` : '')
const tasks = (n) => (n === 1 ? '1 task that waits on it' : `${n} tasks that wait on it`)

const SAY = {
  moved(i) {
    const ways = [...('to' in i ? [`from ${i.from || 'a column'} to ${i.to || 'a column'}`] : []), ...(i.was && i.now ? [`from ${i.was} to ${i.now}`] : i.now ? [`${'to' in i ? 'at' : 'to'} ${i.now}`] : i.was && !('to' in i) ? [`away from ${i.was}`] : [])]
    const under = 'under' in i ? (i.under ? ` under ${quoted(i.under)}` : ' to the top') : ''
    return `moved ${quoted(i.label)}${under}${ways.length ? ` ${ways.join(', ')}` : ''}`
  },
  added: (i) => `added ${quoted(i.label)}${to(i.to)}${i.day ? `, ${i.day}` : ''}`,
  removed: (i) => `took ${quoted(i.label)} off the board${i.from ? ` (it was in ${i.from})` : ''}`,
  renamed: (i) => `renamed ${quoted(i.from)} to ${quoted(i.label)}`,
  length: (i) => `changed how long ${quoted(i.label)} takes, from ${i.from} to ${i.to}`,
  amount: (i) => `changed the amount of ${quoted(i.label)} from ${i.from} to ${i.to}`,
  points: (i) => `changed the points of ${quoted(i.label)} from ${i.from} to ${i.to}`,
  owner: (i) => `changed who owns ${quoted(i.label)} from ${i.from} to ${i.to}`,
  waits: (i) => (i.to ? `made ${quoted(i.label)} wait on ${i.to}${i.from ? ` instead of ${i.from}` : ''}` : `took away that ${quoted(i.label)} waits on ${i.from || 'another task'}`),
  changed: (i) => `changed ${quoted(i.label)}`,
  'lane-added': (i) => `added the column ${quoted(i.to)}`,
  'lane-renamed': (i) => `renamed the column ${quoted(i.from)} to ${quoted(i.to)}`,
  'lane-removed': (i) => `took away the column ${quoted(i.from)}`,
  limit: (i) => (i.to ? `set the limit of ${quoted(i.label)} to ${i.to}${i.from ? ` (it was ${i.from})` : ''}` : `took the limit of ${i.from} off ${quoted(i.label)}`),
  share: (i) => `changed what ${quoted(i.label)} gets${from(i.from)}${to(i.to)}`,
  'rule-added': (i) => `added a rule${i.to ? `: ${i.to}` : ''}`,
  'rule-changed': (i) => `changed a rule${i.to ? ` to: ${i.to}` : ''}${i.from && i.from !== i.to ? ` (it was: ${i.from})` : ''}`,
  'rule-on': (i) => `turned a rule on${i.to ? `: ${i.to}` : ''}`,
  'rule-off': (i) => `turned a rule off${i.to ? `: ${i.to}` : ''}`,
  'rule-removed': (i) => `took away a rule${i.from ? `: ${i.from}` : ''}`,
  title: (i) => `renamed the board to ${quoted(i.to)}`,
  line: (i) => `moved ${i.label || 'the last day'} from ${i.from} to ${i.to}`,
  start: (i) => `moved the first day from ${i.from} to ${i.to}`,
  numbers: () => 'changed the board’s numbers',
  'board-added': (i) => `added the board ${quoted(i.label)}`,
  'board-removed': (i) => `took the board ${quoted(i.label)} off the slate`,
}

/** One change as a sentence. who: "Dana", "You", "Claude (Dana’s agent)"; board: the board's name on a slate of several. */
export function changeSentence(who, item, { board = '' } = {}) {
  const said = (SAY[item?.did] ?? SAY.changed)({ label: 'a card', ...item })
  const more = item.along ? `; ${tasks(item.along)} moved along` : ''
  const where = board && !item.did.startsWith('board-') ? ` (on ${quoted(board)})` : ''
  return `${who} ${said.replace(/\.$/, '')}${more}${where}`
}

/** How close together two changes of one card by the same person are one: tried here, then there, is one move. */
export const TOGETHER_MS = 60_000

const JOINS = new Set(['moved', 'renamed', 'length', 'amount', 'points', 'owner', 'limit', 'share', 'line', 'start', 'title'])
const PAIRS = [['from', 'to'], ['was', 'now']]

/** Two of one kind, the later after the earlier, as one: from where it first was to where it is. null when it ended where it began. */
function joined(a, b) {
  const out = { ...a, ...b }
  if (a.did === 'renamed') return a.from === b.label ? null : { ...out, from: a.from }
  for (const [x, y] of PAIRS) {
    if (!(y in a) && !(y in b)) continue
    out[x] = y in a ? a[x] : b[x]
    if (out[x] === out[y]) { delete out[x]; delete out[y] }
  }
  return PAIRS.some(([, y]) => y in out) || 'under' in out ? out : null
}

/**
 * The saves of a slate's boards, oldest first ({ id, at (ms), by, items, more }), as single changes, newest first: { id, at,
 * by, item } with `by` as it came, and { …, more } for a save that changed more than is kept. What the same person did to
 * the same card within a minute is one change.
 */
export function singleChanges(saves, whoOf = (by) => JSON.stringify(by)) {
  const out = []
  const open = new Map()
  for (const save of saves) {
    const who = whoOf(save.by)
    save.items.forEach((item, k) => {
      const key = [item.did, item.board ?? '', item.card ?? item.label ?? ''].join('\n')
      const last = JOINS.has(item.did) ? open.get(key) : null
      // (a card added, taken off or put under another meanwhile is told on its own)
      if (last?.item && save.at - last.at <= TOGETHER_MS && last.who === who) {
        last.item = joined(last.item, item)
        last.at = save.at
        if (!last.item) open.delete(key)
        return
      }
      const one = { id: `${save.id}:${k}`, at: save.at, by: save.by, who, item }
      if (JOINS.has(item.did)) open.set(key, one)
      out.push(one)
    })
    if (save.more) out.push({ id: `${save.id}:more`, at: save.at, by: save.by, who, item: null, more: save.more })
  }
  return out.filter((one) => one.item || one.more).map(({ who: _who, ...one }, k) => ({ one, k }))
    .sort((a, b) => b.one.at - a.one.at || b.k - a.k).map(({ one }) => one)
}

/** The note a card is on the canvas: a slate's first board names it as it is, a further one in its own scope. */
export const noteOfCard = (item) => (item?.card ? `${item.board ? `${item.board}:` : ''}card-${item.card}` : null)

/** Changes (newest first, `at` an ISO time) under their days as this reader's clock has them: Today, Yesterday, Dec 24. */
export function byDay(changes, now = new Date()) {
  const start = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const yesterday = start(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const out = []
  for (const one of changes) {
    const at = start(new Date(one.at))
    const day = at.getTime() === start(now).getTime() ? 'Today' : at.getTime() === yesterday.getTime() ? 'Yesterday'
      : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    if (out.at(-1)?.day === day) out.at(-1).changes.push(one)
    else out.push({ day, changes: [one] })
  }
  return out
}
