// Two ways people name a presentation or an infographic that the sentence readers don't know: what it is about first ("global warming
// infographic", "Vulkan-Präsentation"), and PowerPoint for the presentation itself ("powerpoint about bees"). Pure.

const ASKING = "(?:(?:please|pls|hi|hey|can you|could you|i need|i want|i would like|i['’]d like|we need|we want|make|create|build|design|write|prepare|generate|draft|put together|do|give|me|us|an?|one|another|some|new|short|quick|simple|nice|small|little|good|great|modern|professional|bitte|ich brauche|wir brauchen|mache?|erstelle?|mir|uns|eine?n?|kurze?|neue?|por favor|necesito|necesitamos|quiero|haz|hazme|crea|créame|una?|breve|preciso de|quero|faça|faz|crie|uma?|il me faut|je veux|je voudrais|j['’]ai besoin d['’]|fais|fais-moi|crée|crée-moi|une?|per favore|mi serve|ho bisogno di|vorrei|voglio|fammi|creami)[ ,]+|j['’]ai besoin d['’])"
const OFFICE = '(?:power ?point|pptx?)(?: (?:presentation|slides|slide deck|deck|präsentation|vortrag))?'
const NOUNS = { presentation: 'presentations?|pitch deck|slide deck|slide ?show|slides|deck|präsentation|presentación|apresentação|présentation|presentazione', infographic: 'infographics?|infografik|infografía|infográfico|infographie|infografica' }
const ORDERS = 'delete|remove|open|show|find|export|upload|download|share|send|print|update|fix|edit|change|check|review|finish|present|play|import|convert|translate|add|move|rename|copy|duplicate|save|close|view|see|insert|attach|embed|löschen?|öffnen?|importiere?n?|exportiere?n?|speicher[en]?n?|teilen?|zeigen?|lade|hochladen|importar?|exportar?|sub(?:ir|e)|carg(?:ar|a)|abr(?:ir|e|a)|guard(?:ar|a)|borrar?|eliminar?|compart(?:ir|e)|convert(?:ir|er|e)|baix(?:ar|e|a)|carreg(?:ar|ue|a)|salv(?:ar|e|a)|apag(?:ar|ue|a)|exclu(?:ir|a|i)|compartilh(?:ar|e|a)|import(?:er|e|ez|are)|export(?:er|e|ez|are)|ouvr(?:ir|e|ez)|télécharge[rz]?|enregistre[rz]?|supprime[rz]?|partage[rz]?|converti[rst]?|apr(?:ire|i)|caric(?:are|a)|scaric(?:are|a)|salvare|eliminare|condivid(?:ere|i)|converti(?:re)?'
const QUESTIONS = 'how|what|where|why|when|who|is|are|does|did|do (?:you|i|we)|can (?:i|we)|could (?:i|we)|may i|should|kann (?:ich|man|ihr)|könn(?:t ihr|en wir)|wie|gibt es|geht|puedo|se puede|cómo|hay|posso|dá para|como|tem como|puis-je|peut-on|est-ce que|comment|si può|come|c[\'’]è'
const DOES = new RegExp(`^(?:${ORDERS}|${QUESTIONS}|use|turn|start|stop)(?!\\p{L})`, 'iu')
const POINTS = /(?<!\p{L})(?:this|it|these|that|those|into|as|to|in|from|dies\p{L}*|est[aeo]s?|ce|cette|quest[aeio])(?!\p{L})/iu
const EMPTY = /(?<!\p{L})(?:an?|the|my|our|your|new|old|short|quick|simple|nice|good|great|modern|small|big|long|little|professional|online|free|another|first|last|next|cool|fun|beautiful|best|better|one|some|second|other|whole|same|blank|empty|und|eine?|meine?|unsere?|neue?|mi|una?|la|el|minha|uma|ma|une|mia)(?!\p{L})/giu
// what kind of one it is, for whom, how long or how: none of it says what it is about
const KIND = /(?<!\p{L})(?:pitch|sales|board|investors?|startup|company|corporate|business|team|client|customer|executive|student|class|school|kids?|photo|video|picture|image|animated|interactive|vertical|horizontal|portrait|landscape|square|tall|wide|funny|serious|formal|informal|fancy|colou?rful|dark|light|bright|neon|minimal(?:ist)?|clean|visual|creative|stunning|engaging|final|draft|rough|detailed|brief|full|complete|basic|advanced|weekly|monthly|quarterly|annual|yearly|keynote|powerpoint|timeline|comparison|statistical|minutes?|mins?|hours?|pages?|slides?|steps?|a4|hd|4k|kurz\p{L}*|lang\p{L}*|lustig\p{L}*|schön\p{L}*|einfach\p{L}*|klein\p{L}*|animiert\p{L}*|firmen|corta|larga|divertida|bonita|breve|curta|longa|courte|longue|drôle|jolie|corta|lunga|divertente|\d+)(?!\p{L})/giu
// what a presentation is called where the words around it are another language's
const IN = [[/^(?:\s*(?:über|zum|zur|zu|für)(?!\p{L}))/iu, 'Präsentation'], [/^\s*(?:sur|pour)(?!\p{L})/iu, 'présentation'], [/^\s*(?:su|sul|sull[aeo]|sui|per)(?!\p{L})/iu, 'presentazione'], [/^\s*(?:sobre|acerca de|para)(?!\p{L})/iu, 'presentación']]
const PT = /(?<!\p{L})(?:uma|crie|faça|quero|preciso|o|os|as|do|dos|das|no|na)(?!\p{L})|[ãõ]|ção/iu
const PPT = new RegExp(`^(?<lead>(?:[^\\n.!?:;]{0,80}? )?)(?<name>${OFFICE})(?<after>\\s*[.!?]*$|\\s+(?:please|bitte)[.!]*$|\\s*[:.]\\s+\\S.*$|\\s+(?:about|on|for|of|covering|explaining|über|zum|zur|zu|für|sobre|acerca de|para|sur|pour|sul|sull[aeo]|sui|su|per)\\s+\\S.*$)`, 'isu')
const HYPHEN = new RegExp(`^(?<lead>[^\\n.!?:;]{0,60}?\\p{L}{3,})-(?<name>präsentation|infografik)(?=\\s*[.!]*$)`, 'iu')
const ASKS = new RegExp(`^${ASKING}*$`, 'iu'), ASKED = new RegExp(`^${ASKING}*`, 'iu')
const isTopic = (words) => Boolean(words) && words.split(/\s+/).length <= 7 && !DOES.test(words) && !POINTS.test(words) && /[\p{L}\d]{2,}/u.test(words.replace(EMPTY, ' ').replace(KIND, ' '))

