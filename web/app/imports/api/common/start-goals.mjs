// What a person can make with Ask Slatebox, said once (owner 2026-12-06: "i have no notion of an infographic here? if i
// wanted to build an infographic...? seems it should be in the same conversation pane"). One list feeds three places:
//   - the empty slate's first turn (library/LibraryView.jsx FirstTurn): its goal chips, a few behind More…
//   - Ask Slatebox's words: an ask goal opens the conversation with its question, and the answer is sent as the goal's
//     message (goalMessage); free text that names a kind ("a poster about…", "slides on…", "a course about…") reaches
//     the same flow (makeRequest, and infographicAsk on the server)
//   - agents: describe's index lists the same kinds (MAKES, as `makes`), each with the methods it uses, so "what can you
//     make?" has one answer for people and agents (conversational parity)
// A kind a server has turned off (infographics without SLATEBOX_INFOGRAPHICS) is shown nowhere: not as a chip, not in
// describe. Pure: no Meteor, no React.

import { NEW_PRESENTATION, styleAsked } from './presentation-style-words.mjs'
import { MESSAGE_MAX, fitsWords } from './words-limit.mjs'
import { spelledOut } from './make/topic-first.mjs'

/**
 * The first turn's goals, in the order they show. kind:
 *   browse  opens the library at a group          open   opens a library entry
 *   say     fills the message box with `text`       build  opens the board builder
 *   ask     Slatebox asks `question`; the answer is sent as goalMessage(goal, answer) (nothing is made before it)
 * needs: 'infographics' shows only where infographics are on.
 */
export const START_GOALS = Object.freeze([
  Object.freeze({ id: 'plan', label: 'Plan work', kind: 'browse', group: 'plan' }),
  Object.freeze({ id: 'retro', label: 'Run a retro', kind: 'open', entry: 'retro' }),
  Object.freeze({
    id: 'infographic', label: 'Make an infographic', kind: 'ask', needs: 'infographics',
    question: 'What\'s it about? Paste facts, a link or a doc, or just name the topic.',
    placeholder: 'A topic, facts or a link',
  }),
  Object.freeze({
    id: 'presentation', label: 'Make a presentation', kind: 'ask',
    question: 'What\'s it about? Name the topic or paste your notes. I\'ll lay it out on the slate, then turn it into a presentation.',
    placeholder: 'A topic or your notes',
  }),
  Object.freeze({ id: 'flow', label: 'Draw a flow', kind: 'say', text: 'Intake → Review → Send a reply' }),
  Object.freeze({
    id: 'course', label: 'Build a course', kind: 'ask',
    question: 'What should people learn? Name the topic, or paste a link to your post or doc.',
    placeholder: 'A topic or a link',
  }),
  Object.freeze({ id: 'decide', label: 'Weigh a decision', kind: 'browse', group: 'decide' }),
  Object.freeze({ id: 'own', label: 'Build a board of my own', kind: 'build' }),
])

/** How many goals show before More… (the rest wrap behind it; a lone extra shows rather than hide behind More…). */
export const SHOWN_GOALS = 6

/**
 * The goals here, split: { shown, more }. on: { infographics } (infographics/flag.mjs infographicsHere()).
 * The same order everywhere, so a chip never moves between visits.
 */
export function startGoals(on = {}) {
  const here = START_GOALS.filter((goal) => goal.needs !== 'infographics' || on.infographics === true)
  if (here.length <= SHOWN_GOALS + 1) return { shown: here, more: [] }
  return { shown: here.slice(0, SHOWN_GOALS), more: here.slice(SHOWN_GOALS) }
}

// The infographic start chips (the first turn's "Make an infographic" and "Turn a picture or document into an
// infographic") wait for the infographic Keep fix (coordinator, train c11 next 2 gate, 2026-12-06): OFF unless a server
// turns them on with Meteor.settings.public.startGoals.infographic = true, ON on a preview server (settings.public.env
// dev, test or stage: the same envs as PREVIEW_ENVS in learn/library-courses/index.mjs, which also seeds the held
// built-ins there) so TEST walks see them. An explicit false turns them off anywhere. Typing "make an infographic" in
// Ask Slatebox is not a chip and is unchanged (infographics/flag.mjs still decides whether infographics exist at all).
export const INFOGRAPHIC_CHIP_PREVIEW_ENVS = Object.freeze(['dev', 'test', 'stage'])

