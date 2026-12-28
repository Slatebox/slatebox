// Pages with a place for a photo of theirs. A design about one particular real thing or being (a lost cat, a house for sale, a
// memorial, a missing bike) begins with a large empty place for its photo: a drawing would be of some other cat. So does a
// page they asked a photo's place on. The place is a note of the page like any other (slot 'picture'), its words say what
// goes there until a photo does, and the words of the design are set in the room beside it. Pure.
import { contrast, fromHsl, hslOf } from './color.mjs'
import { safeOf } from './idea.mjs'
import { otherColors } from './shapes.mjs'

const THING = '(?:cats?|kittens?|dogs?|pupp(?:y|ies)|pets?|birds?|parrots?|parakeets?|cockatiels?|rabbits?|bunn(?:y|ies)|ferrets?|tortoises?|turtles?|horses?|hamsters?|bikes?|bicycles?|e-?bikes?|scooters?|skateboards?|wallets?|purses?|handbags?|backpacks?|bags?|suitcases?|rings?|necklaces?|bracelets?|earrings?|watch(?:es)?|keys|phones?|laptops?|tablets?|cameras?|glasses|teddy(?: bear)?|stuffed animals?|dolls?|violins?|guitars?|cars?|trucks?|vans?|motorcycles?|kayaks?|tabby|husky|labrador|terrier|poodle|beagle|shepherd|collie|retriever|corgi|chihuahua|siamese|calico)'
const FOR_SALE = '(?:houses?|homes?|apartments?|flats?|condos?|townhouses?|cabins?|cottages?|bungalows?|studios?|lofts?|rooms?|garages?|cars?|trucks?|vans?|campers?|rvs?|trailers?|boats?|kayaks?|canoes?|motorcycles?|motorbikes?|mopeds?|bikes?|bicycles?|e-?bikes?|scooters?|sofas?|couch(?:es)?|dressers?|pianos?|guitars?|violins?|tractors?|puppies|kittens|horses?)'
// one more word between the two: read whole, up to its last letter, and only what is looked for may begin behind its hyphen ("push-bike")
const word = (letters, sought) => `[${letters}]+(?:-+[${letters}]+)*(?![${letters}]|-+(?!${sought}\\b)[${letters}])`
const ONE = [
  new RegExp(`\\b(?:lost|missing|stolen|found)\\b(?:[\\s:,!-]+${word("\\p{L}'’", THING)}){0,4}?[\\s:,!-]+${THING}\\b`, 'iu'),
  new RegExp(`\\b(?:my|our|the|a)\\s+(?:[\\p{L}'’-]+\\s+){0,3}${THING}\\s+(?:is|was|has been|went|got|ran)\\s+(?:lost|missing|stolen|away|found)\\b`, 'iu'),
  /\b(?:have you seen (?:him|her|me|this|my|our)|last seen (?:near|on|at|in|by|around)|answers? to (?:the name )?\p{L}+)\b/iu,
  new RegExp(`\\b${FOR_SALE}\\b(?:[\\s,:-]+${word("\\p{L}\\d'’", 'for (?:sale|rent|lease)')}){0,5}?[\\s,:-]+for (?:sale|rent|lease)\\b`, 'iu'),
  new RegExp(`\\bfor (?:sale|rent|lease)\\b(?:[\\s:,!-]+${word("\\p{L}\\d'’", FOR_SALE)}){0,5}?[\\s:,!-]+${FOR_SALE}\\b`, 'iu'),
  new RegExp(`\\b(?:selling|renting(?: out)?|to sell|to rent(?: out)?) (?:my|our|his|her|their|a|an|the)\\s+(?:[\\p{L}\\d'’-]+\\s+){0,4}?${FOR_SALE}\\b`, 'iu'),
  /\b(?:just listed|new listing|\d+\s*(?:bed(?:room)?s?|br)\b[^.\n]{0,40}\b(?:bath(?:room)?s?|ba)\b)/i,
  /\b(?:in (?:loving )?memory of|celebration of life|memorial (?:service|card|poster|flyer|program|gathering|mass)|funeral|obituary|rest in peace|in memoriam|(?:a )?memorial (?:for|to) (?!(?:the|all|those|victims|fallen|veterans)\b)\p{L}+)\b/iu,
  /\b(?:up for adoption|adopt (?:me|him|her|this)|needs? a (?:new |loving |forever )*home|rehoming)\b/i,
  /\b(?:perdid[oa]|se busca|extraviad[oa])\b[^.\n]{0,40}\b(?:gat[oa]|perr[oa]|mascota|bicicleta|cartera)\b|\b(?:gat[oa]|perr[oa]|mascota|bicicleta|cartera)\b[^.\n]{0,30}\b(?:perdid[oa]|robad[oa]|extraviad[oa])\b|\bse (?:vende|alquila|renta)\b|\ben memoria de\b/i,
]
// about such things and not about one of them
const NOT_ONE = /\b(?:lost (?:and|&|n) found|found (?:footage|objects?)|(?:bike|car|house|home|phone|pet|dog) (?:repair|wash|cleaning|sitting|walking|shop|show|insurance|insulation)|lost (?:&|and) (?:lonely|lore)|memorial (?:day|park|hall|hospital|library|stadium|bridge))\b/i
// a band, a concert or a play may be called after a lost thing: "my band the lost dogs", "lost cat fundraiser concert"
const EVENT = /\b(?:band|concert|tribute|gig|fund-?raiser|benefit|album|tour|play|musical|movie|film|screening|karaoke|dj|live (?:music|at)|open mic|book club|exhibition|comedy)\b/i, GONE = /\b(?:last seen|reward|answers? to|went missing|have you seen|ran away|if (?:you )?(?:see|found|seen)|(?:is|are) (?:missing|lost))\b/i
const LOST = /\b(?:lost|missing|stolen|found)\b/i, LASTING = ONE.slice(3)

