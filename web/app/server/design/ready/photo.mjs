// Somebody or an animal missing, a thing found, a room for sale, a memorial: the photo is what such a page has to say, and no drawing of
// ours can stand for it. Where a layout has its picture, a quiet place says "Add a photo". On any other page the drawing stays until they
// put a photo of their own there. Whose photo it is stands in the place only when the request puts a name right behind "Missing". Pure.
//
//   photoSaysIt(design)              whether the photo is the message
//   someoneMissing(design)           whether it is a person who is missing (photo-place.mjs reads the animals and the things)
//   placeSays(design, lang)          "Add a photo of Leo Park", "Add a photo"
//   withPlace(notes, says, c, page)  the notes of a filled page with that place
import { contrast, fromHsl, hslOf } from '../color.mjs'
import { aboutOne } from '../photo-place.mjs'

const GONE = '(?:[Mm]issing|MISSING|[Vv]ermisst|VERMISST|[Dd]esaparecid[oa]|DESAPARECID[OA]|[Dd]isparue?|DISPARUE?)'
// "Missing: Leo Park", "a flyer for our missing friend", "my son is missing". "The Missing Links" is a band, and a play has tickets
const FIRST = new RegExp(`(?:^|[.!\\n:]\\s*|(?<!\\p{L})(?:[Ff]or|[Oo]f|[Aa]bout) |(?<!\\p{L})(?:[Oo]ur|[Mm]y|[Aa]|[Tt]he) (?=\\p{Ll}))${GONE}(?!\\p{L})(?! (?:you|out)(?!\\p{L}))`, 'u'), GOES = /(?<!\p{L})(?:is|has been|went|goes) missing(?!\p{L})/iu
const STAGE = /(?<!\p{L})(?:band|concert|gig|play|musical|theat(?:er|re)|movie|film|show|tickets?|benefit)(?!\p{L})/iu
/** Whether somebody is missing. */
export const someoneMissing = (design) => { const words = String(design.words ?? ''); return !design.noPictures && (FIRST.test(words) || GOES.test(words)) && !STAGE.test(words) }
/** Whether something is looked for or was found: nobody comes to that, and no day, hour or place is asked for. */
export const isSought = (design) => someoneMissing(design) || (aboutOne(design) && /(?<!\p{L})(?:lost|missing|found|stolen|perdid[oa]|vermisst|entlaufen|perdue?)(?!\p{L})/iu.test(String(design.words ?? '')))
export const photoSaysIt = (design) => aboutOne(design) || someoneMissing(design)

const NAME = new RegExp(`${GONE}\\s*[:,!-]?\\s+(\\p{Lu}\\p{Ll}[\\p{L}'’-]*(?: \\p{Lu}\\p{Ll}[\\p{L}'’-]*)*)(?=\\s*[,.;\\n(]|\\s*$)`, 'u'), NOBODY = /^(?:person|child|man|woman|boy|girl|teen\p{L}*|student|since|from|on|last|please|help|have|in)(?!\p{L})/iu
/** The name right behind "Missing", or null: never what sort of being or thing it is ("Missing Cat"). */
export const photoOf = (design) => { const name = NAME.exec(String(design.words ?? ''))?.[1]; return name && !NOBODY.test(name) && !aboutOne({ words: `missing ${name}` }) ? name : null }
const ADD = { en: ['Add a photo', 'Add a photo of'], es: ['Añade una foto', 'Añade una foto de'], pt: ['Adicione uma foto', 'Adicione uma foto de'], fr: ['Ajoutez une photo', 'Ajoutez une photo de'], de: ['Foto hinzufügen', 'Foto hinzufügen:'] }
export const placeSays = (design, lang) => { const [bare, of] = ADD[lang] ?? ADD.en, name = photoOf(design); return name ? `${of} ${name}` : bare }

export function withPlace(notes, says, c, page) {
  if (!says) return notes
  const { h, s, l } = hslOf(c.color.paper), tone = fromHsl(l > 0.8 ? { h, s: Math.min(s, 0.35), l: l - 0.12 } : l > 0.5 ? { h, s: s * 0.8, l: 0.87 } : { h, s: Math.min(s, 0.35), l: l + 0.16 })
  const ink = contrast('#1c1c1c', tone) > contrast('#ffffff', tone) ? '#1c1c1c' : '#ffffff', family = (c.type.line ?? c.type.fact ?? c.type.small ?? Object.values(c.type)[0]).family
  return notes.map((n) => (n.slot !== 'picture' ? n : { id: n.id, part: 'Photo', slot: 'picture', x: n.x, y: n.y, w: n.w, h: n.h, text: says,
    style: { backgroundColor: tone, foregroundColor: ink, fontFamily: family, fontWeight: 600, fontSize: Math.round(Math.max(12, Math.min(n.w / 13, n.h / 5, Math.sqrt(page.width * page.height) * 0.036))), textXAlign: 'middle', textYAlign: 'middle' } }))
}
