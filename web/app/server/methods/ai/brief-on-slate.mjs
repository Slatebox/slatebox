// The agent that draws a new slate is handed a brief another agent wrote: what goes on it, and how it should look. Some answers put
// the brief itself on the slate ("Browser - far left entry point. Font: IBM Plex Mono. Color: light tint of blue", TEST, 2026-12-30).
// Such a note is no drawing: it is asked for once more, and left out when it comes again (processConversation.js). It is known by what
// it speaks of, not by copied words: answers say the brief in words of their own, and a brief holds good words for the slate too. Pure.

/** What directions for a drawing speak of, in the languages briefs come in. One of them alone is ordinary in a note. */
const DIRECTIONS = [
  /\b(fonts?|typefaces?|typography|schriftart\w*|typografie|fuentes?|tipograf\w+|polices?|typographie|fontes?)\b/iu,
  /\b(colou?rs?|colou?r-coded|tints?|palette|hues?|saturation|farb\w+|paleta|colores?|tonos?|couleurs?|teintes?|cores|colori)\b|#[0-9a-f]{6}\b/iu,
  /\b(icons?|iconos?|icônes?|ícones?|icone|piktogramm\w*)(?![\p{L}])/iu,
  /\b(arrows?|connectors?|flechas?|pfeile?|flèches?|setas?|frecce)\b/iu,
  /\b(far (left|right)|left[- ]to[- ]right|top[- ]to[- ]bottom|(at|on|in|to|place\w*|below) (the )?(far )?(left|right|cent(er|re)|top|bottom|side)|clockwise|side by side|von links nach rechts|de izquierda a derecha|parte (inferior|superior|trasera)|de gauche à droite|da esquerda)\b/iu,
  /\b(spacing|clutter\w*|white ?space|high contrast|legible|readable|aligned|visual hierarchy|overlapping|espaciad\w+|abstand|übersichtlich|contraste)\b/iu,
  /\b(label(l?ed)?|labels|captions?|legend|annotat\w+|beschrift\w+|etiquetas?|leyenda|étiquettes?|légende|rótulos?)\b/iu,
  /\b(diagram|layout|flow ?chart|rounded|rectangles?|cylinder|triangle|circular|swimlanes?|background|diagramm|esquema|fondo|hintergrund)\b/iu,
]
/** A slate that is itself about how something looks: such words are its subject, and nothing is held against them. */
const ABOUT_LOOKS = /design|gestaltung|diseñ|\bbrand|\bmarke\b|\bmarca|\blogo|typogra|tipogra|\bfonts?\b|\bstyle|\blayout|wireframe|mock-?up|\b(ui|ux)\b|web ?(site|page)|poster|flyer|slides?\b|presentation|packag/iu
/** Fewer words than this are a note, whatever they speak of. 1,398 notes of real answers: 26 with three kinds of direction, all of them the brief. */
const WORDS = 12, KINDS = 3

const kindsIn = (text) => DIRECTIONS.map((kind, i) => (kind.test(text) ? i : -1)).filter((i) => i >= 0)
/** How many kinds of direction a note speaks of that the person did not speak of. */
export function directionsIn(text, asked = '') {
  if (typeof text !== 'string' || text.trim().split(/\s+/).length < WORDS) return 0
  const own = new Set(kindsIn(asked))
  return kindsIn(text.replace(/<[^>]*>/g, ' ')).filter((kind) => !own.has(kind)).length
}

/**
 * The notes and categories of an answer that hold the brief: one that speaks of three such things, or three that speak of two; then
 * every one that speaks of two.
 * asked: the person's own words. Not a text: nobody can tell theirs from the agent's, and nothing is held against the answer.
 */
export function briefNotes(args, { asked } = {}) {
  if (typeof asked !== 'string' || ABOUT_LOOKS.test(asked)) return []
  const all = ['categories', 'notes'].flatMap((prop) => (Array.isArray(args?.[prop]) ? args[prop] : [])).filter((one) => one && !asked.includes(one.description))
    .map((one) => ({ one, kinds: directionsIn(one.description, asked) }))
  const some = all.filter(({ kinds }) => kinds >= KINDS - 1)
  return some.length >= KINDS || some.some(({ kinds }) => kinds >= KINDS) ? some.map(({ one }) => one) : []
}

/** The answer without them; what hung on one hangs on what that one hung on. Changes the answer it is given. */
export function withoutBriefNotes(args, gone) {
  const plain = (id) => String(id).replace(/^(note_|category_)/, ''), over = new Map(gone.map((one) => [plain(one.id), one.parentCategoryIds ?? []]))
  const above = (id, seen = []) => (!over.has(plain(id)) ? [id] : seen.includes(plain(id)) ? [] : over.get(plain(id)).flatMap((next) => above(next, [...seen, plain(id)])))
  for (const prop of ['categories', 'notes']) {
    if (!Array.isArray(args[prop])) continue
    args[prop] = args[prop].filter((one) => !gone.includes(one))
    for (const one of args[prop]) if (Array.isArray(one?.parentCategoryIds)) one.parentCategoryIds = [...new Set(one.parentCategoryIds.flatMap((id) => above(id)))]
  }
  return args
}
