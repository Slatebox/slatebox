// "X joined your slate" (agent-slate-share-loop, 2026-12-14): the quiet moment that tells a slate's owner the link they
// sent worked. On a slate an outside agent made for them (agent-made.mjs), the first time each other person gets onto
// its canvas (their canvas took the slate's room token: collaborators.init or .refresh, never a picture's read-only
// read), the owner gets one line in their notifications (the bell): no email, no sound, no pop-up.
//
// At most JOIN_NOTICES_PER_SLATE people per slate (a link passed around a whole class does not fill the bell). One row
// per slate and person: { _id: '<slateId>:<personKey>', slateId, at }, gone JOIN_NOTICE_TTL_DAYS after. The person key is
// the slate-scoped key presence already uses (collaborator-details.mjs), never an address. Every install, Cloud or not.
//
// Pure: the Meteor glue (server/methods/collaborators.js) hands in the stores; the tests hand in fakes.

export const JOIN_NOTICES_PER_SLATE = 5
export const JOIN_NOTICE_TTL_DAYS = 400
const REMEMBER = 20000
const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

/** A person's name as the bell shows it: plain words, 40 characters at most; never an address. */
export function cleanName(name) {
  if (typeof name !== 'string') return null
  const text = name.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 40)
  if (!text || /[@/\\:]/.test(text)) return null
  return text
}

/** The bell's line: '<name> joined your slate "<slate>"', a guest as 'A guest'. Plain, short, no address. */
export function joinNoticeText({ name = null, slateName = '' } = {}) {
  const who = cleanName(name) || 'A guest'
  const what = typeof slateName === 'string' && slateName.trim() ? `"${slateName.trim().slice(0, 60)}"` : ''
  return what ? `${who} joined your slate ${what}.` : `${who} joined your slate.`
}

/**
 * notices: a raw collection (insertOne, countDocuments). slateOf(slateId) → { userId, shareId, name, madeByAgent } or
 * null. nameOf(userId) → the account's display name or null. notify({ ownerId, text, url }) puts the line in the bell.
 * → { arrive({ slateId, personKey, userId, member }) → true when the owner was told }.
 */
export function createJoinNotices({ notices, slateOf, nameOf, notify, now = () => Date.now(), log = console }) {
  // slates known not agent-made (or full), and people already told about, per server process: no read per refresh
  const settled = new Set()
  const remember = (key) => {
    settled.add(key)
    if (settled.size > REMEMBER) settled.delete(settled.values().next().value)
  }

  async function arrive({ slateId, personKey, userId = null, member = false } = {}) {
    if (!isId(slateId) || !isId(personKey)) return false
    const key = `${slateId}:${personKey}`
    if (settled.has(slateId) || settled.has(key)) return false
    const slate = await slateOf(slateId)
    if (!slate || typeof slate.madeByAgent !== 'string' || !slate.madeByAgent || !isId(slate.userId)) { remember(slateId); return false }
    // the owner's own tabs, on any device
    if (isId(userId) && userId === slate.userId) { remember(key); return false }
    if ((await notices.countDocuments({ slateId }, { limit: JOIN_NOTICES_PER_SLATE })) >= JOIN_NOTICES_PER_SLATE) { remember(slateId); return false }
    try {
      await notices.insertOne({ _id: key, slateId, at: new Date(now()) })
    } catch (error) {
      if (error?.code === 11000) { remember(key); return false }
      throw error
    }
    remember(key)
    const name = member && isId(userId) ? await nameOf(userId) : null
    const url = isId(slate.shareId) ? `/canvas/${slate.shareId}` : null
    await notify({ ownerId: slate.userId, text: joinNoticeText({ name, slateName: slate.name }), url })
    return true
  }

  return {
    arrive: (input) => arrive(input).catch((error) => { log.warn?.(`join notice not sent (${error?.message})`); return false }),
  }
}

export async function ensureJoinNoticeIndexes(notices) {
  await notices.createIndex({ at: 1 }, { expireAfterSeconds: JOIN_NOTICE_TTL_DAYS * 86400 })
  await notices.createIndex({ slateId: 1 })
}