/** pub: Meteor.settings.public. → whether the infographic start chips show (given infographics are on). */
export function infographicStartChipOn(pub) {
  // hidden everywhere (infographics/flag.mjs infographicsVisible: public.infographics.visible false) wins
  if (pub?.infographics?.visible === false) return false
  const set = pub?.startGoals?.infographic
  if (typeof set === 'boolean') return set
  return INFOGRAPHIC_CHIP_PREVIEW_ENVS.includes(pub?.env)
}

/** The chip gate as this page sees it (Meteor.settings.public). */
export const infographicStartChipHere = () => infographicStartChipOn(globalThis.Meteor?.settings?.public)

/** A goal by id (ask goals only reach the conversation this way). */
export const startGoal = (id) => START_GOALS.find((goal) => goal.id === id) ?? null

// "a doc" in the infographic question: the second way in, from "From a document or picture" (doc: true), asks for the
// document's words, which the infographic reads as its facts.
export const DOC_QUESTIONS = Object.freeze({
  infographic: 'Paste the document\'s text or a link to it, and I\'ll make an infographic from its facts.',
  presentation: 'Paste the document\'s text, and I\'ll lay it out on the slate, then turn it into a presentation.',
})

const URL_ONLY = /^https:\/\/\S+$/i
const tidy = (value) => String(value ?? '').replace(/\r\n?/g, '\n').trim()
// The answer to a goal's question goes out with a few words in front ("Make an infographic about "): a message has room for
// them beside all a person may say (words-limit.mjs MESSAGE_MAX), so a pasted document is never refused or cut for them.
// an answer to Build a course that already asks for one ("build a course on onboarding"), not one that only says the
// word ("golf courses for beginners" is a topic)
const COURSE_ASK = /^(?:please\s+)?(?:make|build|create|write|design|draft|start|put together|turn\s+(?:this|it|these|that|my\s+\S+)\s+into)\s+(?:me\s+|us\s+)?(?:an?\s+|the\s+)?(?:\S+\s+){0,2}?courses?\b/i

/**
 * The message an answer to an ask goal is sent as, in words Ask Slatebox already routes: an infographic ask
 * (server/methods/ai/exec-chat.mjs makes it with infographics.create), a presentation of a topic (makeRequest: drawn,
 * then presented), a course (chat-intents/course.mjs: the course builder's card). An answer that already says what it
 * wants ("an infographic comparing…") goes as typed. → '' for an empty answer.
 */
export function goalMessage(goal, answer) {
  const words = tidy(answer)
  if (!words) return ''
  const id = typeof goal === 'string' ? goal : goal?.id
  if (id === 'infographic') {
    if (infographicAsk(words)) return words
    return URL_ONLY.test(words) ? `Make an infographic from ${words}` : `Make an infographic about ${words}`
  }
  if (id === 'presentation') {
    if (/^(?:make|create|build)\s+(?:an?\s+)?(?:presentation|deck|slides)\b/i.test(words)) return words
    return `Make a presentation about ${words}`
  }
  if (id === 'course') {
    if (COURSE_ASK.test(words)) return words
    return /https:\/\//i.test(words) ? `Turn this into a course: ${words}` : `Make a course about ${words}`
  }
  return words
}

