// Which of our drawings belongs on a design: the one an idea names, in any of five languages, then what the request itself is
// about. A thing they said they don't want is never one, nor a party's things on a page that remembers somebody. Pure.
import { THINGS } from './index.mjs'

export const fold = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const BY_NAME = new Map()
for (const { key, names } of Object.values(THINGS)) names.forEach((name, i) => { const known = fold(name); if (!BY_NAME.has(known) || (i === 0 && !BY_NAME.get(known).first)) BY_NAME.set(known, { key, first: i === 0 }) })
const LONGEST = 4
/** What a name of several words begins with. */
const STARTS = new Set([...BY_NAME.keys()].filter((name) => name.includes(' ')).map((name) => name.split(' ')[0]))
/** The word itself, or one fewer ending: "tacos", "boxes", "lanternes", "Kerzen". */
const singles = (word) => [word, ...(word.length > 3 ? [word.replace(/s$/, ''), word.replace(/(?:es|en|er|se)$/, ''), word.replace(/ies$/, 'y'), word.replace(/[nx]$/, '')] : [])]

// Words that are only a place, an address or a way to say something ("text or phone", "at our house", "Tag" and "die" in German)
// say nothing about what a page is of. In the name of a drawing they still count.
const WEAK = new Set(['the', 'te', 'cha', 'la', 'tag', 'die', 'pain', 'course', 'ave', 'aves', 'watch', 'search', 'home', 'house', 'casa', 'haus', 'maison', 'auto', 'chat', 'mer', 'mar', 'sac', 'micro', 'clap', 'pion', 'rad', 'brief', 'sol', 'eis', 'ente', 'hut', 'key', 'keys', 'box', 'pin', 'space', 'world', 'welt', 'mundo', 'monde', 'letter', 'mail', 'window', 'door', 'porte', 'puerta', 'phone', 'telefono', 'telefone', 'handy', 'celular', 'movil', 'star', 'king', 'queen', 'park', 'church', 'parish', 'chapel', 'parroquia', 'iglesia', 'igreja', 'eglise', 'kirche', 'cap', 'race', 'die', 'baby', 'love', 'fire', 'tea', 'bol', 'tasse', 'table', 'watch', 'coach', 'cook', 'trip', 'author', 'idea', 'ideas', 'letter', 'campo', 'copa', 'die', 'ring', 'bague', 'tur', 'porta', 'jeux', 'auf', 'mais', 'hogar', 'pack', 'oak', 'arbor', 'orchard', 'glove', 'harbor', 'harbour', 'storage', 'pool', 'sea', 'ocean', 'sky', 'garden', 'jardin', 'farm', 'hill', 'site', 'games', 'laurel', 'pine', 'robin', 'code', 'bauer', 'marguerite', 'vela', 'ola', 'camp', 'art', 'hours', 'art', 'flat', 'mond', 'berg', 'tours', 'chef', 'lecture', 'juice', 'program', 'website', 'inventory', 'ete', 'fete', 'mur', 'grocery', 'orange', 'leaves', 'leaf', 'first aid', 'art', 'wall', 'rose'])
// What says only the time of year or that there is a party: used when nothing else is known.
const FAINT = new Set(['winter', 'summer', 'spring', 'autumn', 'night', 'party', 'school', 'library', 'dinner', 'lunch', 'brunch', 'breakfast', 'supper', 'buffet', 'comida', 'cena', 'diner', 'pizza', 'music', 'celebration', 'celebrate', 'primavera', 'verano', 'invierno', 'otono', 'verao', 'inverno', 'noche', 'nacht', 'escuela', 'escola', 'ecole', 'schule', 'colegio', 'biblioteca', 'bibliotheque', 'bibliothek', 'fiesta', 'festa', 'printemps', 'sommer', 'jantar', 'office', 'chair', 'prize', 'nurse', 'nurses', 'travel', 'present', 'presents', 'presente', 'computer'])

