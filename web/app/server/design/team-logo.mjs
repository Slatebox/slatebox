// The logo in a team's brand kit, for the design of somebody who asked for "our logo" in words: read here, with the right of whoever asks
// and never by their page. It is their own team's logo (the square one, else the wide one) and nobody else's; a guest has none, a student none (nor
// whoever is in the team by a class alone), and a class slate gets none. Nor does a slate of another team than the one they are in: whoever is in two
// teams, or has a slate that somebody of another team shared with them, chooses the file, so no team's slate gets the other's logo by itself. A slate
// in no team goes with the person who owns it: their own takes the logo of the team they are in.
// They get a copy of it that is a photo of their own (server/photos/store.js), so a design keeps its logo when the kit gets another one, and an
// SVG is a picture every file made of the design can hold. Its see-through edges are cut off, and with it goes what it is painted in, so a page it
// would be lost on is known (imports/api/common/design/room.mjs); then it is asked for on a plate. Whatever does not work is no logo: they choose a file, as before. Pure: the
// accounts, the kit, the class rule, the files and the photo store are given (design/meteor.js).
import { Buffer } from 'node:buffer'
import { brandKitFrom } from '../../imports/api/common/brand-apply.mjs'
import { logoLook, plateOf } from '../../imports/api/common/design/logo-look.mjs'
import { seesTeamList } from '../common/slate-people.mjs'

/** The largest file a kit takes (server/sbImages.js), and the largest that is cleaned as it is: a larger one is drawn smaller first. */
export const LOGO_BYTES = 20 * 1024 * 1024, CLEANED_BYTES = 3 * 1024 * 1024
/** The longer side an SVG is drawn at, and a file that is too large. */
export const LONG = 1200
const isSvg = (bytes) => /^(?:<\?xml|<!--|<!doctype svg|<svg)/i.test(bytes.subarray(0, 200).toString('utf8').replace(/^\ufeff?\s*/, ''))

/** The painted part of a picture (logoLook's cut), and that on its plate when its colors are given: an SVG. */
export function cutOut({ bytes, type, width, height }, cut, inks = null) {
  const part = cut ?? { x: 0, y: 0, width: 1, height: 1 }, [w, h] = [Math.max(1, Math.round(part.width * width)), Math.max(1, Math.round(part.height * height))]
  const plate = inks ? plateOf({ width: w, height: h }, inks) : { width: w, height: h, pad: 0 }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${plate.width}" height="${plate.height}" viewBox="0 0 ${plate.width} ${plate.height}">${plate.fill ? `<rect width="${plate.width}" height="${plate.height}" rx="${plate.round}" fill="${plate.fill}"/>` : ''}<svg x="${plate.pad}" y="${plate.pad}" width="${w}" height="${h}" viewBox="${Math.round(part.x * width)} ${Math.round(part.y * height)} ${w} ${h}"><image width="${width}" height="${height}" href="data:${type};base64,${bytes.toString('base64')}"/></svg></svg>`
}

/**
 * deps: { loadUser(id), teamBrand(orgId), classCopy({ slateId }) → whether it is a class slate, read(url) → its bytes or null,
 *   draw(svg, { density, who }) → { png, width, height }, smaller(bytes, who) → its bytes, no longer than LONG on a side, look(bytes, who) → { data, width, height }: its pixels, small, photos (photoStore), warn }
 * → teamLogo({ userId, slateId, slate?, teamId?, plate }) → { name, url, width, height, inks, plate }, { otherTeam: true } where it is the slate that is another team's, or null. plate: on one, for a page it would be lost on.
 *   teamId: the team the page shows; in another team by now, they have none here. slate: { orgId, userId }, the team it is in, when it is in one, and its owner.
 *   inks: the colors it is painted in; none for one with a ground of its own, and left out when it could not be read (logo-look.mjs)
 */
export function createTeamLogo({ loadUser, teamBrand, classCopy, read, draw, smaller, look, photos, warn = console.warn }) {
  async function drawn(svg, who) {
    const first = await draw(svg, { density: 72, who }), long = Math.max(first.width, first.height)
    return long >= LONG || !(long > 0) ? first.png : (await draw(svg, { density: Math.min(2400, Math.round((72 * LONG) / long)), who })).png
  }
  /** The team a slate is of: the one it is in, else its owner's. */
  const teamOf = async ({ orgId, userId: owner } = {}, me) => orgId ?? (owner && owner !== me._id ? (await loadUser(owner))?.orgId : null) ?? null
  async function made({ userId, slateId, slate, teamId, plate }) {
    try {
      const user = userId && slateId ? await loadUser(userId) : null
      if (!user?.orgId || (teamId !== undefined && teamId !== user.orgId) || !seesTeamList(user, user.orgId) || await classCopy({ slateId })) return null
      const of = await teamOf(slate, { ...user, _id: userId })
      if (of && of !== user.orgId) return { otherTeam: true }
      const { logo } = brandKitFrom(await teamBrand(user.orgId))
      // (the hour's count first: past it no file is read)
      if (!logo || !photos.limit.take(userId)) return null
      const bytes = await read(logo.url)
      if (!bytes?.length || bytes.length > LOGO_BYTES) return null
      const clean = (one) => photos.cleanPicture(one, { who: userId })
      let cleaned = await clean(isSvg(bytes) ? Buffer.from(await drawn(bytes, userId)) : bytes.length > CLEANED_BYTES ? Buffer.from(await smaller(bytes, userId)) : bytes)
      const { cut, inks, nothing } = await look(cleaned.bytes, userId).then(logoLook).catch(() => ({}))
      if (nothing) return null
      if (cut || plate) cleaned = await clean(Buffer.from(await drawn(Buffer.from(cutOut(cleaned, cut, plate && (inks ?? []))), userId)))
      const { url } = await photos.store({ userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext })
      return { name: logo.name, url, width: cleaned.width, height: cleaned.height, ...(plate ? { plate: true } : inks && { inks }) }
    } catch (error) {
      warn('[design] the team\'s logo was not read:', error?.message)
      return null
    }
  }
  // One of a person's at a time: each holds a whole file.
  const last = new Map() // userId → the one that is at work
  return async function teamLogo({ userId, slateId, slate, teamId, plate = false } = {}) {
    const before = last.get(userId), now = (async () => { await before; return made({ userId, slateId, slate, teamId, plate }) })()
    last.set(userId, now)
    try { return await now } finally { if (last.get(userId) === now) last.delete(userId) }
  }
}
