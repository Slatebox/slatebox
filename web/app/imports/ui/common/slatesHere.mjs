// One or two letters typed in Search slates: too few for the server's index, which holds the starts of words from three
// letters (server/slate-search-fields.mjs). The slates already on the page are filtered at once instead, by name and
// description, so a short name ("Q4") or a Chinese or Japanese word finds its slate as it is typed. No Meteor.
const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
const fold = (text) => String(text ?? '').normalize('NFKC').toLocaleLowerCase()

/** The slates whose name or description has a word that starts with `words`, or holds it where words have no spaces. */
export function slatesHere(slates, words) {
  const find = fold(words).trim()
  if (!find) return slates
  const inside = SPACELESS.test(find)
  return slates.filter(({ options = {} }) => [options.name, options.description].some((text) => {
    const read = fold(text)
    return inside ? read.includes(find) : read.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(find)) || read.startsWith(find)
  }))
}

/** Said while only the slates on this page were looked through. Not "press Enter": asked for "te", the index has no "Team". */
export const hereNote = (total) => `Showing matches on this page. Type more letters to search all ${total} slates.`