/** The words with "PowerPoint" put as a presentation, where that is what they ask for; "open my PowerPoint file" stays as it is. */
export function spelledOut(text) {
  const words = String(text ?? '')
  const joined = HYPHEN.exec(words)
  if (joined) return `${joined.groups.lead} ${words.slice(joined.groups.lead.length + 1)}`
  const found = PPT.exec(words)
  if (!found) return words
  const { lead, name, after } = found.groups, rest = lead.replace(ASKED, '').trim(), ends = /^\s*(?:(?:please|bitte)?\s*[.!?]*)$/iu.test(after)
  if (!ASKS.test(lead) && !(ends && !DOES.test(lead) && (isTopic(rest) || onlyKind(rest)))) return words
  const noun = IN.find(([join]) => join.test(after))?.[1] ?? 'presentation'
  return lead + (noun === 'presentación' && PT.test(lead + after) ? 'apresentação' : noun) + words.slice(lead.length + name.length)
}

const onlyKind = (words) => Boolean(words) && words.split(/\s+/).length <= 7 && !DOES.test(words) && !POINTS.test(words) && !/[\p{L}\d]/u.test(words.replace(EMPTY, ' ').replace(KIND, ' ').replace(/(?<!\p{L})(?:for|and|with|und|für|y|para|e|et|pour|per)(?!\p{L})/giu, ' '))
function before(text, id) {
  const nouns = NOUNS[id], words = String(text ?? '').trim()
  const found = nouns && !DOES.test(words) && new RegExp(`^(?<lead>[^\\n.!?:;]{2,100}?)[ ](?<name>${nouns})(?:,? (?:please|bitte|por favor))?[.!]*$`, 'iu').exec(words)
  return found ? { topic: found.groups.lead.replace(ASKED, '').trim(), name: found.groups.name } : null
}
/**
 * What a presentation or an infographic is about where that stands before its name: { topic } ("global warming infographic" → "global
 * warming"), { whole } where how it should be stands there too ("bakery pitch deck", "5 minute volcano presentation"), or null.
 */
export function topicFirst(text, id) {
  const found = before(text, id)
  if (!found || !isTopic(found.topic)) return null
  return /^pitch deck$/i.test(found.name) || new RegExp(KIND.source, 'iu').test(found.topic) ? { whole: `${found.topic} ${found.name}` } : { topic: found.topic }
}
/** Whether all that stands before its name is what kind of one it is: "investor pitch deck", "funny presentation". */
export const namesNoTopic = (text, id) => { const found = before(text, id); return Boolean(found) && onlyKind(found.topic) }
/** Whether some words do something with one there is, or ask about it: "open my presentation", "delete flyer", "how do I share a deck". names: what it is called. */
export function ordersOther(text, names) {
  const words = String(text ?? '').trim()
  if (words.length > 200) return false
  const one = names.map((name) => name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')
  const some = '(?:(?:an?|the|my|our|your|this|that|new|old|last|first|all|eine?n?|die|das|den|meine?n?|unsere?n?|la|el|una?|mi|a|o|minha|uma|ma|mon|une|le|il|lo|mia|una) )*'
  return new RegExp(`^(?:(?:please|can you|could you|bitte|por favor|per favore) )*(?:(?:${ORDERS}) (?:me )?|(?:${QUESTIONS}) (?:(?:do|can|should|i|you|we|to|ich|man|je|on) )*(?:(?:${ORDERS}) )?)${some}(?:${one})s?(?: (?:file|from \\S+|to \\S+))?[.!?]*$`, 'iu').test(words)
}
