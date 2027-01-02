// The numbers on an infographic that have no source yet. The page is drawn with each of them marked (components/parts.mjs
// flagChip), and this is the talk about them afterwards: what the person is told, what they may answer (use them as they
// are, take them out, go on), and the page without them. Only the person's own words say yes to one.
// Pure: no Meteor, no model.
import { infographicAsk } from '../../imports/api/common/start-goals.mjs'
import { plain, spokenTo } from '../../imports/api/common/design/lang.mjs'
import { needsOk, saysUnsourced } from '../../imports/api/common/infographics/components/parts.mjs'
import { labelFacts } from '../../imports/api/common/infographics/model.mjs'
import { UNSOURCED_CELL, factRefs } from './content.mjs'
import { needsApproval } from './facts.mjs'

/** The ids of the numbers on a page that wait for a source, or for the person's yes. */
export const unsourcedIds = (content) => needsApproval(content?.facts ?? [])

// ---------- what an answer to it means ----------

// An infographic asked for in another language than English (start-goals.mjs infographicAsk knows the English words).
const INFOGRAPHIC_WORD = /(?:infogr[aá](?:f[ií]a|fica|fico|fik|phie|phique|fiek|fika)\w*|инфографик\w*|信息图|資訊圖|インフォグラフィック|인포그래픽)/iu
const ITS_CHANGE = /^\W*(?:cambia|corrige|edita|borra|elimina|quita|mueve|change|modifie|corrige|supprime|enl[eè]ve|[äa]ndere|bearbeite|l[öo]sche|entferne|verschiebe|muda|mude|altera|altere|apaga|remove|edite)\w*\b/iu
/** Whether a message asks for a new infographic, in any of the languages it may be asked in. */
export const asksInfographic = (message) => infographicAsk(message) || (INFOGRAPHIC_WORD.test(String(message ?? '')) && !ITS_CHANGE.test(String(message ?? '')))

const ITS_NAME = /\binfo-?\s?graphics?\b/i
const NO_ASK = /\?\s*$|^\W*(?:what|how|why|when|which|who|is|are|can|could|does|do you|tell me|explain what|qu[eé]|c[oó]mo|por qu[eé]|qu['’]|comment|pourquoi|was|wie|warum|o que|como)\b|(?<![\p{L}])(?:no|not|never|without|don['’]?t|instead|rather|delete|remove|sin|ning[uú]n|sans|pas|kein\w*|nicht|statt|ohne|n[aã]o|sem)(?![\p{L}])/iu
/** On an empty slate its name beside a topic is an ask as well ("global warming infographic"): there is nothing else there it could be about. */
export function namesInfographic(message) {
  const words = String(message ?? '').trim()
  if (asksInfographic(words)) return true
  return words.length <= 300 && ITS_NAME.test(words) && /\p{L}{2}/u.test(words.replace(ITS_NAME, '').replace(/\b(?:an?|the|my|please)\b/gi, '')) && !NO_ASK.test(words) && !/\b(?:the|this|that|your|its|my)\s+info-?\s?graphic/i.test(words) && !/^\W*(?:change|edit|fix|update|move|make (?:the|this|that|my)|recolou?r|resize|shorten)\b/i.test(words)
}
/** An ask that says no topic yet ("Make an infographic"): what is said next is what it is about. */
export const withoutTopic = (message) => namesInfographic(`${message} about it`) && !/\p{L}/u.test(plain(message).replace(/infogr\p{L}*|info graphics?|\b(?:please|make|create|draw|design|me|an?|new|one|i want|i need|i would like|haz|hazme|crea|una?|por favor|fais|fais-moi|cree|creez|faites|une?|erstelle?|mach|mir|eine?|bitte|faca|crie|uma?)\b/gu, ''))

