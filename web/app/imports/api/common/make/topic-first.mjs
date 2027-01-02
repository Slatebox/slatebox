// Two ways people name a presentation or an infographic that the sentence readers don't know: what it is about first ("global warming
// infographic", "Vulkan-Präsentation"), and PowerPoint for the presentation itself ("powerpoint about bees"). Pure.
// Read by its words: without its name, the words that ask for it, and what kind of one it is, only what is left over can be what it is
// about. Wherever that is not sure, the words go on as they were typed.

const set = (words) => new Set(words.trim().split(/\s+/))
const fold = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const tokens = (text) => fold(text).match(/\p{L}+|\d+/gu) ?? []

// asking for one, and making it, in every form (no accents: the words are folded)
const ASKING = set(`please pls plz hi hey hello can could may might would should you i we me us let lets s ll d m like want need have has had got get gotta to must make makes making made create creating build building design write prepare
  preparing generate produce put together do doing give giving start begin help a an some
  bitte ich wir brauche brauchen mochte mochten hatte hatten gern gerne will wollen wurde muss mussen soll sollen kann kannst konnen konntest du mir uns mach mache machen mochtest erstell erstelle erstellen schreibe schreiben baue bauen gestalte gestalten vorbereiten halten hilf ein eine einen einer zu
  por favor quiero queremos quisiera necesito necesitamos tengo tenemos debo debemos que puedo puedes podemos nos haz hazme hacer haga crea creame crear prepara preparar disena disenar dar un una ayudame ayuda
  preciso precisamos quero gostaria tenho temos de posso pode podes podemos faca faz fazer crie cria criar elabore elaborar uma um ajude
  je nous voudrais voudrions aimerais veux voulons dois devons ai avons j besoin il faut fais faites faire cree creer creez prepare preparer puis peux peut pouvez tu vous te plait si une aide moi
  per favore mi serve ho bisogno di vorrei voglio vogliamo devo dobbiamo puoi fammi fai fare creami creare preparare aiutami realizzare realizar realiser`)
// (the first word of many a topic as well: "design thinking", "start menu", "will power")
const EITHER = set('design start build building may might will have must like help making creating giving let d s m')
const SMALL = set(`the my our your his her their this that and or for with of on about in at by new old another first second last next other one whole same blank empty
  und der die das den dem mein meine meinen unser unsere neue neuen neues fur mit noch
  mi mis nuestra nuestro la el los las y o para con nueva nuevo otra
  minha meu nossa nosso a os as e nova novo outra
  ma mon notre le les l du des et pour avec nouvelle nouveau autre
  mia mio nostra nostro lo gli i per nuova nuovo altra`)
// what kind of one it is, for whom, how long, how, and for when: none of it says what it is about
const KIND = set(`two three four five six seven eight nine ten twenty thirty professional product seed round entreprise empresa azienda pitch sales board investor investors startup startups company corporate business team client clients customer customers executive student students class school kid kids photo video picture image animated interactive vertical horizontal portrait landscape square tall wide
  funny serious formal informal fancy colorful colourful dark light bright neon minimal minimalist clean visual creative stunning engaging interesting amazing awesome catchy cute elegant final draft rough detailed brief full complete basic advanced weekly monthly quarterly annual yearly keynote powerpoint ppt
  timeline comparison statistical a4 hd quick simple easy nice good great modern small big long short little online free cool fun beautiful best better perfect crash beginner beginners free work real really very super
  today tomorrow tonight now asap week month monday tuesday wednesday thursday friday saturday sunday
  heute morgen woche montag dienstag mittwoch donnerstag freitag samstag sonntag firmen arbeit schule klasse kunden
  hoy manana semana lunes martes miercoles jueves viernes corta corto larga largo divertida bonita breve sencilla simple facil rapida moderna empresarial corporativa profesional creativa formal escolar animada interactiva completa clase trabajo
  hoje amanha curta curto longa longo simples facil bonita empresarial profissional criativa interativa aula trabalho
  aujourd hui demain courte court longue long drole jolie belle moderne professionnelle professionnel creative animee interactive complete classe travail
  oggi domani lunga lungo bella semplice professionale creativa aziendale divertente animata interattiva scolastica lavoro verticale orizzontale verticales`)
