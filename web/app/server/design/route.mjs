// Which designs are made step by step. The rest are drafted the way they were before (server/exec/design-draft.mjs):
// one design on one page, in letters the design fonts hold, is what the steps know how to make. Pure.
import { designEmpty } from './given.mjs'
import { hasLetters } from './layout.mjs'
import { PAIRS } from './pairs.mjs'
import { onePhoto } from './photo-place.mjs'
import { picturesIn } from './picture-of.mjs'

// one page that is really several: a name on each, a strip to tear off, copies to cut apart, two sides, a book. (Several kinds of
// one design are not: formats.mjs. Nor are a hundred flyers to print, or three versions to choose from, which is what they get anyway.)
const MANY = /\btear[- ]?offs?\b|\btabs?\b[^.\n]{0,30}\b(?:bottom|number|phone)\b|\b(?:bottom|number|phone)\b[^.\n]{0,30}\btabs?\b|\b(?:front and back|both sides|two[- ]sided|double[- ]sided|bi-?fold|tri-?fold|fold(?:ed|ing) (?:card|menu|program))\b|\b(?:[2-9]|two|three|four|five|six|seven|eight|nine|a (?:set|series|sheet|page) of|several)\s+(?:(?!to\b|for\b)[\w-]+\s+){0,2}(?:posts|stories|flyers|posters|invitations|invites|cards|badges|labels|tags|signs|tickets)\b|\b(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten|twelve|several)\s+(?:[\w-]+\s+){0,2}(?:pages|slides|photos|pictures)\b|\bcopies (?:(?:on|per|to) (?:a|an|each|one|every)|to cut)\b|\b(?:to cut (?:out|apart)|per (?:page|sheet))\b|\b(?:versions|options)\b[^.\n]{0,40}\b(?:one (?:for|in|with|saying)|each (?:for|in|with|saying))\b|\bnumbered (?:from )?\d+ (?:to|through|-)/i
// "name badges for our volunteers: Maya, Devon, Luis": one for each
const EACH = /\b(?:badges|name ?tags|place ?cards|labels|tags|tickets|certificates|cards|invites|invitations)\b[^:\n]{0,60}(?::|\bfor\b)\s*\p{Lu}[\p{L}'’-]+(?:\s*,\s*(?:and\s+)?\p{Lu}[\p{L}'’-]+){2,}/u

/**
 * They will put a photo of their own on it: its place is theirs to fill, one large one (photo-place.mjs). Several are laid out the
 * older way. A photo that is only what the piece is about (a photo book, a photo walk) is none.
 */
// ("a photo of a lighthouse" is none of theirs either: we draw it, picture-of.mjs)
const besidePictures = (words) => picturesIn(words).reduce((text, { from, to }) => text.slice(0, from) + ' '.repeat(to - from) + text.slice(to), String(words ?? ''))
export const wantsPhoto = (design) => !design.noPictures && asksPhoto(besidePictures(design.words))
const asksPhoto = (words) => (/\b(?:photo(?:graph)?s?|headshots?|fotos?|selfies?)\b(?!\s*(?:book|booth|walk|club|contest|competition|studio|shoot|exhibit\w*|show|album|id\b))/i.test(words)
  || /\b(?:pictures?|pics?|portrait) of (?:me|us|him|her|them|my|our|his|the)\b|\b(?:my|our|his|her|your) (?:\w+ )?(?:picture|pic|portrait)s?\b|\b(?:room|space|place|spot|frame) for (?:\w+ ){0,3}(?:picture|pic|portrait|image)s?\b/i.test(words))

/** Why a design is not made in steps, or null. design: designContext's. */
export function oldWay(design) {
  if (!design?.words?.trim() || design.words.length > 1200) return 'words'
  if (design.asked || MANY.test(design.words) || EACH.test(design.words)) return 'several'
  if (design.lines) return 'lines'
  if (wantsPhoto(design) && !onePhoto(design)) return 'photo'
  // nothing to put on it: the conversation asks
  if (designEmpty(design)) return 'empty'
  const shape = design.page.width / design.page.height
  if (!(shape >= 1 / 4 && shape <= 4)) return 'shape'
  // a script no design font holds is drawn by the canvas in a font of the person's own, which code can't measure
  if (/[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u.test(design.words)) return 'letters'
  const letters = design.words.replace(/[^\p{L}\p{N}]/gu, '')
  if (!PAIRS.some((pair) => hasLetters(pair.head, letters) && hasLetters(pair.body, letters))) return 'letters'
  return null
}
