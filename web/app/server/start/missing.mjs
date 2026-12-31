// Whether somebody's own words point at something that is not here: "draw this email", "our sales numbers", "diese E-Mail",
// "mis notas", with no file, link or pasted text beside it; or say nothing yet ("help me"). Only then may a question on a new
// slate wait for its answer (interview-core.mjs). It errs to "nothing is missing": such a question goes on by itself, as ever. Pure.
import { isGoOn } from '../../imports/api/common/start-interview.mjs'

const L = '\\p{L}', END = `(?![${L}\\p{N}])`, START = `(?<![${L}\\p{N}])`
const THING = 'e-?mails?|mails?|texts?|essays?|files?|pdfs?|docs?|documents?|notes|lists?|data|numbers|figures|tables?|spreadsheets?|changes?|commits?|diffs?|pull requests?|code|transcripts?|messages?|articles?|chapters?|photos?|pictures?|screenshots?|sketch(?:es)?|reports?|surveys?|results|offers|quotes'
  + `|texte?s?|aufsatz|datei(?:en)?|dokumente?|notizen|liste|daten|${L}*zahlen|tabelle|nachricht(?:en)?|artikel|fotos?|bild(?:er)?|bericht|änderung(?:en)?|ergebnisse|angebote`
  + '|correos?|textos?|ensayo|archivos?|documentos?|notas|listas?|datos|números|cifras|tablas?|mensajes?|artículos?|fotos?|imagen|informes?|cambios?|resultados|ofertas'
const HERE = 'this|these|that|those|(?:the )?attached|diese[rnms]?|est[eao]s?|estas|adjunt[oa]s?'
const THEIRS = 'our|my|unsere?[rnms]?|meine?[rnms]?|mis?|nuestr[oa]s?'
const HAD = '(?:i|we)(?: just)? (?:got|have|sent|wrote|made|received|shared|attached)|(?:die |das |den )?(?:ich|wir) (?:bekommen|geschickt|geschrieben)|que (?:recib|tengo|mand|escrib)\\S*'
// what may stand behind the thing when it is the thing itself, and not the first half of a longer name ("our data team", "our notes process")
const STOPS = '$|[.,;!?)]|(?:(?:goes|go|comes|flows|as|by|for|from|in|into|on|with|and|to|per|als|nach|von|in|im|für|mit|und|zu|dar|auf|ein|eine|einen|como|por|en|de|del|para|con|y|a)(?![\\p{L}]))'
// ours is the thing only right behind a word that shows it ("chart our numbers", "a mind map of my notes"); "track our emails" is work about them
const SHOWS = 'draw|chart|graph|visuali[sz]e|turn|convert|compare|summari[sz]e|explain|show(?: me)?|of|from|zeichne|visualisiere|vergleiche|erkläre|stelle|zeige?|aus|von|dibuja|muestra|convierte|compara|resume|explica|de|con'
const POINTS = [
  new RegExp(`${START}(?:${HERE})\\s+(?:${L}+\\s+)?(?:${THING})${END}`, 'iu'),
  new RegExp(`${START}(?:${SHOWS})\\s+(?:${THEIRS})\\s+(?:${L}+\\s+)?(?:${THING})\\s*(?:${STOPS})`, 'iu'),
  new RegExp(`${START}(?:the|die|das|den|el|la|los|las)\\s+(?:${L}+\\s+)?(?:${THING})\\s+(?:${HAD})`, 'iu'),
  // this one, with nothing named: "draw this", "make this look better", "mach daraus ein Diagramm", "dibuja esto", "draw the attached"
  new RegExp(`${START}(?:draw|visuali[sz]e|map|chart|sketch|summari[sz]e|explain|turn|make|zeichne|mach|erkläre|visualisiere|dibuja|convierte|haz|resume)\\s+(?:me\\s+|mir\\s+)?(?:this|that|it|the attached|these|das(?: hier)?|dies(?:es)?|daraus|esto|eso)(?:\\s*[.!?]?$|\\s+(?:look|into|as|in|ein|als|en|un|una|como)${END})`, 'iu'),
  /\bwhat (?:we|i) (?:discussed|talked about|said|agreed)\b/iu,
]
const EMPTY = /^(?:(?:please |can you |bitte )?(?:help|hilf|hilfe|ayud[ae]|ayúda)\S*(?: (?:me|us|mir|uns))?(?: please)?|(?:make|draw|create|do|mach|zeichne|haz|dibuja|crea)(?: (?:me|us|mir))? (?:a |an |ein(?:e|en)? |un(?:a)? )?(?:slate|drawing|something|anything|was|etwas|algo)|hi|hey|hello|hallo|hola|test|start|something|anything|etwas|algo)[.!?]*$/iu
const LINK = /https?:\/\/\S+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?![a-z])/i
const LONG = 200

// Whether something that could be the thing itself stands behind the words that point at it: a quote, a list, more lines.
const given = (rest) => /["“„«\n]/u.test(rest) && rest.length > 25 || /^[^.!?]*:\s*\S.{8}/u.test(rest)

function points(text) {
  if (LINK.test(text) || text.length > LONG) return false
  if (EMPTY.test(text)) return true
  return POINTS.some((re) => { const at = re.exec(text); return at && !given(text.slice(at.index + at[0].length)) && !given(text.slice(at.index)) })
}

/**
 * turns: the talk so far with the new message, their own words in role 'user'. files: whether any came with it.
 * Only their latest words count: whatever they answer once they were asked is an answer, so nobody waits twice for one thing.
 */
export function pointsAtMissing(turns, { files = false } = {}) {
  if (files) return false
  const said = turns.filter((turn) => turn.role === 'user' && !isGoOn(turn.content)).map((turn) => String(turn.content ?? '').trim())
  return said.length > 0 && points(said.at(-1))
}