const KIND_STEM = /^(?:kurz|lang|lustig|schon|einfach|klein|gross|animiert|modern|professionell|kreativ|interaktiv|vertikal|horizontal|schlicht)(?:e[nrms]?)?$/
const UNIT = /^(?:minutes?|mins?|hours?|pages?|slides?|steps?|minuten|stunden|seiten|folien|minutos?|horas?|paginas?|heures?|minuti|ore|pagine)$/
// "persuasive", "educational", "moderne": how it is, most likely, and not what it is about
const LIKE_HOW = /(?:ive|ful|ous|ish|able|ible|ional|less)$/
// doing something with one there is
const ORDERS = set(`delete remove open show find export upload download share send print update fix edit change check review finish present play import convert translate add move rename copy duplicate save close view see insert attach embed use turn stop practice practise rehearse
  schedule cancel record grade rate improve redesign summarize summarise submit explain compare read watch join attend cite
  losche loschen offne offnen importiere importieren exportiere exportieren speichere speichern teile teilen zeige zeigen lade laden herunterladen hochladen bearbeiten andern drucken senden ubersetzen kopieren finden uben ansehen umwandeln
  importar exportar subir sube cargar carga abrir abre abra guardar guarda borrar borra eliminar elimina compartir comparte convertir descargar descarga editar edita enviar envia imprimir traducir copiar ver mostrar muestra
  baixar baixe baixa carregar carregue salvar salve apagar apague excluir exclua compartilhar compartilhe converter mostre traduzir
  importer exporter ouvrir ouvre ouvrez telecharger telecharge enregistrer enregistre supprimer supprime partager partage modifier envoyer imprimer traduire copier voir montre montrer
  importare importa esportare esporta aprire apri caricare carica scaricare scarica salvare salva eliminare cancella cancellare condividere condividi convertire modificare inviare stampare stampa tradurre copiare vedere mostra mostrare`)
const QUESTION = /^(?:how|what|whats|where|why|when|which|who|whose|is|are|was|does|did|do (?:you|i|we|they)|should|wie|was|wo|warum|wann|welche\p{L}*|gibt es|geht|como|cual|cuanto|donde|por que|hay|se puede|da para|tem como|qual|quanto|onde|comment|pourquoi|quel\p{L}*|combien|est ce|qu|come|cosa|perche|quale|dove|c e|si puo)(?!\p{L})/u

const NOUNS = {
  presentation: 'presentations?|pitch decks?|slide decks?|slide ?shows?|slides|decks?|präsentation(?:en)?|presentación|presentacion|apresentação|apresentacao|présentation|presentazione',
  infographic: 'infographics?|infografik(?:en)?|infografía|infografia|infográfico|infografico|infographie|infografica',
  course: 'courses?|kurs|curso|cours|corso',
}
// (in Spanish, Portuguese, French and Italian what it is about never stands before the name)
const TOPIC_FIRST = /^(?:presentations?|pitch decks?|slide decks?|slide ?shows?|slides|decks?|präsentation(?:en)?|infographics?|infografik(?:en)?)$/iu
const NAME = Object.fromEntries(Object.entries(NOUNS).map(([id, nouns]) => [id, new RegExp(`(?<!\\p{L})(?:${nouns})(?!\\p{L})`, 'iu')]))

const isKind = (word, before) => KIND.has(word) || KIND_STEM.test(word) || UNIT.test(word) || (/^\d+$/.test(word) && before)
/** Whether nothing is left once the words that ask, the small ones and what kind of one it is are gone. */
const nothingLeft = (words) => words.every((word, at) => ASKING.has(word) || SMALL.has(word) || isKind(word, UNIT.test(words[at + 1] ?? '')))