const any = (...words) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join('|')})(?![\\p{L}\\p{N}])`, 'gu')
// Written without accents and capitals, as plain() gives the words back.
const OUT = any(
  '(?:take|leave|drop|cut|throw|get|keep) (?:them|those|these|it|all of them|them all|the numbers|those numbers|these numbers|the ones without a source|that number)(?: all)? (?:out|off|away|rid of)', 'get rid of (?:them|those|these|it|the numbers)',
  '(?:take out|leave out|remove|delete|drop|cut|erase|omit) (?:them|those|these|it|all|the unsourced ones|all of them|them all|the numbers|those numbers|these numbers|that number|the unsourced numbers|the numbers without a source|the numbers with no source)', 'without (?:them|those|these|it|the numbers|those numbers|these numbers|that number|numbers)',
  '(?:quita|quite|elimina|elimine|borra|borre|saca|saque|retira|retire)(?:los|las|lo|la)?(?: todos| todas)?(?: los numeros| las cifras| esos numeros| esas cifras)?', 'sin (?:ellos|ellas|numeros|cifras|los numeros|las cifras|esos numeros|esas cifras)',
  '(?:enleve|enlevez|retire|retirez|supprime|supprimez|ote|otez)(?:[- ](?:les|le|la|ca))?(?: tous| toutes)?(?: (?:les|ces) (?:chiffres|nombres))?', 'sans (?:eux|elles|(?:les |ces )?(?:chiffres|nombres))',
  '(?:nimm|nehmen sie|lass|lasst|streich|streiche|streichen sie) (?:sie|die|diese|es|die zahlen|diese zahlen)(?: alle)? (?:raus|heraus|weg|aus)', '(?:entferne|entfernen sie|losche|loschen sie|streiche|streich) (?:sie|die|diese|die zahlen|diese zahlen)(?: alle)?', 'ohne (?:sie|die|diese|zahlen|die zahlen|diese zahlen)',
  '(?:tira|tire|remova|remove|retire|retira|apaga|apague|elimine|elimina)(?:-?(?:os|as|o|a))?(?: todos| todas)?(?: (?:os|esses|estes) numeros)?', 'sem (?:eles|elas|numeros|os numeros|esses numeros)',
)
// Their yes to the numbers as they are. "Leave them", "keep it so" and "that's fine" are not here: they may mean the marks.
const USE = any(
  '(?:you can |you may |we can )?(?:use|accept|approve) (?:(?:all )?(?:the|those|these|that) numbers?|all of them|them all|them|those|these|it|all)(?: all)?(?: just)?(?: (?:as they are|as it is|as is|like that|like this|that way|anyway))?', "(?:they|it|those|these|the numbers|all of them) (?:are|is) (?:all )?(?:right|correct|true)", "(?:they're|it's) (?:all )?(?:right|correct|true)", 'i approve(?: of)?(?: them| it| all of them| the numbers)?', 'approved',
  '(?:usa|use|utiliza|utilice|acepta|acepte|aprueba|apruebe) (?:todos |todas )?(?:los|las|esos|esas|estos|estas) (?:numeros|cifras)(?: asi| tal cual| (?:tal )?como estan)?', '(?:usa|use|utiliza|utilice|acepta|acepte|aprueba|apruebe)(?:los|las|lo|la)(?: todos| todas)?(?: asi| tal cual| (?:tal )?como estan?)?', '(?:puedes|podemos|puede) (?:usar|utilizar)(?:los|las|lo|la| los numeros| las cifras)', '(?:los|las|lo|la) apruebo', 'apruebo (?:los numeros|las cifras)', '(?:(?:los numeros|las cifras|todos|todas) )?(?:son|estan) (?:todos |todas )?correct[oa]s', 'es correct[oa]',
  '(?:utilise|utilisez|accepte|acceptez|approuve|approuvez)(?: tous| toutes)? (?:les|ces) (?:chiffres|nombres)(?: tels quels| comme ca)?', '(?:utilise|utilisez|accepte|acceptez|approuve|approuvez)[- ](?:les|le|la)(?: tous| toutes)?(?: (?:tels? quels?|telles? quelles?|comme ca|ainsi))?', '(?:vous pouvez|tu peux|on peut) (?:les|le|la) utiliser', "je (?:les |le |la |l')(?:approuve|valide)", "(?:ils|elles|les chiffres) sont (?:tous |toutes )?(?:corrects|correctes|justes|exacts|exactes)", '(?:il|elle) est (?:correcte?|juste|exacte?)',
  '(?:verwende|verwenden sie|nutze|nutzen sie|benutze|benutzen sie|ubernimm|ubernehmen sie|akzeptiere) (?:die zahlen|diese zahlen|alle zahlen|die zahl|diese zahl|sie|diese|alle|es)(?: alle)?(?: einfach)?(?: so)?(?:,? wie sie (?:sind|ist))?', '(?:nimm|nehmen sie) (?:sie|die zahlen|diese zahlen)(?: alle)?(?: einfach)?(?: so|(?: so)?,? wie sie sind)', 'du kannst sie (?:alle )?(?:so )?(?:verwenden|nutzen|benutzen)', '(?:sie|die zahlen) stimmen(?: alle)?', '(?:sie|die zahl) stimmt', '(?:sie|die zahlen) sind (?:alle )?(?:richtig|korrekt)', 'ich gebe sie frei', 'freigegeben',
  '(?:use|usa|utilize|utiliza|aceite|aceita|aprove|aprova)(?: todos)? (?:os|esses|estes) numeros(?: assim| (?:tal )?como estao| do jeito que estao)?', '(?:use|usa|utilize|utiliza|aceite|aceita|aprove|aprova)-?(?:os|as|o|a)(?: todos| todas)?(?: assim| (?:tal )?como esta(?:o)?| do jeito que esta(?:o)?)?', '(?:voce )?pode usar(?:-?(?:os|as|o|a))?(?: todos)?(?: os numeros)?(?: assim| como esta(?:o)?)?', '(?:eu )?(?:aprovo|aceito)(?: os numeros)?', '(?:os numeros )?(?:estao|sao) (?:todos )?(?:certos|corretos)', 'esta (?:certo|correto)',
)
const GO = any(
  'continue', 'go on', 'go ahead', 'carry on', 'keep going', 'proceed', 'finish(?: it)?', '(?:just )?(?:draw|make|create|show|do|finish)(?: me)? (?:it|the (?:full |whole )?(?:infographic|page|poster))', 'draw', 'full infographic',
  'sigue', 'siga', 'continua', 'continue', 'adelante', 'procede', 'hazla', 'hazlo', 'dibujala', 'terminala',
  'continuez', 'vas-y', 'vas y', 'allez-y', 'allez y', 'poursuis', 'poursuivez', 'fais-la', 'fais-le', 'dessine-la', 'termine-la',
  'weiter', 'mach(?:e)? weiter', 'weitermachen', 'fortfahren', 'fahr fort', 'los', 'leg los', 'mach(?:e)? (?:sie|es|das)(?: fertig)?', 'zeichne (?:sie|es)',
  'prossiga', 'segue', 'siga', 'pode continuar', 'vai em frente', 'faca', 'faz', 'desenhe', 'termina',
)
// "we can vet the numbers after": said of later, so nothing is said of them now
const LATER = any(
  '(?:vet|check|verify|review|confirm|source|fix|correct|look at)\\b[^.;!?]{0,40}\\b(?:later|after|afterwards|then|next)', '(?:later|afterwards|after that)\\b[^.;!?]{0,40}\\b(?:vet|check|verify|review|confirm|source)',
  '(?:revis|verific|comprob|corrig)\\p{L}*\\b[^.;!?]{0,40}\\b(?:despues|luego|mas tarde)', '(?:despues|luego|mas tarde)\\b[^.;!?]{0,40}\\b(?:revis|verific|comprob|corrig)\\p{L}*',
  '(?:verifi|controle|corrige)\\p{L}*\\b[^.;!?]{0,40}\\b(?:apres|plus tard|ensuite)', '(?:apres|plus tard|ensuite)\\b[^.;!?]{0,40}\\b(?:verifi|controle|corrige)\\p{L}*',
  '(?:pruf|uberpruf|kontrollier|check)\\p{L}*\\b[^.;!?]{0,40}\\b(?:spater|danach|nachher|hinterher)', '(?:spater|danach|nachher|hinterher)\\b[^.;!?]{0,40}\\b(?:pruf|uberpruf|kontrollier|check)\\p{L}*',
  '(?:verific|revis|confer|corrig)\\p{L}*\\b[^.;!?]{0,40}\\b(?:depois|mais tarde)', '(?:depois|mais tarde)\\b[^.;!?]{0,40}\\b(?:verific|revis|confer|corrig)\\p{L}*',
)
const YES = any('yes', 'yeah', 'yep', 'yup', 'of course', 'absolutely', 'please do', 'si', 'claro(?: que s(?:i|im))?', 'por supuesto', 'oui', 'bien sur', 'ja', 'naturlich', 'sim', 'com certeza')
// Said of anything: a yes where it was asked whether to use them, and nothing but "I see" where it was told that they are marked.
const OK = any('ok', 'okay', 'sure', 'fine', 'alright', 'all right', 'vale', 'de acuerdo', "d'accord", 'gern', 'gerne', 'klar', 'in ordnung', 'pode ser', 'pode')
// What may stand beside a yes and leaves it whole. Nothing else may: a yes is the whole message, or it is none.
const COURTESY = any(
  'please', 'pls', 'thanks', 'thank you', 'then', 'just', 'now', 'and', 'so', 'with the (?:full |whole )?(?:infographic|page|poster)', 'por favor', 'gracias', 'entonces', 'pues', 'y', 'con la infografia', "s'il (?:te|vous) plait", 'stp', 'svp', 'merci', 'alors', 'donc', 'et', "avec l'infographie",
  'bitte', 'danke', 'dann', 'einfach', 'und', 'mit der infografik', 'obrigad[oa]', 'entao', 'e', 'com o infografico',
)
const AGAINST = any(
  'no', 'not', 'nope', 'never', 'none', 'but', 'without', "don't", 'dont', "can't", 'cant', 'cannot', "won't", "aren't", "isn't", "shouldn't", 'rather', 'wait', 'stop', 'pero', 'sino', 'nunca', 'jamas', 'tampoco', 'ni', 'sin',
  'non', 'ne', 'pas', 'jamais', 'mais', 'plutot', 'sans', 'nein', 'nicht', 'nichts', 'nie', 'niemals', 'kein\\p{L}{0,2}', 'aber', 'lieber', 'ohne', 'nao', 'mas', 'sem',
)
// The verbs and pronouns this is talked about with, in any form: with these words alone nothing else is asked for.
const TALK = any(
  '(?:use|using|take|leave|keep|show|print|accept|approve|remove|delete|drop|fine|good|right|correct|true|ok|mark|marks|marked)', '(?:us|utiliz|quit|elimin|borr|sac|retir|dej|conserv|acept|aprueb|aprob)(?:o|a|e|as|es|en|an|ar)?(?:los|las|lo|la)?', '(?:bien|correct[oa]s?|nuestr[oa]s?|estos|estas|esos|esas|fuentes?|marcas?|nunca)',
  '(?:utilis|gard|laiss|enlev|retir|supprim|ot|accept|approuv|prend|pren)(?:e|es|ez|er|s)?', "(?:bons?|bonnes?|corrects?|correctes?|justes?|exacts?|sont|sources?|nos|notre|mes|mon|ca|comme|ainsi|je|j|n|ils|elles|ces|marques?)",
  '(?:verwend|nutz|benutz|nimm|nehm|behalt|lass|entfern|losch|streich|ubernehm|ubernimm)(?:e|en|t|st)?', '(?:raus|heraus|weg|stimmen|stimmt|richtig|korrekt|gut|passt|passen|sind|ist|wie|unsere?n?|meine?n?|quellen?|diese|ich|markierung(?:en)?)',
  '(?:us|utiliz|tir|remov|apag|deix|mant|mantenh|aceit|aprov)(?:o|a|e|as|es|em|am|ar|er|em)?(?:-?(?:os|as|o|a))?', '(?:certos?|corretos?|bem|bom|nossos?|nossas?|meus?|minhas?|esses|estes|fontes?|esta|sao|marcas?)',
)
// What may stand around an answer without changing it.
const AROUND = any(
  "please|pls|thanks|thank you|then|so|just|now|all|and|it|the|this|that|these|those|them|with|for|me|we|i|you|can|could|will|would|let's|us|to|full|whole|infographic|page|poster|one|number|numbers|figures|facts|data|source|sources|no|a|of|on|as|is|are|do|want|like|anyway|out|in|my|our|they",
  'por favor|gracias|entonces|como|estan|con|la|el|los|las|lo|y|una|un|todo|toda|todos|numeros|cifras|infografia|completa|completo|podemos|pagina|ya|me|nos|que|de|se|asi',
  "s'il te plait|s'il vous plait|stp|svp|merci|avec|le|les|l'infographie|infographie|complete|et|on|peut|pourra|chiffres|nombres|donc|alors|tout|toute|nous|les|des|du",
  'bitte|danke|dann|mit|der|die|das|den|ganze|ganzen|kompletten|infografik|und|wir|konnen|zahlen|es|sie|einfach|alle|ja|doch|uns|seite|so',
  'obrigad[oa]|entao|como|estao|assim|com|o|os|e|inteir[oa]|infografico|infografica|podemos|numeros|depois|por|favor|tudo|pode|eles',
)
const NO_SOURCE = any('(?:have|has|with|without) (?:no|a|any)? ?sources?', 'no tienen? fuente', 'sin fuente', 'ne ont pas de source', 'sans source', 'ohne quelle', 'keine quelle', 'nao tem fonte', 'sem fonte')
// Another page than the one they were told about ("draw a poster", "the poster with my data"), or the page itself off the slate.
const ANOTHER = any('(?:an?|another|new|una?|une|eine?|uma?) (?:\\p{L}+ )?(?:infogra\\p{L}*|page|poster|pagina|seite)', '(?:my|our) (?:page|poster)', '(?:make|draw|create|do|show)(?= )[^.;!]{0,60} (?:my|our) (?:data|facts|numbers|figures)', '(?:for|on) (?:my|our|a|the) (?:page|poster)',
  '(?:delete|remove|drop|erase|cut|take out|get rid of|throw away) (?:the|this|that|whole) (?:whole )?(?:infographic|page|poster)',
  'take (?:the|this|that) (?:whole )?(?:infographic|page|poster) (?:out|off|away)',
  "(?:borr|elimin|quit|supprim|enlev|retir|effac|losch|entfern|remov|apag|tir)\\p{L}* (?:(?:la|el|esta|este|le|cette|die|das|diese|dieses|a|o|essa|esse) |l')(?:infogra\\p{L}*|pagina|page|poster|affiche|seite|plakat|cartaz)", 'nimm (?:die|das|diese|dieses) (?:infografik|seite|poster|plakat) (?:raus|weg|heraus|runter)')
const gone = (words, ...patterns) => patterns.reduce((left, pattern) => left.replace(pattern, ' '), words)

/**
 * What a message says to numbers that have no source: 'use' (their yes), 'yes' (a bare yes to whatever was asked), 'ok' (a yes only
 * to a question), 'out' (take them out), 'go' (the page stays with its marks: go on with it, or something said of the numbers that
 * is not plainly a yes, a no above all), or null when it says anything else as well: another wish, a number by name, a link. Then
 * the agent reads it. Nobody's yes is made up: 'use', 'yes' and 'ok' are the whole message, word for word, or they are not given.
 */
export function answerToNoSource(message) {
  const words = plain(message).trim().replace(/(?<!\p{L})([nj])'/gu, '$1e ')
  if (!words || words.length > 240 || /\d|https?:|www\.|\?/.test(String(message))) return null
  const has = (pattern) => { pattern.lastIndex = 0; return pattern.test(words) }, nothing = (left) => !/\p{L}/u.test(left)
  if (has(ANOTHER)) return null
  if (nothing(gone(words, USE, GO, YES, OK, COURTESY))) {
    if (has(USE)) return 'use'
    if (has(GO)) return 'go'
    if (has(YES)) return 'yes'
    if (has(OK)) return 'ok'
  }
  if (!nothing(gone(words, LATER, OUT, USE, GO, YES, OK, COURTESY, AGAINST, AROUND, TALK))) return null
  // ("no, take them out" says so; "no los quite" says the opposite)
  if (has(OUT)) { AGAINST.lastIndex = 0; return AGAINST.test(gone(words.replace(/^(?:no|nope|non|nein|nao)\s*[,.;!:-]+\s*/, ''), OUT, NO_SOURCE)) ? 'go' : 'out' }
  return [LATER, USE, GO, YES, OK, AGAINST, TALK].some(has) ? 'go' : null
}

/** The newest message that asked for an infographic, or null. history: [{ message, reply }], the newest last. */
export const lastInfographicAsk = (history) => (history ?? []).findLast((turn) => namesInfographic(turn?.message))?.message ?? null

/**
 * The infographic a talk was about when the numbers of it were asked about: the message that asked for it, where nothing
 * but answers was said since. history: [{ message, reply, files }], the newest last. → the words, or null
 */
export function infographicBefore(history = []) {
  for (const turn of history.toReversed()) {
    const words = String(turn?.message ?? '')
    // (what a file said is not in the talk: the agent goes on with that one)
    if (turn?.files) return null
    if (namesInfographic(words)) return words
    if (!answerToNoSource(words)) return null
  }
  return null
}

// ---------- what the person is told ----------

const count = (n, one, many) => (n === 1 ? one : many.replace('{n}', String(n)))
const SAID = {
  drawn: {
    en: (n) => `It's drawn. ${count(n, 'One number on it has no source yet and is marked. You can say "use it as it is", tell me where it comes from, or say "take it out".', '{n} numbers on it have no source yet and are marked. You can say "use them as they are", tell me where they come from, or say "take them out".')}`,
    es: (n) => `Ya está dibujada. ${count(n, 'Un número aún no tiene fuente y está marcado. Puedes decir «úsalo como está», decirme de dónde sale o decir «quítalo».', '{n} números aún no tienen fuente y están marcados. Puedes decir «úsalos como están», decirme de dónde salen o decir «quítalos».')}`,
    fr: (n) => `C'est dessiné. ${count(n, "Un chiffre n'a pas encore de source et il est signalé. Vous pouvez dire « utilise-le tel quel », me dire d'où il vient ou dire « enlève-le ».", "{n} chiffres n'ont pas encore de source et ils sont signalés. Vous pouvez dire « utilise-les tels quels », me dire d'où ils viennent ou dire « enlève-les ».")}`,
    de: (n) => `Die Infografik ist gezeichnet. ${count(n, 'Eine Zahl hat noch keine Quelle und ist markiert. Sag „verwende sie so“, nenn mir die Quelle oder sag „nimm sie raus“.', '{n} Zahlen haben noch keine Quelle und sind markiert. Sag „verwende sie so“, nenn mir die Quellen oder sag „nimm sie raus“.')}`,
    pt: (n) => `Está desenhado. ${count(n, 'Um número ainda não tem fonte e está marcado. Você pode dizer "use-o como está", me dizer de onde vem ou dizer "tire-o".', '{n} números ainda não têm fonte e estão marcados. Você pode dizer "use-os como estão", me dizer de onde vêm ou dizer "tire-os".')}`,
  },
  used: {
    en: () => 'Here it is without the marks. A line at the foot of the page says that these figures have no source and that you approved them.',
    es: () => 'Aquí está sin las marcas. Una línea al pie de la página dice que esas cifras no tienen fuente y que tú las aprobaste.',
    fr: () => "La voici sans les marques. Une ligne en bas de la page dit que ces chiffres n'ont pas de source et que vous les avez approuvés.",
    de: () => 'Hier ist sie ohne die Markierungen. Eine Zeile am Fuß der Seite sagt, dass diese Zahlen keine Quelle haben und dass du sie freigegeben hast.',
    pt: () => 'Aqui está sem as marcas. Uma linha no pé da página diz que esses números não têm fonte e que você os aprovou.',
  },
  out: {
    en: (n) => (n ? `Here it is without the numbers that have no source, except ${count(n, 'one', '{n}')} that the headline needs: give me another headline, or its source.` : 'Here it is without the numbers that have no source.'),
    es: (n) => (n ? `Aquí está sin los números que no tienen fuente, salvo ${count(n, 'uno', '{n}')} del título: dame otro título o su fuente.` : 'Aquí está sin los números que no tienen fuente.'),
    fr: (n) => (n ? `La voici sans les chiffres qui n'ont pas de source, sauf ${count(n, 'un', '{n}')} dans le titre : donnez-moi un autre titre ou sa source.` : 'La voici sans les chiffres qui n\'ont pas de source.'),
    de: (n) => (n ? `Hier ist sie ohne die Zahlen, die keine Quelle haben, bis auf ${count(n, 'eine', '{n}')} in der Überschrift: Nenn mir eine andere Überschrift oder die Quelle.` : 'Hier ist sie ohne die Zahlen, die keine Quelle haben.'),
    pt: (n) => (n ? `Aqui está sem os números que não têm fonte, menos ${count(n, 'um', '{n}')} do título: me dê outro título ou a fonte.` : 'Aqui está sem os números que não têm fonte.'),
  },
  little: {
    en: () => 'Without those numbers there would be nothing left on the page, so it stands as it was. Tell me where they come from, or ask for it in words, such as "explain it in steps, with no numbers".',
    es: () => 'Sin esos números no quedaría nada en la página, así que sigue como estaba. Dime de dónde salen o pídela en palabras, por ejemplo «explícalo en pasos, sin números».',
    fr: () => "Sans ces chiffres il ne resterait rien sur la page, elle reste donc telle quelle. Dites-moi d'où ils viennent, ou demandez-la en mots, par exemple « explique-le en étapes, sans chiffres ».",
    de: () => 'Ohne diese Zahlen bliebe nichts auf der Seite, deshalb bleibt sie, wie sie war. Nenn mir die Quellen oder bitte um eine Seite in Worten, zum Beispiel „erklär es in Schritten, ohne Zahlen“.',
    pt: () => 'Sem esses números não sobraria nada na página, então ela continua como estava. Diga de onde vêm ou peça em palavras, por exemplo "explique em passos, sem números".',
  },
}
// (an answer is too short for spokenTo, which takes what it does not know for English)
const ANSWERS = Object.entries({
  en: "yes yeah sure ok okay please use keep leave them as they are it is take out remove drop without continue go on ahead the numbers we can after later full with fine",
  es: 'si claro vale usa usalos usalas usalo deja dejalos quita quitalos quitalas quitalo sin como estan sigue continua continue adelante numeros cifras luego despues',
  fr: "oui utilise utilisez garde laisse les enleve enlevez retire sans tels quels continue continuez vas-y chiffres apres ensuite d'accord",
  de: 'ja verwende nutze nimm lass sie so raus weg ohne weiter mach zahlen danach spater bitte wie sind',
  pt: 'sim claro use use-os use-o usa deixe deixa tire tire-os tire-o sem como estao continue continua prossiga numeros depois tudo',
}).map(([lang, words]) => [lang, new Set(words.split(' '))])
/** The language somebody is told about their page in: that of their words, or the page's own where they leave it open ("continue", a bare topic). */
function toldIn(said, page) {
  const words = plain(String(said ?? '').replace(/^\s*(?:make|create|draw)\s+(?:an?\s+)?infographic\s+(?:about|from|on)\s+/i, '')), lang = spokenTo(words)
  // (a page in a language these words are not said in, an Italian one: in English)
  if (lang !== 'en') return page && !SAID.drawn[String(page).slice(0, 2).toLowerCase()] ? 'en' : lang
  const all = words.match(/[\p{L}'-]+/gu) ?? [], scores = ANSWERS.map(([id, list]) => [id, all.filter((word) => list.has(word)).length]), best = Math.max(...scores.map(([, n]) => n))
  const own = String(page ?? '').slice(0, 2).toLowerCase(), open = scores.filter(([, n]) => n === best).map(([id]) => id)
  return open.includes(own) ? own : open[0]
}
/** kind: drawn (n: how many), used, out (n: how many stay, in the headline), little. said: the person's own words; page: the language of the page. */
export const noSourceSaid = (kind, { said = '', page = '' } = {}, n = 0) => SAID[kind][toldIn(said, page)](n)

/** Whether a reply told of numbers with no source, or asked about them (as it did before they were drawn with their marks). */
export const toldOfNoSource = (reply) => /\bno sources?\b|\bwithout (?:a |any )?sources?\b|\bno tienen? fuente|\bsin fuentes?\b|\bpas (?:encore )?de source|\bsans source|\bkeine quelle|\bohne quelle|\bnao tem fonte|\bsem fonte/.test(plain(reply))

// ---------- the page without them ----------

const LEAST = { stat: 1, bar: 2, ring: 1, funnel: 2, process: 2, timeline: 2 }
const LISTS = ['items', 'steps', 'events', 'stages']
const DRAWN = new Set([...Object.keys(LEAST), 'segmented', 'comparison'])

/**
 * A page's content with its unsourced numbers taken out: each item, stage and cell that is such a number, each sentence
 * that prints one, and a section left with too little to show. A poster whose lines print one is laid out from its
 * sections instead. → { content, left: how many stay (the headline prints them), empty: nothing is left to show }
 */
export function withoutUnsourced(content) {
  const facts = new Map((content?.facts ?? []).map((fact) => [fact.id, fact])), none = (ref) => needsOk(facts.get(ref?.fact))
  const says = (text) => saysUnsourced(text, facts)
  const clean = (item) => { const { note, ...rest } = item; return note === undefined || says(note) ? rest : { ...rest, note } }
  const sections = (content?.sections ?? []).flatMap((section) => {
    const { heading, ...rest } = section, data = section.data ?? {}, kept = { ...(heading !== undefined && says(heading) ? rest : section) }
    if (section.kind === 'hero') {
      const printed = labelFacts(data).some((fact) => none({ fact })) || (data.labels ?? []).some(says)
      const { pieces: _pieces, labels: _labels, paper: _paper, ...bare } = data
      return [printed ? { ...kept, data: bare } : kept]
    }
    // (a page's own lines: the headline stays, and is counted below)
    if (section.kind === 'title') return [{ ...kept, data: Object.fromEntries(Object.entries(data).filter(([key, text]) => key === 'title' || !says(text))) }]
    if (section.kind === 'footer') return [{ ...kept, data: clean(data) }]
    if (section.kind === 'callout') {
      if (says(data.text)) return []
      const { value, ...words } = clean(data)
      return [{ ...kept, data: value && !none(value) ? { ...words, value } : words }]
    }
    // parts of a whole: without one of them they are no whole
    if (section.kind === 'segmented') return none(data.total) || (data.items ?? []).some(({ value, label }) => none(value) || says(label)) ? [] : [kept]
    if (section.kind === 'comparison') {
      if ((data.columns ?? []).some(({ label }) => says(label))) return []
      const rows = (data.rows ?? []).filter(({ label }) => !says(label)).map((row) => ({ ...row, cells: (row.cells ?? []).map((cell) => (none(cell?.value) || says(cell?.text) ? { ...UNSOURCED_CELL } : cell)) }))
        .filter(({ cells }) => cells.some((cell) => !(cell?.mark === 'text' && cell.text === UNSOURCED_CELL.text)))
      return rows.length ? [{ ...kept, data: { ...data, rows } }] : []
    }
    const key = LISTS.find((name) => Array.isArray(data[name]))
    if (!key) return [kept]
    const list = data[key].flatMap((item) => {
      if (says(item?.label) || says(item?.when)) return []
      const { value, ...words } = clean(item)
      if (!none(value) && !none(item.of)) return [value === undefined ? words : { ...words, value }]
      // an event is still one without its number; an item that is its number is not
      return section.kind === 'timeline' ? [words] : []
    })
    if (list.length < (LEAST[section.kind] ?? 1)) return []
    const { highlight, ...others } = data
    return [{ ...kept, data: { ...others, ...(highlight !== undefined && list.length === data[key].length && { highlight }), [key]: list } }]
  })
  const { subtitle, kicker, ...page } = content
  const next = { ...page, ...(subtitle !== undefined && !says(subtitle) && { subtitle }), ...(kicker !== undefined && !says(kicker) && { kicker }), sections, ...(says(content.keyMessage) && { keyMessage: content.title }) }
  const used = new Set(factRefs(sections).map(({ fact }) => fact))
  next.facts = (content?.facts ?? []).filter((fact) => used.has(fact.id) || (needsOk(fact) && [content.title, ...sections.filter(({ kind }) => kind === 'title').map(({ data }) => data?.title)].some((text) => saysUnsourced(text, new Map([[fact.id, fact]])))))
  return { content: next, left: unsourcedIds(next).length, empty: !sections.some(({ kind }) => DRAWN.has(kind)) }
}