const PHOTO = /\b(?:photo(?:graph)?|headshot|foto|selfie|picture|pic|portrait|image|snapshot)\b/i
const PHOTOS = /\b(?:photos|photographs|headshots|fotos|selfies|pictures|pics|portraits|images|before and after)\b/i
/** Whether it is about one real thing or being that a drawing can't stand for. */
export const aboutOne = (design) => !design.noPictures && (EVENT.test(design.words) && LOST.test(design.words) && !GONE.test(design.words) ? LASTING : ONE).some((each) => each.test(design.words)) && !(NOT_ONE.test(design.words) && !/\b(?:lost|missing|stolen) (?:cat|dog|pet|bike)\b/i.test(design.words))
/** Whether the one photo they speak of has a place the steps can leave: several of them are laid out the older way. */
export const onePhoto = (design) => PHOTO.test(design.words) && !PHOTOS.test(design.words)

const SAID = [
  [/\b(?:se busca|se vende|perdid[oa]|en memoria|cumpleaños|nuestr[oa]|para|gracias)\b/i, 'Pon tu foto aquí'], [/\b(?:perdu|vendre|mémoire|notre|pour|anniversaire|merci)\b/i, 'Mettez votre photo ici'],
  [/\b(?:vermisst|verkaufen|gedenken|unsere?|für|geburtstag|danke)\b/i, 'Hier kommt dein Foto hin'], [/\b(?:procura-se|vende-se|memória|nossa?|obrigad[oa]|aniversário)\b/i, 'Coloque sua foto aqui'],
]
/** What stands in the place until a photo does. */
export const placeWords = (design) => SAID.find(([is]) => is.test(design.words))?.[1] ?? 'Put your photo here'