/** What they want with one: { does } something else than making it, { none } said of what it is about, { topic }, { whole } phrase, or null where that is not sure. */
function wishIn(text, id) {
  const words = String(text ?? '').trim(), name = words.length <= 160 && NAME[id]?.exec(words)
  if (!name) return null
  const all = tokens(words), before = words.slice(0, name.index).trim(), after = words.slice(name.index + name[0].length)
  const said = [...tokens(before), ...tokens(after)], asks = said.findIndex((word) => !ASKING.has(word) && !SMALL.has(word))
  // (German puts the order last: "Präsentation löschen"; "a course about how to edit" and "climate change infographic" are wishes)
  const behind = tokens(after), ends = ORDERS.has(behind.at(-1)) && behind.length <= 2 && !/^(?:about|on|of|for)$/.test(behind[0]) && (behind.length === 1 || SMALL.has(behind[0]) || ASKING.has(behind[0]))
  if (QUESTION.test(all.join(' ')) || ORDERS.has(said[asks]) || ends || (said.includes('help') && said.includes('with'))) return { does: true }
  if (nothingLeft(said)) return { none: true }
  if (!TOPIC_FIRST.test(name[0]) || !/^(?:,? ?(?:please|pls|bitte))?[\s.!?]*$/iu.test(after) || /[\n.!?:;]/.test(before)) return null
  // the words that ask for it stand in front; what follows them, up to its name, is what it is about
  const parts = before.split(/\s+/), asking = (part) => { const its = tokens(part); return its.length > 0 && its.every((word) => ASKING.has(word)) }
  let from = 0
  while (from < parts.length && asking(parts[from])) from += 1
  const left = tokens(parts.slice(from).join(' '))
  // ("volcano presentation?" alone may ask anything; "can you make a volcano presentation?" asks for one)
  if (from === 0 && after.includes('?')) return null
  if (left.length === 0 || left.length > 7 || (from > 0 && EITHER.has(tokens(parts[from - 1]).at(-1)))) return null
  // ("rehearse a", "boss wants a": nothing asks or points in the middle of what something is about)
  const last = left.at(-1)
  if (ORDERS.has(left[0]) || SMALL.has(last) || ASKING.has(last) || left.some((word) => /^(?:i|we|you|me|us|it|this|these|those|into|as|from|to|a|an|make|create|wants?|needs?|asked|ich|wir|mir|uns|diese[rsn]?)$/.test(word))) return null
  if (left.every((word) => LIKE_HOW.test(word) || SMALL.has(word) || isKind(word)) || (/^(?:präs|infografik)/iu.test(name[0]) && left.every((word) => /e$/.test(word)))) return null
  const topic = parts.slice(from).join(' ')
  return /^pitch decks?$/i.test(name[0]) || left.some((word, at) => isKind(word, UNIT.test(left[at + 1] ?? ''))) ? { whole: `${topic} ${name[0]}` } : { topic }
}

/**
 * What a presentation or an infographic is about where that stands before its name: { topic } ("global warming infographic" → "global
 * warming"), { whole } where how it should be stands there too ("bakery pitch deck", "5 minute volcano presentation"), or null.
 */
