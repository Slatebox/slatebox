// The logo in a team's brand kit, for the design of somebody who asked for "our logo" in words: read here, with the right of whoever asks
// and never by their page. It is their own team's square logo and nobody else's; a guest has none, a student none, and a class slate gets none.
// They get a copy of it that is a photo of their own (server/photos/store.js), so a design keeps its logo when the kit gets another one, and an
// SVG is a picture every file made of the design can hold. Whatever does not work is no logo: they choose a file, as before. Pure: the
// accounts, the kit, the class rule, the files and the photo store are given (design/meteor.js).
import { Buffer } from 'node:buffer'
import { brandKitFrom } from '../../imports/api/common/brand-apply.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

export const LOGO_BYTES = 8 * 1024 * 1024
/** The longer side an SVG is drawn at. */
const LONG = 1200
const isSvg = (bytes) => /^(?:<\?xml|<!--|<!doctype svg|<svg)/i.test(bytes.subarray(0, 200).toString('utf8').replace(/^\ufeff?\s*/, ''))

/**
 * deps: { loadUser(id), teamBrand(orgId), classCopy({ slateId }) → whether it is a class slate, read(url) → its bytes or null,
 *   draw(svg, { density, who }) → { png, width, height }, photos (photoStore), warn }
 * → teamLogo({ userId, slateId }) → { name, url, width, height }, or null
 */
export function createTeamLogo({ loadUser, teamBrand, classCopy, read, draw, photos, warn = console.warn }) {
  async function drawn(svg, who) {
    const first = await draw(svg, { density: 72, who }), long = Math.max(first.width, first.height)
    return long >= LONG || !(long > 0) ? first.png : (await draw(svg, { density: Math.min(2400, Math.round((72 * LONG) / long)), who })).png
  }
  return async function teamLogo({ userId, slateId } = {}) {
    try {
      const user = userId && slateId ? await loadUser(userId) : null
      if (!user?.orgId || user.isAnonymous || isStudentAccount(user) || await classCopy({ slateId })) return null
      const { logo } = brandKitFrom(await teamBrand(user.orgId))
      const bytes = logo && await read(logo.url)
      if (!bytes?.length || bytes.length > LOGO_BYTES || !photos.limit.take(userId)) return null
      const cleaned = await photos.cleanPicture(isSvg(bytes) ? Buffer.from(await drawn(bytes, userId)) : bytes, { who: userId })
      const { url } = await photos.store({ userId, bytes: cleaned.bytes, type: cleaned.type, ext: cleaned.ext })
      return { name: logo.name, url, width: cleaned.width, height: cleaned.height }
    } catch (error) {
      warn('[design] the team\'s logo was not read:', error?.message)
      return null
    }
  }
}
