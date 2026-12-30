// A new slate's drawing begins with a note holding its title (initAIConversation.js), and the agent is told so. Some answers still name the whole
// once more, as a branch everything else hangs on ("Web Shop" under "Web Shop Diagram", 3 of 5 drawings on TEST, 2026-12-30). That
// branch is left out, and what hung on it hangs on the title. A real part is never lost for it: the first step of a flow may well be
// named like the flow ("Refund request" in "Refund request flow"). Pure.
import { withoutBriefNotes } from './brief-on-slate.mjs'

const words = (text) => String(text ?? '').replace(/<[^>]*>/g, ' ').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
/** Words that say what sort of drawing the whole is: a part has none of them. */
const SORTS = new Set('diagram chart flowchart flow map mindmap overview workflow diagramm organigramm ablauf übersicht diagrama esquema flujo mapa organigrama flujograma schéma diagramme carte organigramme'.split(' ').flatMap((one) => words(one)))
/** Words that make no difference between two names. */
const SMALL = new Set('a an the of in for with and to how der die das ein eine einer eines des im und mit el la los las un una de del en y con le les une du des et three four five six parts steps stages teile teilen schritte schritten partes pasos'.split(' '))
const core = (list) => list.filter((word) => !SORTS.has(word) && !SMALL.has(word))
const plain = (id) => String(id).replace(/^(note_|category_)/, '')
const list = (args, prop) => (Array.isArray(args?.[prop]) ? args[prop].filter((one) => one && typeof one === 'object') : [])

/** The branches of an answer that only say the title again. */
export function secondTitles(args, title) {
  const whole = words(title), all = [...list(args, 'categories'), ...list(args, 'notes')], ids = new Set(all.map((one) => plain(one.id)))
  if (!whole.length) return []
  const parents = (one) => (Array.isArray(one.parentCategoryIds) ? one.parentCategoryIds : []).map(plain).filter((id) => ids.has(id) && id !== plain(one.id))
  const kids = (one) => all.filter((other) => parents(other).includes(plain(one.id)))
  const tops = all.filter((one) => !parents(one).length)
  const again = tops.filter((one) => {
    const own = words(one.description)
    if (!own.length) return false
    if (own.join(' ') === whole.join(' ')) return true
    const [mine, theirs] = [core(own), core(whole)], same = mine.length > 0 && mine.join(' ') === theirs.join(' ')
    // (beside other branches: only a long name with nothing on it, for a short one may be a part's)
    if (tops.length > 1) return same && mine.length > 2 && !kids(one).length
    const both = mine.filter((word) => theirs.includes(word)).length
    const sort = own.some((word) => SORTS.has(word)), union = new Set([...mine, ...theirs]).size
    if (sort ? both * 2 < union : both * 2 <= union) return false
    // the one branch there is, named nearly like the whole: a second title when all hangs on it side by side. Where a chain begins at it, it may
    // be the first step ("Map the value stream"), but for the title's own words called a chart
    const under = kids(one), on = under.filter((kid) => kids(kid).length)
    return (sort && same && mine.length > 1) || (under.length > 1 && on.length !== 1)
  })
  // (a drawing of nothing else is what was asked for)
  return again.length < all.length ? again : []
}

/** The answer without them. Changes the answer it is given. title: the words of the note that stands, if this drawing began with one. */
export const withoutSecondTitle = (args, title) => {
  const again = secondTitles(args, title)
  // (the agent may have hung it on nothing, or on a name that is not there: what is on it belongs to the title)
  for (const one of again) one.parentCategoryIds = ['main']
  return again.length ? withoutBriefNotes(args, again) : args
}
