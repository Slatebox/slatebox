// The one look at what was on an account already, after its address was confirmed from a browser that could
// not show the account is its own (server/confirm-address). Nothing is deleted. What can send data out or act
// by itself (recipes, webhooks, integrations, an own AI connection) waits while the account has `accountHold`;
// every item is kept or removed here, or all kept at once, and the hold ends with the last one.
//
// A source: { kind, list(userId) → [{ id, title, detail?, waits?, href?, removable? }], remove?(userId, id) }
// `removable: false` items carry href, the page where the person can change it.

export function createAccountReview({ users, now = Date.now, log = () => {} }) {
  const sources = []
  const addSource = (source) => {
    const at = sources.findIndex((entry) => entry.kind === source.kind)
    if (at >= 0) sources[at] = source
    else sources.push(source)
  }

  async function everything(userId) {
    const groups = await Promise.all(sources.map(async (source) => (await source.list(userId)).map((item) => ({
      kind: source.kind, id: String(item.id), title: String(item.title || 'Untitled').slice(0, 200), detail: item.detail || null,
      waits: item.waits === true, href: item.href || null, removable: item.removable !== false && Boolean(source.remove),
    }))))
    return groups.flat()
  }
  const keyOf = (item) => `${item.kind}:${item.id}`

  const held = (userId) => users.findOne({ _id: userId, accountHold: { $exists: true } }, { projection: { accountHold: 1 } })

  async function open(userId) {
    const user = typeof userId === 'string' && userId ? await held(userId) : null
    if (!user) return { items: [], done: true }
    const { since, kept: decided } = user.accountHold
    const kept = new Set(decided || [])
    const items = (await everything(userId)).filter((item) => !kept.has(keyOf(item)))
    if (!items.length) await release(userId)
    return { items, done: items.length === 0, since }
  }

  const release = (userId) => users.updateOne({ _id: userId }, { $unset: { accountHold: '' } })

  /** Whether anything there acts or sends by itself (asked once, when the address is confirmed): only that holds an account. */
  const actsAlone = async (userId) => (await everything(userId)).some((item) => item.waits)

  async function decide(userId, { kind, id, keep }) {
    const current = await open(userId)
    const item = current.items.find((entry) => entry.kind === kind && entry.id === id)
    if (item && !keep) {
      if (!item.removable) throw Object.assign(new Error('Change this on its own page.'), { code: 'not-here' })
      await sources.find((entry) => entry.kind === kind).remove(userId, id)
      log(`${userId} removed ${kind} ${id}`)
    } else if (item) await users.updateOne({ _id: userId, accountHold: { $exists: true } }, { $addToSet: { 'accountHold.kept': keyOf(item) } })
    return open(userId)
  }

  async function keepAll(userId) {
    if (typeof userId === 'string' && userId && await held(userId)) {
      await release(userId)
      log(`${userId} kept everything`)
    }
    return { items: [], done: true, at: new Date(now()) }
  }

  return { addSource, actsAlone, list: open, decide, keepAll }
}