/** Where the place stands, the n-th way: { name: what the design is called by, box: hundredths of the page, zone: what is left for the words, as margins }. */
function room(design, n, many, answers) {
  // (where there is a number to call, the photo leaves it the room to be read from across the street)
  const safe = safeOf(design), wide = design.page.width / design.page.height, share = many ? 38 : answers ? 47 : 54
  const beside = (left) => { const w = wide > 2.2 ? 30 : many ? 40 : 46; return { name: `Photo on the ${left ? 'left' : 'right'}`, box: { left: left ? 0 : 100 - w, top: 0, width: w, height: 100 }, zone: { ...safe, [left ? 'left' : 'right']: w + 3 } } }
  if (wide > 1.15) return beside(n % 2 === 1)
  // a story's foot is under the phone's own buttons: a photo may be there, words may not
  const foot = design.id === 'story' ? 22 : safe.bottom, on = { name: 'Photo on top', box: { left: 0, top: 0, width: 100, height: design.id === 'story' ? 46 : share }, zone: { ...safe, top: (design.id === 'story' ? 46 : share) + 4, bottom: foot } }
  const under = { name: 'Photo below', box: { left: 0, top: 100 - share, width: 100, height: share }, zone: { ...safe, bottom: share + 4 } }
  // the third: within the page's margins, the words above it
  const high = many ? 34 : answers ? 41 : 46, within = { name: 'Photo in a frame', box: { left: safe.left, top: 100 - high - safe.top, width: 100 - safe.left - safe.right, height: high }, zone: { ...safe, bottom: high + safe.top + 4 } }
  return [on, under, design.id === 'story' ? on : within][n % 3]
}

/**
 * The ideas with a place for their photo, in the colors and the type of the ones the model had. For a page about one real
 * thing: the place, then type alone, then the place another way; when they asked for the place, it is on all of them.
 */
export function photoIdeas(ideas, design, words, { count = 3, asked = false } = {}) {
  const many = words.length > 5 || words.some(({ text }) => text.length > 60) || words.reduce((sum, { text }) => sum + text.length, 0) > 170
  const type = ideas.find((idea) => idea.move === 'type') ?? ideas[0], others = ideas.filter((idea) => idea !== type), pages = []
  const place = (from, n) => {
    const at = room(design, n, many, words.some(({ answer }) => answer)), colors = otherColors(from.colors, pages)
    pages.push(colors.page)
    return { ...from, move: 'type', idea: 'A large place for their own photo, and the words beside it.', picture: '', touch: '', empty: '', places: new Map(), colors, zone: at.zone, photo: { ...at.box, name: at.name, says: placeWords(design) } }
  }
  if (count === 1) return [place(type, 0)]
  const first = place(others[0] ?? type, 0)
  if (!asked) pages.push(type.colors.page)
  return [first, asked ? place(type, 1) : type, place(others[1] ?? others[0] ?? type, asked ? 2 : 1)].slice(0, count)
}

/** The place as a note: a quiet shade of the page's color, and words that say what goes there. */
export function photoNote(photo, colors, design, id, more = {}) {
  const { width: W, height: H } = design.page, side = (hundredths, all) => Math.round((hundredths / 100) * all)
  const [x, y] = [side(photo.left, W), side(photo.top, H)], [width, height] = [side(photo.left + photo.width, W) - x, side(photo.top + photo.height, H) - y]
  const { h, s, l } = hslOf(colors.page), tone = fromHsl(l > 0.8 ? { h, s: Math.min(s, 0.35), l: l - 0.14 } : l > 0.5 ? { h, s: s * 0.8, l: 0.87 } : { h, s: Math.min(s, 0.35), l: l + 0.16 })
  const ink = contrast('#1c1c1c', tone) > contrast('#ffffff', tone) ? '#1c1c1c' : '#ffffff'
  return { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: photo.says, x, y, width, height,
    style: { backgroundColor: tone, borderWidth: 0, foregroundColor: ink, fontFamily: 'Inter', fontWeight: 500, fontSize: Math.round(Math.max(11, Math.min(width / 15, height / 7, Math.sqrt(W * H) * 0.034))), textXAlign: 'middle', textYAlign: 'middle', role: 'art', ...more } }
}
