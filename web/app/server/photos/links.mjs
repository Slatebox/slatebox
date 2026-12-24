// Adding photos to a slate through a link, without an account ("everyone at the wedding adds theirs"). Off by default
// (imports/api/common/photos/flag.mjs photoLinksOn). Someone who may edit the slate makes the link; whoever opens it on a
// phone picks photos; each photo is cleaned like every other (upright, 2560 pixels, no location) and waits beside the
// slate. Nothing lands on the slate until someone who may edit it puts it there, and nobody with the link sees the slate:
// only its name, and the photos they added themselves in that visit.
//
// The limits, each settable (settings.design.photoLinks): 30 photos a person a day, 300 a link in all, 100 a link an
// hour, 120 a day from one address, and a link stops after 30 days. A person is a random id their browser keeps, so a
// room of people on one Wi-Fi is not one person; the address is the backstop, kept only as a hash that changes each day.
// Where the server cannot tell an address (null), the tries at a link are counted for everyone who holds it.
//
// A link is its maker's: once they can no longer edit the slate (they left the team, their right was taken away) it is
// stopped for good at the next look at it, by a visitor or an editor. Another editor makes a new one.
//
// Report: anyone with the link can report it, and its editors see how many did. Three people's reports stop it until an
// editor of the slate starts it again. A browser's id is whatever it sends, so for stopping a link a person is a new id at
// a new address: one address counts once, and so do all callers whose address the server cannot tell. The address is
// kept as a hash that only this link has, and goes with the link.
// Removing a photo deletes its file from the store at once. A photo put on the slate belongs to the slate from then on:
// its file goes when its note does (server/common/upload-removal.mjs).
//
// Pure, with its stores given (scripts/photo-links.test.mjs); server/photos/meteor.js is the Meteor side.
import { PhotoRefused } from '../common/photo-clean.mjs'

export const PHOTO_LINKS_OFF = 'Adding photos through a link is not turned on on this server.'
export const PHOTO_LINK_LIMITS = Object.freeze({ perPersonDay: 30, perLink: 300, perLinkHour: 100, perAddressDay: 120, days: 30, reportsToStop: 3 })
export const REPORT_REASONS = Object.freeze(['not-mine', 'unkind', 'illegal', 'spam', 'other'])
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** The limits an operator set, each a whole number no higher than ten times ours; anything else is ours. */
export function photoLinkLimits(settings) {
  const given = settings?.design?.photoLinks ?? {}
  return Object.fromEntries(Object.entries(PHOTO_LINK_LIMITS).map(([key, own]) => [key, Number.isInteger(given[key]) && given[key] > 0 && given[key] <= own * 10 ? given[key] : own]))
}

export class PhotoLinkError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'PhotoLinkError'
    this.status = status
    this.code = code
  }
}

export const isLinkToken = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(value)
const VISITOR = /^[A-Za-z0-9_-]{16,64}$/
const gone = () => new PhotoLinkError(404, 'link_closed', 'This link is not taking photos any more. Ask the person who sent it for a new one.')

/**
 * links, photos, counts: stores (see meteor.js for each method). files: { clean, store, remove(key), letGo(key) }. token(), id(): new names.
 * photos.remove(ids) → how many it removed.
 * keyed(text) → a hash with the server's own secret. slateLives(slateId): whether the slate is there (not in the trash).
 * mayEdit(userId, slateId): whether this person may edit that slate now; one that fails stops nothing and lets nobody in.
 */
