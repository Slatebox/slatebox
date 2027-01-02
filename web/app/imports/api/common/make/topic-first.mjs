// Two ways people name a presentation or an infographic that the sentence readers don't know: what it is about first ("global warming
// infographic", "Vulkan-Präsentation"), and PowerPoint for the presentation itself ("powerpoint about bees"). Pure.

const ASKING = "(?:(?:please|pls|hi|hey|can you|could you|i need|i want|i would like|i['’]d like|we need|we want|make|create|build|design|write|prepare|generate|draft|put together|do|give|me|us|an?|one|another|some|new|short|quick|simple|nice|small|little|good|great|modern|professional|bitte|ich brauche|wir brauchen|mache?|erstelle?|mir|uns|eine?n?|kurze?|neue?|por favor|necesito|necesitamos|quiero|haz|hazme|crea|créame|una?|breve|preciso de|quero|faça|faz|crie|uma?|il me faut|je veux|je voudrais|j['’]ai besoin d['’]|fais|fais-moi|crée|crée-moi|une?|per favore|mi serve|ho bisogno di|vorrei|voglio|fammi|creami)[ ,]+|j['’]ai besoin d['’])"
const OFFICE = '(?:power ?point|pptx?)(?: (?:presentation|slides|slide deck|deck|präsentation|vortrag))?'
const NOUNS = { presentation: 'presentations?|pitch deck|slide deck|slide ?show|slides|deck|präsentation|presentación|apresentação|présentation|presentazione', infographic: 'infographics?|infografik|infografía|infográfico|infographie|infografica' }
const DOES = /^(?:delete|remove|open|show|find|export|download|share|send|print|update|fix|edit|change|check|review|finish|present|play|import|convert|translate|add|move|rename|copy|duplicate|save|start|stop|close|view|see|use|turn|how|what|where|why|when|who|is|are|lösche|öffne|zeige?|borra|abre|apaga|supprime|ouvre|elimina|apri)(?!\p{L})/iu
const POINTS = /(?<!\p{L})(?:this|it|these|that|those|into|as|to|in|from|dies\p{L}*|est[aeo]s?|ce|cette|quest[aeio])(?!\p{L})/iu
const EMPTY = /(?<!\p{L})(?:an?|the|my|our|your|new|old|short|quick|simple|nice|good|great|modern|small|big|long|little|professional|online|free|another|first|last|next|cool|fun|beautiful|best|better|one|some|second|other|whole|same|blank|empty|und|eine?|meine?|unsere?|neue?|mi|una?|la|el|minha|uma|ma|une|mia)(?!\p{L})/giu
// what a presentation is called where the words around it are another language's
const IN = [[/^(?:\s*(?:über|zum|zur|zu|für)(?!\p{L}))/iu, 'Präsentation'], [/^\s*(?:sur|pour)(?!\p{L})/iu, 'présentation'], [/^\s*(?:su|sul|sull[aeo]|sui|per)(?!\p{L})/iu, 'presentazione'], [/^\s*(?:sobre|acerca de|para)(?!\p{L})/iu, 'presentación']]
const PT = /(?<!\p{L})(?:uma|crie|faça|quero|preciso|o|os|as|do|dos|das|no|na)(?!\p{L})|[ãõ]|ção/iu
const PPT = new RegExp(`^(?<lead>(?:[^\\n.!?:;]{0,80}? )?)(?<name>${OFFICE})(?<after>\\s*[.!?]*$|\\s+(?:please|bitte)[.!]*$|\\s*[:.]\\s+\\S.*$|\\s+(?:about|on|for|of|covering|explaining|über|zum|zur|zu|für|sobre|acerca de|para|sur|pour|sul|sull[aeo]|sui|su|per)\\s+\\S.*$)`, 'isu')
const HYPHEN = new RegExp(`^(?<lead>[^\\n.!?:;]{0,60}?\\p{L}{3,})-(?<name>präsentation|infografik)(?=\\s*[.!]*$)`, 'iu')
const ASKS = new RegExp(`^${ASKING}*$`, 'iu'), ASKED = new RegExp(`^${ASKING}*`, 'iu')
const isTopic = (words) => Boolean(words) && words.split(/\s+/).length <= 7 && !DOES.test(words) && !POINTS.test(words) && /[\p{L}\d]{2,}/u.test(words.replace(EMPTY, ' '))

/** The words with "PowerPoint" put as a presentation, where that is what they ask for; "open my PowerPoint file" stays as it is. */
export function spelledOut(text) {
  const words = String(text ?? '')
  const joined = HYPHEN.exec(words)
  if (joined) return `${joined.groups.lead} ${words.slice(joined.groups.lead.length + 1)}`
  const found = PPT.exec(words)
  if (!found) return words
  const { lead, name, after } = found.groups, rest = lead.replace(ASKED, '').trim(), ends = /^\s*(?:(?:please|bitte)?\s*[.!?]*)$/iu.test(after)
  if (!ASKS.test(lead) && !(ends && isTopic(rest))) return words
  const noun = IN.find(([join]) => join.test(after))?.[1] ?? 'presentation'
  return lead + (noun === 'presentación' && PT.test(lead + after) ? 'apresentação' : noun) + words.slice(lead.length + name.length)
}

/** What a presentation or an infographic is about where that stands before its name: "global warming infographic" → "global warming", or null. */
export function topicFirst(text, id) {
  const nouns = NOUNS[id], found = nouns && new RegExp(`^(?<lead>[^\\n.!?:;]{2,100}?)[ ](?:${nouns})(?:,? (?:please|bitte|por favor))?[.!]*$`, 'iu').exec(String(text ?? '').trim())
  const topic = found?.groups.lead.replace(ASKED, '').trim() ?? ''
  return isTopic(topic) ? topic : null
}
