// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where a sentence or a list ends, and where a mark belongs to a figure. A comma or a dot between two digits parts nothing: "14,90",
// "$1,250", "1.250,00 €", "12,5 %", "3,5 kg", "the 12,13. of June". Nor does the dot of a German day or count:
// "13. Juni", "12. bis 15. Juni", "zum 5. Geburtstag".
//
//   ENDS      the end of what one says, at a mark: . ! ? ; a new line, or a comma with a space behind it
//   STOP      the full stop among them, as a source for other patterns
//   COMMA     a comma that parts, as a source
//   AMOUNT    how much, whole, as a source: 14,90 and 1,250 and 1.250,00 (SPACED: 1 250 too, where a currency stands behind it)
//
// Pure.
const MONTHS = '(?:jan(?:uar)?|feb(?:ruar)?|märz|apr(?:il)?|mai|juni?|juli?|aug(?:ust)?|sept?(?:ember)?|okt(?:ober)?|nov(?:ember)?|dez(?:ember)?)(?!\\p{L})'
/** A day by its date in German, whole, with the year and the hour behind it: "am 12. Juni 2027 um 14 Uhr". */
export const DATED = `(?:(?:am|den|ab|bis|vom) )?\\d{1,2}\\. ?${MONTHS}(?: \\d{4})?(?:,? (?:um|ab) \\d{1,2}(?:[:.]\\d\\d)? ?Uhr)?`
// ("zum 5. Geburtstag", "im 3. Stock", "70. Geburtstag von Oma Rosi")
const NTH = '(?<!(?<!\\p{L})(?:zum|zur|beim|ihr|ihren|ihrem|sein|seinen|seinem|mein|meinen|meinem|meiner|unser|unseren|unserem|unserer) \\d{1,3})', FEAST = '(?:\\p{L}*(?:geburtstag|hochzeitstag|jahrestag|jubiläum)|klasse|stock|etage|runde|auflage|advent)s?(?!\\p{L})'
// The dot of a short form ends nothing: "Ms. Okafor", "Dr. Weiß", "King Jr. Day", "Station No. 5", "Mme. Dupont", "the U.S. history club".
// "12 Oak St. Bring a chair", "Room B. Come", "6 p.m. Bring a chair" and "Mo–Fr. Eintritt frei" do end there.
const WORD = '(?<![\\p{L}\\d])', TITLE = '(?:mrs?|ms|mx|mt|vs|sta|sto|sig|bros|profa?|rev|hon|capt|sgt|lt|jr|sr|sra|srta|dra|mme|mlle|hrn|pfr|ing|dipl)'
// a street stands behind its number or its "at", and in a name of its own behind "the" or "for": "the Park Ave. block party"
const STREET = '(?:\\d{1,5} (?!(?:at|in|on|for|with|by|from|the|and|of|to|um|bei|im|von|mit|en|de|del|la) )(?:\\p{L}+ ){1,2}|(?<!\\p{L})(?:at|on) (?!the |our )\\p{L}{2,} )'
const BEGINS = '(?:bring|come|join|rsvp|call|please|doors|admission|entry|tickets|cash|everyone|all (?:are|ages)|no (?:gifts|pets|dogs|tickets)|free (?:entry|admission|parking))(?!\\p{L})'
// a letter by itself is a name's ("John F. Kennedy", "J. K. Rowling"), behind a room or an hour it is not ("Room B.", "à 19 h.")
const LETTERED = '(?:room|hall|gate|door|plan|pier|lot|section|group|grade|class|building|block|wing|level|stage|track|studio|unit|suite|apt|vitamin|part|option|hepatitis|raum|saal|halle|haus|gruppe|klasse|block|gebäude|sala|salón|aula|edificio|grupo|puerta|bloco|prédio|salle|bâtiment|groupe|porte|gruppo)'
const NO_END = [
  // ("a party for Lee Jr. Bring cake": what one is told to do begins a sentence)
  `(?<!${WORD}${TITLE}(?!\\.\\s+${BEGINS}))`,
  `(?<!(?<!${STREET}|\\p{L})(?:st|dr|av|bd))`,
  // ("Mo–Fr." and "$12/hr." are a day and an hour)
  '(?<!(?<![\\p{L}\\d/–-]|[–-] |\\d |(?<!\\p{L})(?:an?|per|pro|die|bis|am|und) )(?:fr|hr|ft))',
  `(?<!(?<!\\p{L})(?:the|our|for) (?:\\p{L}+ |\\d+(?:st|nd|rd|th) ){1,2}(?:ave|blvd|rd|st))`,
  `(?<!(?<!\\p{L})(?:the|our) \\d{1,2}(?::\\d\\d)? ?[ap]\\.m)`,
  `(?!(?<=${WORD}(?:no|nr|nro|núm|num|ca|approx))\\. ?\\d)`,
  // letters with dots between them, and a first name of one letter: "U.S.", "by J. Smith", "Rev. J. Smith", "de M. Petit"
  `(?<!${WORD}\\p{L}\\.\\p{L}(?<![ap]\\.m))`,
  `(?<!(?<!\\p{L})(?:by|with|of|and|von|mit|und|bei|de|del|da|do|con|com|por|par|avec|et|dr\\.?|${TITLE}\\.?) \\p{L})`,
  '(?!(?<=(?<![\\p{L}\\d.])\\p{L})\\.\\p{L}\\.)',
  `(?<!(?<!(?:${LETTERED}|\\d|&|\\+) ?)(?<![\\p{L}\\d.'’])(?!i)\\p{L}(?!\\.\\s+${BEGINS}))`,
  `(?<!${WORD}\\p{L}\\. \\p{L})`,
  '(?!(?<=[ap]\\.m)\\. ?(?:to|until|till|and|[-–]) ?)',
].join('')
export const STOP = `${NO_END}(?:(?<!\\d)\\.|${NTH}\\.(?! ?${FEAST}|\\d|,? ?(?:(?:bis|und|oder) |[-–] ?)?\\d{1,2}\\. ?${MONTHS}| ?${MONTHS}))`
/** For a reader that ends a sentence at every dot: a dot that ends none is followed by a mark nobody sees (\u2060), to be taken out again. */
export const dotsKept = (text) => String(text).replace(new RegExp(`(\\d\\.)(?= ?${FEAST})|((?:zum|zur|beim) \\d{1,3}\\.)(?= )`, 'giu'), '$&\u2060')
export const COMMA = '(?:(?<!\\d),|,(?!\\d))'
export const ENDS = new RegExp(`[!?;\\n]|${STOP}|,(?=\\s)(?!\\s\\d{1,2}\\. ?${MONTHS})`, 'iu')
export const AMOUNT = "(?:\\d{1,3}(?:[.,'’]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?![\\d]|[.,'’]\\d)"
export const SPACED = `(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|${AMOUNT})`