// ---- infographics in free text ------------------------------------------------------------------------------------
// An explicit ask for a new infographic ("make an infographic on ...", "a comparison infographic", "... as an
// infographic", "make a one-pager about ...", "a poster for ...", "a fact sheet on ..."): the conversation makes it
// with infographics.create itself, never leaving it to the model to choose (G1 run 2: the model drew "Make a comparison
// infographic: Miro vs Slatebox" as a table of notes). A change to the infographic on the slate ("make the
// infographic's title shorter") is the model's, with infographics.update. A one-pager, poster or fact sheet is an
// infographic only when it is asked to be made: "show the fact sheet" and "the poster on the wall" are not.
const NEW_INFOGRAPHIC = [
  /\b(?:an?|new|another|one)\s+(?:[\w'-]+\s+){0,3}infographics?\b/i,
  /\binfographics?\s+(?:on|about|of|for|from|comparing|showing|explaining|that)\b/i,
  /\b(?:make|create|build|design|draft|generate|turn\s+(?:this|it|these|that)\s+into|as)\s+(?:me\s+|us\s+)?(?:an?\s+|one\s+)?(?:[\w'-]+\s+){0,2}(?:one[-\s]?pagers?|posters?|fact\s?sheets?)\b/i,
]
const CHANGE_INFOGRAPHIC = /\b(?:change|update|edit|fix|rename|recolou?r|restyle|move|remove|delete|shorten|redo)\b[^.?!\n]{0,40}\bthe\s+(?:infographic|one[-\s]?pager|poster|fact\s?sheet)/i
/** Whether a message asks for a new infographic (an infographic, one-pager, poster or fact sheet). */
export const infographicAsk = (message) => !CHANGE_INFOGRAPHIC.test(String(message ?? '')) && (NEW_INFOGRAPHIC.some((re) => re.test(String(message ?? ''))) || Boolean(namedTopic(tidy(message).replace(/\s+/g, ' '), 'infographic')))

// ---- what a free-text ask makes -------------------------------------------------------------------------------------
// An order for a new one, like the present card on a slate with notes (NEW_PRESENTATION), once the polite opening is off.
const POLITE = /^(?:(?:hey|ok|okay|so)[,\s]+)*(?:(?:please|pls|kindly)\s+)?(?:(?:can|could|would|will)\s+(?:you|we|i)\s+(?:please\s+)?|i(?:'|’)?d\s+like\s+(?:you\s+)?to\s+|i\s+(?:want|need)\s+(?:you\s+)?to\s+|let(?:'|’)?s\s+|go\s+ahead\s+and\s+)?(?:please\s+)?/i
const isPresentation = (words) => NEW_PRESENTATION.test(words.replace(POLITE, ''))
// the first "about", "on"... and everything after it: a pasted document stays whole, never cut to its last lines
const ABOUT = /\b(?:about|on|for|covering|explaining|introducing|of)\s+(.{2,})$/is
// On an empty slate the thing itself is the order, as the page that reads them shows it ("pitch deck for my bakery", "I need a
// presentation for my class about volcanoes"), in the languages people write here. A talk or a speech is not: "talk about pricing with the team".
//   to: what the slate is written in, where that is not English; about: the words its topic follows; near: the other ones; this: not a topic
const WAYS = [
  { said: '(?:(?:i|we) (?:need|want)|(?:i|we) would like|(?:i|we)[\'’]d like) ', one: '(?:an?|one|some) ', like: 'new|short|quick|simple|small|little|nice|good|great|\\d{1,3}[- ](?:slide|minute|min|page|step)',
    it: 'presentation|pitch deck|slide deck|slide ?show|slides|deck', about: 'about|covering', near: 'on|for|of' },
  { to: 'German', said: '(?:bitte )?(?:mache?|erstelle?|gestalte|baue?|schreibe?|(?:ich|wir) (?:brauchen?|möchten?|will|wollen|hätten? gern)) (?:bitte )?(?:mir |uns )?(?:bitte )?', one: 'eine?n? ', like: '(?:kurz|neu|klein|einfach|schön|gut)e[nrs]?',
    it: 'präsentation|vortrag|referat|folien', info: 'infografik(?:en)?', course: '(?:online-?)?kurs|lernkurs|schulung', about: 'über|zum thema|zu dem thema|zum|zur|zu', near: 'für|von|vom', this: 'dies\\p{L}*' },
  { to: 'Spanish', said: '(?:por favor,? )?(?:haz(?:me|nos)?|cr[eé]a(?:me|nos)?|prep[aá]ra(?:me|nos)?|necesit(?:o|amos)|quiero|queremos|quisiera) ', one: '(?:una?|unas) ', like: 'breve|corta|nueva|buena',
    it: 'presentaci[oó]n|diapositivas', info: 'infograf[ií]a', course: 'curso|taller de formación', about: 'sobre|acerca de', near: 'para|del|de', this: 'est[aeo]s?' },
  { to: 'Portuguese', said: '(?:por favor,? )?(?:faça|faz|crie|cria|prepare|prepara|(?:preciso|precisamos) de|quero|queremos|queria) ', one: '(?:uma?|uns) ', like: 'breve|curta|nova|boa',
    it: 'apresenta[cç][aã]o|slides', info: 'infogr[aá]fico', course: 'curso', about: 'sobre', near: 'para|do|da|dos|das|de', this: '(?:est|ess)[ae]s?' },
  { to: 'French', said: '(?:(?:fais|faites|crée|créez|prépare|préparez)(?:[- ](?:moi|nous))?|je (?:veux|voudrais)|nous voulons|il (?:me|nous) faut|(?:j[\'’]ai|nous avons) besoin d[\'’]) ?', one: '(?:une|un|des) ', like: 'courte|petite|nouvelle|belle',
    it: 'pr[eé]sentation|diaporama|exposé', info: 'infographie', course: 'cours|formation', about: 'sur', near: 'pour|du|des|de', this: '(?:ce|cet|cette|ces|ceci|ça)' },
  { to: 'Italian', said: '(?:per favore,? )?(?:fa(?:i|mmi|cci)|crea(?:mi|ci)?|prepara(?:mi|ci)?|(?:ho|abbiamo) bisogno di|(?:mi|ci) serve|vorrei|voglio|vogliamo) ', one: '(?:una?|delle) ', like: 'breve|corta|nuova|bella',
    it: 'presentazione|diapositive|slide', info: 'infografica', course: 'corso', about: 'sull[aeo]|sul|sui|sugli|su', near: 'per|della|dello|del|dei|di', this: 'quest[aeio]' },
].map(({ to, said, one, like, it, info, course, about, near, this: these }) => ({
  to, starts: Object.fromEntries(Object.entries({ presentation: it, infographic: info, course }).filter(([, nouns]) => nouns).map(([kind, nouns]) =>
    [kind, new RegExp(`^(?<wish>${said})?(?<thing>(?:${one})?(?:(?:${like}) ){0,2}(?:${nouns}) (?<join>${about}|${near}) (?<rest>\\S.*))$`, 'isu')])),
  about: new RegExp(`^(?:${about})$`, 'iu'), then: new RegExp(`^(?<who>(?:[^\\s.,:;!?]+ ){1,5}?)(?:${about}) (?<topic>\\S.*)$`, 'isu'), these: these && new RegExp(`^${these}(?!\\p{L})`, 'iu'),
}))
// a time is when it is given, not what it is about; and "the deck for the board is due Friday" says something of one
const WHEN = /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow|next (?:week|month|year)|this (?:week|month|morning|afternoon|evening)|the (?:weekend|meeting))$/i
// the same of the other five: "Präsentation für Montag", "presentación para el lunes", and "Infografik von gestern löschen" orders something else
const WHEN_THERE = /^(?:(?:(?:nächste[nrs]?|diese[nrs]?|kommende[nrs]?) )?(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|woche|monat)|heute|morgen|gestern|(?:(?:el|este|esta|a|as|próxim[ao]|le|la|il) )?(?:próxim[ao] )?(?:lunes|martes|miércoles|jueves|viernes|sábado|domingo|(?:segunda|terça|quarta|quinta|sexta)(?:-feira)?|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)|hoy|mañana|hoje|amanhã|aujourd['’]hui|demain|oggi|domani)$/iu
const SAYS_OF_IT_THERE = /(?<!\p{L})(?:löschen|verschieben|ändern|bearbeiten|umbenennen|überarbeiten|kürzen|drucken|exportieren|verschicken|entfernen)$|^(?:[^\s.,:;]+ ){1,4}(?:ist|sind|war|waren|wird|werden|muss|müssen|soll|sollte|está|están|es|será|debe|estão|foi|deve|est|sont|sera|doit|è|sono|sarà|deve)(?!\p{L}).*$/iu
const SAYS_OF_IT = /^(?:[^\s.,:;]+ ){1,4}(?:is|was|are|were|went|will|needs|has|should|must)(?![\p{L}'’])/iu
// "for the board on our results": people, then the topic; "for my bakery on Main Street" is one topic
const PEOPLE_ON = /^(?<who>(?:[^\s.,:;!?]+ ){0,3}?(?:board|team|class|investors?|students?|pupils|parents|teachers|clients?|customers?|leadership|management|managers|colleagues|staff|boss|company|everyone|kids|children|council|committee|congregation|volunteers|donors)) on (?<topic>\S.*)$/isu
// (a wish may be for something on the drawing: "I want a slideshow of my photos", "I need a presentation about bees by Friday on the calendar")
const ON_THE_DRAWING = /(?<!\p{L})(?:by (?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|tonight|next week)|on (?:the|my|our|this) (?:calendar|board|slate|list|timeline|plan|canvas))(?!\p{L})/iu
const ELSEWHERE = /(?<!\p{L})(?:in|with|using|as) (?:an? )?(?:gamma|google)(?!\p{L})/iu
/** A presentation by its own name, and nothing that orders it; kind: or an infographic or a course, in another language than English. → { brief, to } or null */
export function namedTopic(words, kind = 'presentation') {
  for (const { to, starts, about, then, these } of WAYS) {
    const found = starts[kind]?.exec(words)?.groups
    if (!found) continue
    // (in English what may follow is known from the orders: "a deck on the back of the house drawing" is a place)
    if (!to && !NEW_PRESENTATION.test(`make ${found.thing}`)) return null
    if (!to && found.wish && (/^(?:on|of)$/i.test(found.join) || ON_THE_DRAWING.test(found.rest))) return null
    const rest = found.rest.trim().replace(/[.!?…]+$/, ''), after = about.test(found.join) ? null : (then.exec(rest) ?? (to ? null : PEOPLE_ON.exec(rest)))?.groups
    if (rest.length < 2 || these?.test(rest) || WHEN.test(rest) || (to && (WHEN_THERE.test(rest) || (!found.wish && !about.test(found.join) && SAYS_OF_IT_THERE.test(rest)))) || ELSEWHERE.test(rest) || (!to && !about.test(found.join) && SAYS_OF_IT.test(rest))) return null
    // (who it is for, then the topic: "for my class about volcanoes")
    return { brief: after ? `${after.topic}, ${found.join.toLowerCase()} ${after.who.trim()}` : rest, to }
  }
  return null
}
// "make three slides. One: the elevator ... Two: the party on Friday": what each says follows at once, and all of it is theirs; not "It should be about bees"
const THEIR_PARTS = /^[^.:;,]*?(?<![\p{L}-])(?:presentation|deck|slides?|slide ?show)\s*[.:;]\s*(?<parts>(?!(?:it|that|this|they|please|use|make|keep|in|with|about|on|for|of|covering)(?!\p{L}))\S.*)$/isu
const LABEL = /^(?:topic|subject|title|theme)\s*:\s*/iu
const COUNT = /(?<![\p{L}\d-])(?<n>two|three|four|five|six|seven|eight|nine|ten|[2-9]|1[0-2])[ -](?:[\p{L}-]+ )?slides?(?!\p{L})/iu
const OF_THIS = /^(?:this|the|my|our)\s+(?:slate|board|drawing|diagram|canvas|map)\b|^(?:this|it)$/i

/**
 * What a free-text message asks Ask Slatebox to make, where the usual routes need help: a presentation of a TOPIC on an
 * empty slate (presentations.create needs notes to present, so the topic is drawn first and presented after Keep).
 * → { kind: 'presentation', brief, draw, style?, near?, unknown? (presentation-style-words.mjs) } or null. Everything else routes as before (infographicAsk on the server,
 * chat-intents for courses, the present card on a slate with notes).
 *   empty: the slate holds no notes
 */
export function makeRequest(message, { empty = false } = {}) {
  const words = spelledOut(tidy(message).replace(/\s+/g, ' '))
  if (!words || !fitsWords(words, MESSAGE_MAX) || !empty) return null
  // the style they name goes with the presentation; words that may be the topic's own stay in it
  // ("neon presentation about tides": a look is read before the thing once it is asked for)
  const named = styleAsked(words), early = named ? null : styleAsked(`make a ${words}`)
  const asked = early?.style && !early.whole ? { ...early, rest: early.rest.replace(/^make an? /i, '') } : named
  const plain = asked ? asked.rest : words
  const ordered = isPresentation(plain), by = ordered ? null : namedTopic(asked?.whole ? words : plain)
  if (!ordered && !by) return null
  const said = asked?.whole ? words : plain, parts = ordered ? THEIR_PARTS.exec(said)?.groups.parts : null, about = ordered ? said.match(ABOUT) : null
  // ("Topic: bees. For the board." says what it is about, not what each one holds)
  const label = parts ? LABEL.exec(parts)?.[0] : null
  const brief = by ? by.brief : parts ? parts.slice(label?.length ?? 0).trim() : about ? about[1].trim().replace(/[.!?]+$/, '') : ''
  if (!brief || OF_THIS.test(brief)) return null
  const { style, near, unknown } = asked ?? {}
  return { kind: 'presentation', brief: brief.slice(0, 400), draw: presentationDraw(brief, by?.to, { parts: Boolean(parts) && !label, count: COUNT.exec(said)?.groups.n.toLowerCase() }), ...(style && { style }), ...(near && { near }), ...(unknown && { unknown }) }
}

/** What the drawing step of a presentation asks for: points worth presenting, grouped so each group is a step. to: what it is written in, when not English.
 *  parts: the brief says what each one holds. count: how many they asked for. */
export function presentationDraw(brief, to, { parts = false, count = '' } = {}) {
  const topic = tidy(brief)
  return `Draw a slate to present about ${topic}: a title note, then ${parts ? 'one section for each part named there, in that order and with what was said of it' : `${count || 'four to six'} sections`}, each a short heading with two or three key points beside it, connected in the order they would be presented.${to ? ` Write every note in ${to}.` : ''}`
}

// ---- for agents: describe's `makes` ------------------------------------------------------------------------------
/**
 * What Slatebox makes, as describe's index lists it (server/actions/client-render.mjs describeIndex, and the package's
 * port): each with the words a person says in Ask Slatebox and the methods an agent calls. A kind whose methods this
 * server does not list (infographics or designs while they are off) is left out there.
 */
export const MAKES = Object.freeze([
  Object.freeze({ id: 'diagram', label: 'Draw a diagram, flow or mind map', say: 'Draw our onboarding flow', methods: Object.freeze(['slates.create', 'slates.applyOperations']) }),
  Object.freeze({ id: 'board', label: 'Run a board (retro, plan, decision)', say: 'Add a retro', methods: Object.freeze(['components.list', 'slates.applyOperations']) }),
  Object.freeze({ id: 'infographic', label: 'Make an infographic (one-pager, poster, fact sheet)', say: 'Make an infographic about remote work', methods: Object.freeze(['infographics.create']) }),
  Object.freeze({ id: 'design', label: 'Design a page to print or send (flyer, invitation, newsletter, resume, menu, certificate, business card)', say: 'Make a flyer for our open day on October 3', methods: Object.freeze(['designs.starters', 'designs.start', 'designs.check']) }),
  Object.freeze({ id: 'presentation', label: 'Make a presentation (slides, deck)', say: 'Make a presentation about our Q3 plan', methods: Object.freeze(['slates.applyOperations', 'presentations.create']) }),
  Object.freeze({ id: 'course', label: 'Build a course', say: 'Make a course about photosynthesis', methods: Object.freeze(['courses.build.start']) }),
])

/** And this, where 3D is on (server/actions/client-render.mjs adds it when the server has solids.*). */
export const SOLID_MAKE = Object.freeze({ id: 'solid', label: 'Make a part or a model in 3D (CAD, laser cut, 3D print, games)', say: 'Make a bracket with two 5 mm holes and give me a STEP file', methods: Object.freeze(['slates.applyOperations', 'solids.check', 'solids.export']) })

/** MAKES as a server lists them: only kinds whose every method it has. methods: the method names it lists. */
export function listedMakes(makes, methods) {
  const have = new Set(methods)
  return (Array.isArray(makes) ? makes : []).filter((make) => Array.isArray(make?.methods) && make.methods.every((name) => have.has(name)))
    .map((make) => ({ id: make.id, label: make.label, say: make.say, methods: [...make.methods] }))
}
