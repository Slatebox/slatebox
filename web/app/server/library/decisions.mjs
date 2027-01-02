// What an administrator decided, asked in one place by everything that makes an author's words public: a first publish, one more, an
// update, a course and who finds it. The app, the API, MCP and exec all end in library.submit (askFirst) or in the course publisher
// (askCourse). While a decision stands, an administrator says yes first, whatever the automatic checks say.
import { decisionOn, keptLinkOnly } from '../../imports/api/common/library-model.mjs'
import { courseText } from '../../imports/api/common/learn/course-quality.mjs'

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const boardWords = (workshop) => {
  const out = []
  const walk = (value, key) => {
    if (typeof value === 'string') { if (['label', 'text', 'title', 'body', 'name'].includes(key) && text(value)) out.push(text(value)) }
    else if (value && typeof value === 'object') for (const [name, one] of Object.entries(value)) walk(one, Array.isArray(value) ? key : name)
  }
  walk(workshop, '')
  return out.sort().join('\n')
}
const workshopsOn = (slate) => [slate?.creative?.model?.workshop, ...Object.values(slate?.boards || {}).map((board) => board?.model?.workshop)].filter(Boolean)
/** The words of what is published: a slate's notes, or a smart component's. '' where there are none (nothing to compare). */
export const wordsOf = (content) => (content?.workshop ? boardWords(content.workshop) : (content?.slate?.nodes || []).map((node) => text(node.options?.text)).filter(Boolean).sort().join('\n'))
/** Whether `content` holds what `other` was: the same words on all its notes, or the same smart component on it. */
export function holdsSame(content, other) {
  const words = wordsOf(other)
  if (!words) return false
  return other.workshop ? (content.workshop ? [content.workshop] : workshopsOn(content.slate)).some((workshop) => boardWords(workshop) === words) : wordsOf(content) === words
}

// An administrator's verdicts in an item's history. A no stands for the words it was said about until a later yes to the same words.
const NO = ['unpublished', 'rejected', 'changes_requested', 'listing_keep_link_only'], YES = ['approved', 'listing_list']
const plainly = (words) => String(words ?? '').replace(/\s+/g, ' ').trim()

// How like a taken-out course one that an administrator listed all the same may stay before it counts as gone away from it. Well under the
// limit that asks (0.85): a changed line moves the likeness by a few hundredths, and that must not end an administrator's yes.
const AWAY = 0.7

