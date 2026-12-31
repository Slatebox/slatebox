// A poll that is only drawn (a teacher's "live poll" on TEST, 2026-12-30, whose class had nothing to answer on). The agent is told to say
// so; when the person's own request, this one, asks for a poll people answer and a drawing came, the reply also ends with one sentence
// that it is a drawing, and where the real one is. It only adds: no word of the agent's, of a note, or of theirs is ever changed.
// Pure, so the server and the tests read the same.
import languageOf from './tongue.mjs'

const word = (list) => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${list})(?![\p{L}\p{N}])`, 'iu')
const POLL = String.raw`(?:straw\s+)?polls?|surveys?|quiz(?:zes)?|votes?|ballots?|(?:klassen|blitz|live-?)?(?:umfragen?|abstimmung(?:en)?|quiz)|encuestas?|votaci(?:ón|on)|sondeos?|sondages?|enquetes?|votação|(?:multiple\s+choice\s+)?questionnaires?|cuestionarios?|questionários?|fragebogen`
// something else, with a poll in it or about one; what is printed is answered on paper
const OTHER = word(String.raw`flow\s?-?charts?|flows?|funnel|\p{L}*diagram\p{L}*|charts?|wire\s?-?frames?|mock\s?-?ups?|mind\s?-?maps?|maps?|architecture|to\s?-?do|checklists?|agendas?|roadmaps?|kanban|backlog|timelines?|prototypes?|storyboards?|journey|story|matrix|table|boards?|plans?|posters?|flyers?|slides?|presentation|report|apps?|application|websites?|landing|page|pitch|deck|startups?|tools?|software|platform|game|article|blog|literature|print(?:able|ed|out)?|paper|worksheets?|results?|findings|`
  + String.raw`(?<!(?:my|our|the)\s)(?:course|lesson)|ablaufdiagramm|schaubild|zeitstrahl|entwurf|ergebnisse?|druck(?:en|bar)|webseite|pr[äa]sentation|flujogramas?|mapas?|tablero|resultados?|imprimible|maqueta|schémas?|cartes?\s+mentales?|tableau|résultats?|maquette|imprimer|fluxogramas?|quadro|resultado|imprimível`)
const MAKE = String.raw`make|create|build|run|set\s+up|do|give\s+(?:me|us)|need|want|draw|design|start|launch|open|mach\p{L}*|erstell\p{L}*|bau\p{L}*|start\p{L}*|brauch\p{L}*|möcht\p{L}*|zeichn\p{L}*|haz|crea\p{L}*|necesito|quiero|dibuja\p{L}*|lanza\p{L}*|crée\p{L}*|fais|lance\p{L}*|veux|voudrais|dessine\p{L}*|crie\p{L}*|faça|preciso|quero|desenh\p{L}*`
const ONE = String.raw`(?:an?|our|my|eine?|una?|une|uma?|(?:me|us|mir|uns)\s+(?:an?|eine?)|(?:un|de|d['’])\s?)`
// asked to be made, not changed, spoken of or explained: "make a quick poll", never "make the poll blue" or "how to run a survey"
const MADE = word(String.raw`(?<!how\s+to\s)(?<!(?:we|they|i)\s(?:did|do)\s)(?:${MAKE})\s+(?:mal\s+)?${ONE}\s+(?:(?!(?:bigger|larger|smaller|better|about|of|with|how|on|from|for|before|after|in|at|to|über|mit|von|für|vor|zur|zum|der|des|sobre|con|de|del|para|sur|avec|pour|du|com|da|do|a\s+la)\s)[^\s.!?;:,]+\s+){0,4}?(?:${POLL})(?!\s+(?:plans?|results?|findings|data|reports?|nights?|strategy|summary|schedule|analysis|process|step|section|tools?|committee|funnel|screen|box|note|team|campaign|show|winner|titles?|questions?|booth|graph|sheet))`)
const NAMED = /^\s*(?:(?:an?\s+)?(?:(?:quick|class|live)\s+){1,2}(?:poll|vote|quiz|survey)(?!\p{L})|(?:poll|quiz|vote)\s+for\s+(?:my|our|the)\s+(?:class|students?|team|audience)(?!\p{L})|(?:poll|quiz|umfrage|encuesta|sondage|enquete)(?=\s*:)|(?:klassen)?(?:umfrage|abstimmung)\s[^.!?]{0,60}?(?:erstellen|machen|starten)(?!\p{L}))/iu
// asked by what people do with it, whatever it is called
const ANSWERED = word(String.raw`(?:answer|vote|reply|respond)\w*\s+(?:\w+\s+){0,3}(?:on|from|with|by)\s+(?:their|your)\s+(?:own\s+)?phones?|(?:poll|quiz|survey)\s+(?:my|our)\s+(?:class|students?|team|audience|guests?)|(?:my|our)\s+(?:class|students?|audience|guests?)\s+(?:can|to)\s+(?:vote|answer)|let\s+(?:my|our|the)\s+(?:class|students?|team|audience|guests?)\s+(?:vote|answer)|(?:auf|mit)\s+(?:dem|ihrem|ihren|den)\s+handys?\s+(?:antworten|abstimmen)|lass\p{L}*\s+(?:die|meine)\s+klasse\s+abstimmen|(?:votar|respond\p{L}*|contest\p{L}*)\s+(?:desde|con|en)\s+(?:el|su|sus)\s+(?:móvil(?:es)?|teléfonos?|celular(?:es)?)|(?:voter|répond\p{L}*)\s+(?:sur|depuis|avec)\s+leurs?\s+téléphones?|(?:votar|respond\p{L}*)\s+(?:pelo|no)\s+celular`)
// people answer it: they are named, or it is a poll or a vote by its name (a quiz or a survey may be one to read)
const PEOPLE = word(String.raw`live|class(?:room)?|students?|pupils|audience|room|phones?|polls?|votes?|klasse|schüler\p{L}*|publikum|handys?|(?:klassen|blitz|live-?)?(?:umfrage|abstimmung)|en\s+vivo|clase|alumn[oa]s|estudiantes|encuesta|votación|en\s+direct|classe|élèves|sondage|ao\s+vivo|turma|alun[oa]s|enquete|votação`)

// (the words a note or a card shall hold are content: "add a card: create the survey", "a note saying 'make a poll'")
const theirs = (text) => String(text ?? '').slice(0, 4000).replace(/["“”„«»][^"“”„«»]*["“”„«»]/g, ' ')
  .replace(/(?<!\p{L})(?:notes?|cards?|stick(?:y|ies)|tasks?|steps?|box(?:es)?|lists?|columns?|notiz(?:en)?|karten?|notas?|tarjetas?|cartes?|cart(?:ão|ões))(?!\p{L})(?:\s+(?:saying|that\s+says?|called|named|titled|for|to|mit|namens|que\s+diga|qui\s+dit|dizendo)(?!\p{L})|\s*:)[^\n]*/giu, ' ')

// (what the poll is about may be anything: "a poll on which plan is best")
const TOPIC = new RegExp(String.raw`((?<!\p{L})(?:${POLL}))\s+(?:about|on|over|asking|über|sobre|sur)\s[^.!?,;]*`, 'iu')
/** Whether it asks for a poll, a quiz, a vote or a survey to be made. */
export const pollNamed = (text) => { const said = theirs(text); return NAMED.test(said) || MADE.test(said) || ANSWERED.test(said) }
/** Whether it asks for one that people answer, and for nothing else with it. */
export function pollAsked(text) {
  const said = theirs(text)
  const asks = said.split(/[:?]\s/)[0].replace(TOPIC, '$1')
  return pollNamed(text) && !OTHER.test(ANSWERED.test(said) ? said : asks) && PEOPLE.test(said)
}

// (the two in quotes are what the chat they are writing in takes, in English in every language: chat-intents/share-present.mjs)
const SAYS = {
  en: { drawn: 'This is a drawing, so nobody can answer on it.', real: 'To ask people for real, write “Let people join by phone” here, then “Ask the room:” and your question.', guest: 'To ask people for real, make a free account, then write “Let people join by phone” here.' },
  de: { drawn: 'Das ist eine Zeichnung, darauf kann niemand antworten.', real: 'Um wirklich zu fragen, schreib hier „Let people join by phone“, dann „Ask the room:“ und deine Frage.', guest: 'Um wirklich zu fragen, leg ein kostenloses Konto an und schreib dann hier „Let people join by phone“.' },
  es: { drawn: 'Esto es un dibujo: nadie puede responder en él.', real: 'Para preguntar de verdad, escribe aquí “Let people join by phone” y luego “Ask the room:” con tu pregunta.', guest: 'Para preguntar de verdad, crea una cuenta gratis y luego escribe aquí “Let people join by phone”.' },
  fr: { drawn: 'Ceci est un dessin : personne ne peut y répondre.', real: 'Pour poser la question pour de vrai, écrivez ici « Let people join by phone », puis « Ask the room: » et votre question.', guest: 'Pour poser la question pour de vrai, créez un compte gratuit, puis écrivez ici « Let people join by phone ».' },
  pt: { drawn: 'Isto é um desenho: ninguém pode responder nele.', real: 'Para perguntar de verdade, escreva aqui “Let people join by phone” e depois “Ask the room:” com a sua pergunta.', guest: 'Para perguntar de verdade, crie uma conta grátis e depois escreva aqui “Let people join by phone”.' },
}
const CALLED = word(String.raw`(?:a|the)\s+(?:drawing|picture|sketch)\s+of|only\s+(?:drawn|(?:as\s+)?a\s+(?:drawing|picture))|(?:this|it|that|poll|quiz|vote)\s+is\s+(?:just\s+)?a\s+(?:drawing|picture)|drawn\s+(?:poll|quiz|vote)|(?:no\s?-?body|no\s?-?one)\s+can\s+(?:vote|answer|tap)|can(?:not|['’]t)\s+(?:collect|take|count)\s+(?:votes|answers)|(?:eine|nur\s+eine)\s+zeichnung|gezeichnet\p{L}*|un\s+dibujo|dibujad[oa]|un\s+dessin|dessiné|um\s+desenho|desenhad[oa]`)

/**
 * What the agent says of a drawing it made, with that sentence after it where it belongs. ask: the request this drawing answers.
 * rooms: whether people can join by phone here. guest: somebody without an account, who needs one for that.
 */
export function withDrawnPoll(tell, { ask = '', rooms = false, guest = false } = {}) {
  const said = String(tell ?? '')
  const says = pollAsked(ask) ? SAYS[languageOf(theirs(ask))] : null
  if (!says) return said
  return [said.replace(/(?<=[\p{L}\p{N}])\s*$/u, said ? '.' : ''), !CALLED.test(said) && says.drawn, rooms && !/ask\s+the\s+room|let\s+people\s+join/i.test(said) && (guest ? says.guest : says.real)].filter(Boolean).join(' ')
}