export function createPhotoLinks({ links, photos, counts, files, token, id, keyed, slateLives = async () => true, mayEdit = async () => true, limits = PHOTO_LINK_LIMITS, now = Date.now, log = () => {} }) {
  const hash = async (...parts) => keyed(parts.join('\n'))
  const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
  const open = (link) => Boolean(link && !link.stoppedAt && link.endsAt.getTime() > now())

  // Open, and its maker may still edit the slate; if not, it stops here, with { stoppedAt, stoppedBy } on what was read.
  async function stillOpen(link) {
    if (!open(link)) return false
    if (await mayEdit(link.userId, link.slateId)) return true
    const stop = { at: new Date(now()), by: 'access' }
    await links.stop(link._id, stop)
    Object.assign(link, { stoppedAt: stop.at, stoppedBy: stop.by })
    return false
  }
  async function firstOpen(all) {
    for (const link of all) if (await stillOpen(link)) return link
    return null
  }

  const publicLink = (link) => ({ token: link._id, on: open(link), createdAt: link.createdAt, endsAt: link.endsAt, added: link.added, most: limits.perLink, reports: link.reports?.length ?? 0, ...(link.stoppedAt && { stoppedAt: link.stoppedAt, stoppedBy: link.stoppedBy }) })
  const publicPhoto = (photo) => ({ id: photo._id, url: photo.url, width: photo.width, height: photo.height, addedAt: photo.createdAt, ...(photo.from && { from: photo.from }) })

  // The open link a visitor holds. Every closed, stopped, ended or made-up one answers alike.
  async function openLink(value) {
    const link = isLinkToken(value) ? await links.get(value) : null
    if (!open(link) || !(await slateLives(link.slateId)) || !(await stillOpen(link))) throw gone()
    return link
  }

  // One more under each limit, or none of them: what was taken is given back when a later one refuses.
  async function take(rules) {
    const taken = []
    const back = () => Promise.all(taken.map((key) => counts.add(key, -1).catch(() => {})))
    for (const { key, most, until, words, spent = false } of rules) {
      const n = await counts.add(key, 1, until)
      if (!spent) taken.push(key)
      if (n > most) {
        await back()
        throw new PhotoLinkError(429, 'rate_limited', words)
      }
    }
    return back
  }

  // A photo goes, and its file with it: at once, unless a note, a suggestion or a copy shows it by now (files.letGo). Its
  // row first: while it is there the file still has a name.
  async function letGo(photo) {
    const gone = await photos.remove([photo._id])
    await files.letGo(photo.key)
    return gone
  }

  async function forgetLink(link) {
    for (const photo of await photos.ofLink(link._id)) await letGo(photo).catch(() => {})
    await links.remove(link._id)
  }

  return {
    limits,

    /** The slate's link: the open one, or a new one (a stopped or ended one is never opened again under its old address). */
    async start({ slateId, userId }) {
      const held = await firstOpen(await links.ofSlate(slateId))
      if (held) return publicLink(held)
      const at = now()
      const link = { _id: token(), slateId, userId, createdAt: new Date(at), endsAt: new Date(at + limits.days * DAY), added: 0, reports: [] }
      await links.insert(link)
      return publicLink(link)
    },

    /** No more photos through it. The photos already waiting stay for the slate's editors. */
    async stop({ slateId, by = 'person' }) {
      const held = (await links.ofSlate(slateId)).filter(open)
      for (const link of held) await links.stop(link._id, { at: new Date(now()), by })
      return held.length > 0
    },

    /** What an editor of the slate sees: its newest link and the photos waiting. */
    async forSlate(slateId) {
      const [all, waiting] = await Promise.all([links.ofSlate(slateId), photos.ofSlate(slateId)])
      const newest = await firstOpen(all) ?? all[0] ?? null
      return { link: newest && publicLink(newest), photos: waiting.map(publicPhoto) }
    },

    /** The photos of the slate with these ids, as they wait (an unknown id, or another slate's, is left out). */
    async pick({ slateId, ids }) {
      const wanted = new Set(ids)
      return (await photos.ofSlate(slateId)).filter((photo) => wanted.has(photo._id))
    },

    /** They are on the slate now, which names their files: the waiting copies of the names go, the files stay. */
    placed: (ids) => photos.remove(ids),

    /** Taken away by an editor: the names and the stored files, at once. → how many. */
    async remove({ slateId, ids }) {
      const wanted = new Set(ids)
      const chosen = (await photos.ofSlate(slateId)).filter((photo) => wanted.has(photo._id))
      for (const photo of chosen) await letGo(photo)
      return chosen.length
    },

    /** What the page shows a visitor: which slate asked, and how much room there is. Nothing else of the slate. */
    async visit(value) {
      const link = await openLink(value)
      return { slateId: link.slateId, left: Math.max(0, limits.perLink - link.added), aDay: limits.perPersonDay }
    },

    /** One photo from a visitor. → { id, key: what takes it back, width, height }. */
    async add(value, { bytes, visitor, address, from }) {
      const link = await openLink(value)
      if (!VISITOR.test(String(visitor ?? ''))) throw new PhotoLinkError(400, 'invalid_request', 'Open the link again and retry.')
      const at = now()
      const day = dayOf(at)
      const tomorrow = new Date(at + 2 * DAY)
      const person = await hash('visitor', link._id, visitor)
      const giveBack = await take([
        { key: `v:${await hash(day, person)}`, most: limits.perPersonDay, until: tomorrow, words: `You have added ${limits.perPersonDay} photos today. Come back tomorrow for more.` },
        // every try counts here, a refused file's too: reading a photo is work, whoever sends it
        address ? { key: `t:${await hash(day, address)}`, most: limits.perAddressDay * 3, until: tomorrow, spent: true, words: 'Too many photos from this connection today. Try again tomorrow.' }
          : { key: `t:${link._id}:${Math.floor(at / HOUR)}`, most: limits.perLinkHour * 3, until: new Date(at + 2 * HOUR), spent: true, words: 'Many photos are arriving right now. Try again in an hour.' },
        ...(address ? [{ key: `a:${await hash(day, address)}`, most: limits.perAddressDay, until: tomorrow, words: 'Too many photos from this connection today. Try again tomorrow.' }] : []),
        { key: `h:${link._id}:${Math.floor(at / HOUR)}`, most: limits.perLinkHour, until: new Date(at + 2 * HOUR), words: 'Many photos are arriving right now. Try again in an hour.' },
      ])
      let reserved = false
      let key = null
      try {
        const cleaned = await files.clean(bytes, { who: `link:${link._id}` })
        reserved = await links.reserve(link._id, limits.perLink)
        if (!reserved) throw new PhotoLinkError(429, 'link_full', `This link has its ${limits.perLink} photos. Ask the person who sent it for a new one.`)
        const stored = await files.store({ userId: link.userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext })
        key = stored.key
        const back = token()
        const photo = { _id: id(), linkId: link._id, slateId: link.slateId, key, url: stored.url, width: cleaned.width, height: cleaned.height, back: await hash('back', back), person, createdAt: new Date(at), ...(nameOf(from) && { from: nameOf(from) }) }
        await photos.insert(photo)
        return { id: photo._id, key: back, width: photo.width, height: photo.height }
      } catch (error) {
        await giveBack()
        if (reserved) await links.release(link._id).catch(() => {})
        // nothing names a photo that was not kept
        if (key) await files.remove(key).catch(() => {})
        if (error instanceof PhotoRefused) throw new PhotoLinkError(error.status, error.code, error.message)
        throw error
      }
    },

    /** A visitor takes back a photo they added, while it still waits: the file goes at once. */
    async takeBack(value, { photoId, key }) {
      const link = isLinkToken(value) ? await links.get(value) : null
      const photo = link && (await photos.get(String(photoId ?? '')))
      if (!photo || photo.linkId !== link._id || photo.back !== await hash('back', String(key ?? ''))) throw new PhotoLinkError(404, 'not_found', 'That photo is no longer waiting, so it cannot be taken back here. Ask the person who sent the link.')
      // pressed twice, or from two tabs: the link's room comes back once
      if (await letGo(photo)) await links.release(link._id)
    },

    /** Someone says the link is misused. Once a person, and once an address, counts; enough of them stop it. */
    async report(value, { visitor, address = null, reason }) {
      const link = await openLink(value)
      if (!VISITOR.test(String(visitor ?? ''))) throw new PhotoLinkError(400, 'invalid_request', 'Open the link again and retry.')
      const why = REPORT_REASONS.includes(reason) ? reason : 'other'
      const { reports, counted } = await links.report(link._id, { person: await hash('visitor', link._id, visitor), place: await hash('place', link._id, address ?? ''), why, at: new Date(now()) })
      if (!counted) return
      // The operator's log names the link by a hash: the log is not a way in.
      log('reported', { link: await hash('log', link._id), reports, why })
      if (reports >= limits.reportsToStop) await links.stop(link._id, { at: new Date(now()), by: 'reports' })
    },

    /** The slate or the account is gone: its links, the waiting photos and their files. */
    async forget({ slateIds = [], userId = null }) {
      const all = await links.of({ slateIds, userId })
      for (const link of all) await forgetLink(link)
      return all.length
    },

    /** Daily: a link that ended a month ago goes, with whatever nobody put on the slate. */
    async sweep() {
      const old = await links.endedBefore(new Date(now() - 30 * DAY))
      for (const link of old) await forgetLink(link)
      return old.length
    },
  }
}

// The first name someone may leave with their photos: one short line of plain text.
function nameOf(value) {
  // eslint-disable-next-line no-control-regex
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  return text || null
}