export function createDecisions({ items, events, versionOf }) {
  const last = async (item, types) => (await events.find({ itemId: item._id, type: { $in: types } }, { sort: { at: -1, _id: -1 }, limit: 1 }).toArray())[0]
  /** The decision that keeps an item from being public (decisionOn), read from its history where it was made before items kept it. */
  async function standingOn(item) {
    const kept = decisionOn(item)
    if (kept || item?.status !== 'unpublished') return kept
    const row = await last(item, ['unpublished', 'withdrawn'])
    if (row?.type !== 'unpublished' || row.actor?.kind !== 'reviewer' || row.actor.userId === item.authorId) return null
    return { status: 'unpublished', at: row.at, ...(row.message && { message: row.message }) }
  }
  /** What stands on the item itself. One that is in the library, its update turned down: the next update waits, and it stays as it is. */
  async function ownAsk(item) {
    if (await standingOn(item)) return 'review'
    if (!item?.listing) return null
    const turned = ['changes_requested', 'rejected'].includes(item.reviewStatus) || ['rejected', 'changes_requested'].includes((await last(item, ['rejected', 'changes_requested', ...YES]))?.type)
    if (item.listing.catalog === 'listed') return turned && item.status === 'published' ? 'review' : null
    return turned || keptLinkOnly(item.listing) ? 'link' : null
  }

  /**
   * What stands before this may be listed: 'review' (an administrator approves it before anybody sees it; what is public of it stays
   * as it is until then), 'link' (people with its link see it, an administrator lists it) or null. Asked of the item itself, of what
   * comes from the same slate, of what it is a copy of, and of the same words by the same author, whether or not it is public now.
   */
  async function askFirst(item, content) {
    const own = await ownAsk(item)
    if (own === 'review') return own
    const parentId = item.provenance?.forkedFrom?.itemId || item.provenance?.branchedFrom?.itemId
    const near = await items.find({ origin: 'user', kind: { $ne: 'course' }, _id: { $ne: item._id },
      $or: [{ authorId: item.authorId }, ...(item.sourceShareId ? [{ sourceShareId: item.sourceShareId }] : []), ...(parentId ? [{ _id: parentId }] : [])],
    }, { sort: { updatedAt: -1 }, limit: 500 }).toArray()
    const rows = new Map([item, ...near].map((row) => [row._id, row]))
    const said = (await events.find({ itemId: { $in: [...rows.keys()] }, type: { $in: [...NO, ...YES] } }, { sort: { at: -1, _id: -1 }, limit: 1000 }).toArray())
      .filter((row) => row.actor?.kind === 'reviewer' && (YES.includes(row.type) || row.actor.userId !== rows.get(row.itemId).authorId))
      .map((row) => ({ item: rows.get(row.itemId), no: NO.includes(row.type), type: row.type, at: +new Date(row.at), n: row.version }))
    // decided before an item's history was kept that way: what the item itself says
    for (const row of near) if (!said.some((one) => one.item === row && one.no)) {
      const ask = await ownAsk(row)
      if (ask) said.push({ item: row, no: true, type: ask === 'review' ? 'unpublished' : 'listing_keep_link_only', at: +new Date(row.held?.at || row.listing?.decidedAt || row.updatedAt || 0) })
    }
    const nos = said.filter((one) => one.no)
    if (!nos.length) return own
    const read = new Map()
    const same = async (one) => {
      const n = one.n || one.item.publishedVersion || one.item.versionCount, key = `${one.item._id}:${n}`
      if (!read.has(key)) read.set(key, holdsSame(content, (await versionOf(one.item, n))?.content || {}))
      return read.get(key)
    }
    const after = (list) => Math.max(0, ...list.map((one) => one.at))
    const yesTo = async () => { const heard = []; for (const one of said) if (!one.no && (await same(one))) heard.push(one); return after(heard) }
    const yesOwn = after(said.filter((one) => !one.no && one.item === item))
    let yesWords = null, found = own
    for (const one of nos) {
      const kin = one.item !== item && ((item.sourceShareId && one.item.sourceShareId === item.sourceShareId) || one.item._id === parentId)
      // what it comes from still stands turned down, and no administrator said yes to this one since; or the words are the same
      const stands = kin && one.at >= yesOwn && Boolean(await ownAsk(one.item))
      if (!stands && !((await same(one)) && one.at >= (yesWords ??= await yesTo()))) continue
      const ask = one.type === 'unpublished' || !one.item.listing || (await standingOn(one.item)) ? 'review' : 'link'
      if (ask === 'review') return ask
      found = ask
    }
    // it is in the library now: it isn't taken out of it for this, its update waits
    return found === 'link' && item.status === 'published' && item.listing?.catalog === 'listed' ? 'review' : found
  }

  /**
   * The same question for a public course (learn/public-publish.mjs): how near it is to one of its author's an administrator took out.
   * 'same': every word a learner reads is the same, so it isn't published. 'near': link only until an administrator has looked.
   * 'allowed': near, and an administrator listed it since (catalog.near says it was asked for that), which holds until it has gone
   * clearly away from it (AWAY) and comes near anew. Or null. item: the course itself where there is one; like: (signature) → 0 to 1.
   */
  async function askCourse({ authorId, item = null, text, like, limit }) {
    const catalog = item?.course?.catalog || {}
    const listedAt = catalog.state === 'listed' && catalog.near && catalog.decidedBy ? +new Date(catalog.decidedAt || 0) : 0
    let found = null
    for (const row of await items.find({ kind: 'course', origin: 'user', authorId, status: 'unpublished' }, { sort: { updatedAt: -1 }, limit: 200 }).toArray()) {
      if (row._id === item?._id) continue
      const held = await standingOn(row)
      if (!held) continue
      const words = plainly(courseText((await versionOf(row, row.publishedVersion))?.content?.script))
      if (words && words === plainly(text)) return 'same'
      const likeness = like(row.course?.signature)
      if (likeness >= AWAY && listedAt && listedAt >= +new Date(held.at || 0)) found ??= 'allowed'
      else if (likeness >= limit) found = 'near'
    }
    return found
  }
  return { standingOn, askFirst, askCourse }
}