export function topicFirst(text, id) { const wish = wishIn(text, id); return wish?.topic || wish?.whole ? wish : null }
/** Whether they ask for one and say nothing of what it is about: "can I have a presentation", "investor pitch deck", "presentación corta". */
export const namesNoTopic = (text, id) => Boolean(wishIn(text, id)?.none)
const IN_ITS = [['de', /präsentation|infografik/i], ['es', /presentación|infografía/i], ['pt', /apresentaç|infográfico/i], ['fr', /présentation|infographie/i], ['it', /presentazione|infografica/i]]
/** The language a presentation or an infographic is named in, where that is not English, or null. */
export const nameLang = (text) => IN_ITS.find(([, name]) => name.test(String(text ?? '').slice(0, 400)))?.[0] ?? null
/** Whether its name stands in the words. */
export const isNamed = (text, id) => Boolean(NAME[id]?.test(String(text ?? '')))
/** Whether some words do something with one there is, or ask about it: "open my presentation", "Flyer löschen", "how do I share a deck". names: what else it is called. */
export function ordersOther(text, id, names = []) {
  if (NAME[id]) return Boolean(wishIn(text, id)?.does)
  const words = tokens(String(text ?? '').slice(0, 200)).join(' ')
  const called = names.map((name) => tokens(name).join(' ')).sort((a, b) => b.length - a.length).find((name) => ` ${words.replace(/s$/, '')} `.includes(` ${name} `) || ` ${words} `.includes(` ${name} `))
  if (!called || String(text).length > 200) return false
  // (only its name and small words beside the order: "share the road poster" and "print shop flyer" are wishes)
  const rest = ` ${words} `.replace(new RegExp(` ${called}s? `), ' ').trim().split(' ').filter((word) => !SMALL.has(word) && !ASKING.has(word))
  return rest.length === 1 && ORDERS.has(rest[0])
}

// ---- PowerPoint, and a name with its topic in one word
const OFFICE = '(?:power ?point|pptx?)(?: (?:presentation|slides|slide deck|deck|präsentation|vortrag))?'
// what a presentation is called where the words around it are another language's
const IN = [[/^(?:\s*(?:über|zum|zur|zu|für)(?!\p{L}))/iu, 'Präsentation'], [/^\s*(?:sur|pour)(?!\p{L})/iu, 'présentation'], [/^\s*(?:su|sul|sull[aeo]|sui|per)(?!\p{L})/iu, 'presentazione'], [/^\s*(?:sobre|acerca de|para)(?!\p{L})/iu, 'presentación']]
const PT = /(?<!\p{L})(?:uma|crie|faça|quero|preciso|o|os|as|do|dos|das|no|na)(?!\p{L})|[ãõ]|ção/iu
const PPT = new RegExp(`^(?<lead>(?:[^\\n.!?:;]{0,80}? )?)(?<name>${OFFICE})(?<after>\\s*[.!?]*$|\\s+(?:please|bitte)[.!]*$|\\s*[:.]\\s+\\S.*$|\\s+(?:about|on|for|of|covering|explaining|über|zum|zur|zu|für|sobre|acerca de|para|sur|pour|sul|sull[aeo]|sui|su|per)\\s+\\S.*$)`, 'isu')
const HYPHEN = new RegExp(`^(?<lead>[^\\n.!?:;]{0,60}?\\p{L}{3,})-(?<name>präsentation|infografik)(?=\\s*[.!]*$)`, 'iu')

/** The words with "PowerPoint" put as a presentation, where that is what they ask for; "open my PowerPoint file" stays as it is. */
export function spelledOut(text) {
  const words = String(text ?? '')
  const joined = HYPHEN.exec(words)
  if (joined) return `${joined.groups.lead} ${words.slice(joined.groups.lead.length + 1)}`
  const found = PPT.exec(words)
  if (!found) return words
  const { lead, name, after } = found.groups, its = tokens(lead), ends = /^\s*(?:(?:please|bitte)?\s*[.!?]*)$/iu.test(after)
  const wish = ends ? wishIn(`${lead}presentation`, 'presentation') : null
  if (QUESTION.test(its.join(' ')) || !(nothingLeft(its) || wish?.topic || wish?.whole)) return words
  const noun = IN.find(([join]) => join.test(after))?.[1] ?? 'presentation'
  return lead + (noun === 'presentación' && PT.test(lead + after) ? 'apresentação' : noun) + words.slice(lead.length + name.length)
}