/** Every thing named in a text, in the order it is named: [{ key, at, word, faint }]. asked: the words are a person's request, not a picture's name. */
export function thingsIn(text, { asked = false } = {}) {
  // (a street, a building's number and whatever is in an address name no thing)
  const plain = asked ? String(text ?? '').replace(/\b\d+[a-z]?\s+(?:\p{Lu}[\p{L}'’.]*\s+){1,3}(?:(?:st|street|rd|road|ave|avenue|ln|lane|dr|drive|blvd|way|ct|court|pl|place|sq|square|mews|terrace|n|s|e|w)\b\.?)?/giu, (found) => ' '.repeat(found.length)) : String(text ?? '')
  const found = [], tokens = [...plain.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: fold(m[0]), at: m.index }))
  for (let i = 0; i < tokens.length; i += 1) {
    for (let long = STARTS.has(tokens[i].word) ? Math.min(LONGEST, tokens.length - i) : 1; long > 0; long -= 1) {
      const words = tokens.slice(i, i + long).map(({ word }) => word), last = words.pop()
      const known = singles(last).map((one) => [...words, one].join(' ')).find((name) => BY_NAME.has(name) && !(asked && long === 1 && (WEAK.has(name) || WEAK.has(last))))
      if (!known) continue
      const { key } = BY_NAME.get(known)
      if (!found.some((one) => one.key === key)) found.push({ key, at: tokens[i].at, word: known, faint: FAINT.has(known) })
      i += long - 1
      break
    }
  }
  return found
}

// What an occasion looks like, for a request that names no thing: the plainest first.
const DAYS = [
  [/\bchess\b|\bajedrez\b|\bxadrez\b|\bschach\b/, ['pawn', 'knight', 'clock']],
  [/\b(?:tides?|harbou?r|ocean|sea|beach|playa|praia|plage|strand)\b/, ['wave', 'boat', 'lighthouse', 'shell', 'anchor']],
  [/\b(?:swim\w*|natacion|natacao|natation|schwimm\w*)\b/, ['goggles', 'wave', 'drops', 'sun']],
  [/\b(?:line cook|cooks?|servers?|waiters?|waitress|dishwasher|kitchen (?:staff|help)|barista)\b/, ['pan', 'plate', 'whisk', 'fork']],
  [/\b(?:plant shop|nursery|plants?|garden\w*)\b/, ['plant', 'cactus', 'seeds', 'tulip']],
  [/\b(?:pottery|ceramics?|ceramica|poterie|topfer\w*)\b/, ['wheel', 'bowl', 'mug']],
  [/\bfirst aid (?:class|course|training|kit)|\bcpr\b/, ['aidcase', 'heart', 'stethoscope']],
  [/\bclinic\b/, ['stethoscope', 'heart', 'aidcase']],
  [/\b(?:concert|orchestra|symphony|recital|choir|concierto|concerto|konzert)\b/, ['note', 'trumpet', 'piano', 'ticket']],
  [/\b(?:birthday|bday|turns \d+|[2-9]0th(?! (?:street|st|ave|avenue|anniversary|century|annual|floor))|cumpleanos|aniversario|anniversaire|geburtstag|sweet sixteen)\b/, ['cake', 'balloons', 'candles', 'bunting', 'gift', 'confetti']],
  [/\b(?:quinceanera|quince anos|quinceaneros|xv anos|debutante)\b/, ['crown', 'dress', 'flowers', 'stars', 'cake']],
  [/\bsnow day\b/, ['snowman', 'sled', 'snowflake', 'mitten']],
  [/\b(?:wedding|marriage|married|getting married|nuptials|boda|casamento|mariage|hochzeit|nozze|engagement|bridal shower|save the date)\b/, ['rings', 'flowers', 'champagne', 'dove', 'sprig']],
  [/\b(?:bar|bat|bnai) mitzvah\b/, ['star', 'confetti', 'balloons']],
  [/\b(?:anniversary|bodas de|jubilaum)\b/, ['rings', 'champagne', 'flowers', 'heart']],
  [/\b(?:baptism|christening|bauti[sz]o|bautismo|batizado|bapteme|taufe|first communion|comunion)\b/, ['dove', 'shell', 'candle', 'sprig']],
  [/\b(?:baby shower|newborn|gender reveal|it s a (?:boy|girl)|cha de bebe)\b/, ['rattle', 'onesie', 'duck', 'balloons', 'stars']],
  [/\b(?:memorial|funeral|in (?:loving )?memory|celebration of life|vigil|remembrance|en memoria|obseques|trauerfeier|condolences?|sympathy)\b/, ['candle', 'sprig', 'dove', 'flower', 'hills']],
  [/\b(?:graduat\w+|commencement|class of \d+|formatura|graduacion|abschluss)\b/, ['cap', 'books', 'trophy', 'confetti']],
  [/\b(?:housewarming|new (?:home|house|apartment)|moving (?:in|out|sale)|we (?:re|are|ve) mov(?:ing|ed))\b/, ['couch', 'plant', 'key', 'house', 'box']],
  [/\b(?:open house|for rent|for lease|realt\w+|bedrooms?|\d+ bed)\b/, ['house', 'key', 'door', 'couch']],
  [/\b(?:yard|garage|rummage|estate|jumble|tag) sale|flea market|swap meet|vide grenier|flohmarkt\b/, ['lamp', 'record', 'mug', 'chair', 'box']],
  [/\b(?:shop|store|boutique|outfitters?)\b.*\b(?:sale|off)\b|\b(?:sale|off)\b.*\b(?:shop|store|boutique|outfitters?)\b/, ['tag', 'bag', 'hanger']],
  [/\b(?:food (?:bank|pantry|drive|shelf)|pantry|hunger|soup kitchen|fed [\d,. ]+ (?:families|people)|banco de alimentos)\b/, ['basket', 'apple', 'bread', 'pear', 'heart']],
  [/\bscience fair|stem (?:night|day)|feria de ciencias\b/, ['flask', 'atom', 'rocket', 'bulb', 'magnifier']],
  [/\b(?:parent(?:s|)(?: teacher)? night|parents? evening|back to school|open evening|curriculum night|pta|principal|kindergarten|classroom|teachers?|elementary|middle school)\b/, ['apple', 'pencils', 'books', 'backpack', 'bus']],
  [/\b(?:\d+ ?k|fun run|marathon|race day|walkathon)\b/, ['shoe', 'medal', 'flag', 'clock']],
  [/\b(?:movie|film|cinema|screening)\b/, ['clapper', 'popcorn', 'projector', 'reel', 'ticket']],
  [/\b(?:babysit\w*|babysitter|nanny)\b/, ['teddybear', 'rattle', 'moon', 'book']],
  [/\b(?:childcare|child care|toddlers?|play group)\b/, ['teddybear', 'playground', 'stroller', 'rattle']],
  [/\b(?:presentation|keynote|conference|webinar|lecture|seminar|ponencia)\b/, ['bulb', 'megaphone', 'laptop']],
  [/\b(?:hiring|help wanted|join (?:us|our team)|vacancy|we re looking for)\b/, ['megaphone', 'envelope']],
  [/\b(?:closed|closing|new hours|opening hours|hours are|cerrado|geschlossen|ferme|fechado)\b/, ['clock', 'door', 'calendar']],
  [/\b(?:volunteer\w*|donat\w+|fundrais\w+|charity|gala|benefit)\b/, ['heart', 'envelope', 'star']],
  [/\b(?:thank you|thanks|gracias|merci|danke|obrigad[oa])\b/, ['flowers', 'envelope', 'heart']],
  [/\b(?:offsite|retreat|away day|road trip)\b/, ['bus', 'mountain', 'campfire', 'tent']],
  [/\b(?:desserts?|patisserie|postres?|sobremesas?|nachtisch)\b/, ['cake', 'pear', 'spoon', 'glass']],
  [/\b(?:menu|restaurant|bistro|cafe|carta|speisekarte|cardapio)\b/, ['plate', 'fork', 'glass']],
  [/\b(?:pupp(?:y|ies)|dogs?|perros?|chien|hund|welpen?)\b/, ['dog', 'paw']],
  [/\b(?:kittens?|cats?|gat[oa]s?|katzen?)\b/, ['cat', 'paw']],
  [/\b(?:pets?|groom\w*)\b/, ['paw', 'dog', 'cat']],
  [/\b(?:parents? evening|class(?:room)? play|school play)\b/, ['theater', 'stage', 'ticket']],
  [/\b(?:block party|street party|neighborhood party|cookout)\b/, ['barbecue', 'bunting', 'lights', 'balloons']],
  [/\b(?:clean ?up day|litter|trash pick ?up)\b/, ['recycle', 'broom', 'bucket']],
  [/\b(?:town hall|city council|public (?:hearing|meeting)|council meeting)\b/, ['megaphone', 'gavel', 'microphone']],
  [/\blemonade\b/, ['juice', 'orange', 'sun']],
  [/\b(?:retire\w*|retirement|farewell|going away)\b/, ['confetti', 'balloons', 'cake']],
  [/\b(?:mothers? s? ?day|muttertag|dia de la madre|dia das maes|fete des meres)\b/, ['flowers', 'tulip', 'heart']],
  [/\bget well|feel better|gute besserung|mejorate|melhoras|bon retablissement\b/, ['flowers', 'sun', 'cup']],
  [/\b(?:new album|new single|ep out|out friday|gig|tour)\b/, ['record', 'headphones', 'note']],
  [/\b(?:yoga|meditation|wellness|spa|massage)\b/, ['lotus', 'spastones', 'leaves', 'candle']],
  [/\b(?:halloween|trick or treat)\b/, ['pumpkin', 'ghost', 'moon', 'candle']],
  [/\b(?:christmas|xmas|holiday (?:party|market)|navidad|natal|noel|weihnacht\w*)\b/, ['pine', 'ornament', 'gift', 'wreath', 'snowflake', 'star', 'lights']],
  [/\b(?:new year\w*|nochevieja|silvester|reveillon)\b/, ['champagne', 'fireworks', 'clock', 'confetti']],
  [/\b(?:easter|pascua|paques|ostern)\b/, ['eastereggs', 'tulip', 'flowers', 'basket']],
]
export const QUIET = /\b(?:memor(?:y|ial)|funeral|condolences?|sympathy|celebration of life|rest in peace|vigil|obituary|remember(?:ing|ance)?|en memoria|fun[eé]railles|obs[eè]ques|trauer\w*)\b/i
const FESTIVE = new Set(['confetti', 'balloon', 'balloons', 'bunting', 'champagne', 'fireworks', 'gift', 'cake', 'cupcake', 'crown', 'trophy', 'medal', 'megaphone', 'tag', 'lights', 'popcorn'])
const NOT_WANTED = /\b(?:no|not|without|sin|sem|sans|ohne|kein(?:e|en)?|pas de|instead of|please don t bring|don t bring)\s+(?:(?:any|more|a|the|pls|please)\s+)*((?:\p{L}+)(?:\s+(?:or|and|y|ou|oder|e)\s+\p{L}+)?)/gu

/** What this request is about, among our drawings: their keys, the likeliest first. */
export function thingsFor(design) {
  const words = design.words ?? '', plain = fold(words), quiet = QUIET.test(words)
  const unwanted = new Set([...plain.matchAll(NOT_WANTED)].flatMap(([, named]) => thingsIn(named).map(({ key }) => key)))
  const named = thingsIn(words, { asked: true }).map(({ key, at, faint }) => ({ key, at: at + (faint ? 400 : -120) }))
  const days = DAYS.flatMap(([day, keys]) => { const at = plain.search(day); return at < 0 ? [] : keys.map((key, i) => ({ key, at: at + i * 45 })) })
  const out = [], all = [...named, ...days].sort((a, b) => a.at - b.at)
  for (const { key } of all) if (!out.includes(key) && !unwanted.has(key) && !(quiet && FESTIVE.has(key))) out.push(key)
  return out
}
/** Whether they said they don't want this thing on the page, or at the party ("no gifts please"). */
export const unwanted = (design, key) => [...fold(design.words).matchAll(NOT_WANTED)].some(([, named]) => thingsIn(named).some((one) => one.key === key)) || (QUIET.test(design.words ?? '') && FESTIVE.has(key))

// What the cheap model draws badly every time: living bodies, food in heaps, whole landscapes. It is not asked for them.
const HARD = /\b(?:people|persons?|man|woman|men|women|child|children|kids?|girl|boy|baby|famil(?:y|ies)|crowd|figures?|faces?|hands?|arms?|fingers?|feet|foot|legs?|body|bodies|heads?|eyes?|smiles?|silhouettes? of (?:a |two |people)|runners?|dancers?|singers?|players?|musicians?|angels?|horse|horses|monster|robot|dragon|skyline|landscape|winding|trail|path through|road|meadow|valley|pile of|heap of|bundle|platter|spread of|feast|salad|noodles|muddy|mud)\b/i
/** The one of ours an idea is of, or null. idea: { thing, picture }. */
export function thingOf(idea) {
  const named = thingsIn(idea.thing)[0]?.key
  if (named) return named
  // the first thing its picture names, before the words that say where it is
  const first = String(idea.picture ?? '').split(/[.;:]/)[0]
  return thingsIn(first).find(({ word }) => !['night', 'sky', 'light', 'table', 'party', 'summer', 'winter', 'love', 'spring', 'sea', 'home'].includes(word))?.key ?? null
}
/** Whether the model may be asked to draw this picture itself. */
export const canDraw = (picture) => Boolean(String(picture ?? '').trim()) && !HARD.test(picture)
