/**
 * What a person sees first. The page of readable sections comes before the agent's own poster, which is one more look; the
 * picture at its head is of the topic, or there is none; and no sentence on it speaks of the drawing. No Meteor here.
 */
import { autoHero, conceptOf, sectionsOf } from '../../imports/api/common/infographics/compile.mjs'
import { factMap } from '../../imports/api/common/infographics/model.mjs'
import { illustratedPlan } from '../../imports/api/common/infographics/plate.mjs'

/** The sceneId of a page with no fitting picture: no scene has it, so the page keeps its own head. */
export const NO_SCENE = 'none'

// What each scene can stand for, in the words of the topic. Only words that mean one thing: "data", "people", "plan" and "read"
// stand on every page, and a page about the climate came with school books for one of them.
const SCENE_WORDS = Object.entries({
  'water-weather': 'global warming|climate(?: change)?|greenhouse (?:effect|gas(?:es)?)|water(?: cycle)?|rain(?:fall|water)?|weather|oceans?|seas?|sea levels?|rivers?|lakes?|storms?|hurricanes?|floods?|droughts?|(?:erd|klima)erwärmung|klima(?:wandel|schutz)?|treibhauseffekt|wasser(?:kreislauf)?|regen|wetter|ozeane?|meere?|meeresspiegel|calentamiento global|cambio climático|clima|agua|lluvias?|océanos?|aquecimento global|mudanças? climáticas?|água|chuvas?|oceanos?|réchauffement|changement climatique|climat|eau|pluie|océans?|météo',
  'clean-energy': '(?:clean|green|renewable|solar|wind) (?:energy|power)|renewables?|solar panels?|wind (?:turbines?|farms?)|sustainability|erneuerbare energien?|(?:solar|wind)energie|nachhaltigkeit|energías? renovables?|energía solar|sostenibilidad|energias? renováve(?:l|is)|energia solar|sustentabilidade|énergies? renouvelables?|énergie solaire',
  'health-care': '(?:public |heart |mental )?health|health ?care|hospitals?|first aid|heart (?:disease|attacks?)|blood pressure|gesundheit|krankenhaus|erste hilfe|salud|hospitales|primeros auxilios|saúde|hospitais|primeiros socorros|santé|hôpital',
  'money-growth': 'savings|sav(?:e|ing) money|budget(?:ing|s)?|personal finance|investing|compound interest|retirement|pensions?|geld|sparen|zinseszins|rente|ahorros?|presupuesto|finanzas personales|poupança|orçamento|finanças pessoais|épargne',
  learning: 'schools?|education|universit(?:y|ies)|students?|studying|exams?|homeschooling|schulen?|bildung|studium|escuelas?|educación|universidad|escolas?|educação|universidade|écoles?|éducation',
  'remote-desk': 'remote work(?:ing)?|(?:work|working) from home|home ?office|hybrid work|teletrabajo|teletrabalho|télétravail',
  'team-meeting': 'onboarding|meetings?|teamwork|workshops?|brainstorming|einarbeitung|besprechungen|reuniones|trabajo en equipo|reuniões|trabalho em equipe',
  'civic-building': 'government|congress|parliament|elections?|voting|democracy|constitution|supreme court|senate|becomes? (?:a )?law|regierung|wahlen|demokratie|gobierno|elecciones|democracia|governo|eleições|gouvernement|élections',
  'city-skyline': 'city|cities|urban|housing|real estate|skyscrapers?|städte|stadt|ciudad(?:es)?|cidades?|villes?',
  'data-cloud': 'cloud (?:computing|storage|services?)|internet|cyber ?security|data cent(?:er|re)s?',
  'science-lab': 'chemistry|chemical (?:reactions?|elements?)|periodic table|laborator(?:y|ies)|experiments?|molecules?|chemie|periodensystem|química|tabla periódica|tabela periódica|chimie',
  'growth-summit': 'goal setting|mountain climbing|mountaineering|mount everest|bergsteigen|montañismo|alpinismo',
  'road-ahead': 'road ?maps?|road trips?|career paths?',
}).map(([id, words]) => [id, new RegExp(`(?<![\\p{L}\\d])(?:${words})(?![\\p{L}\\d])`, 'iu')])
// words that are in the list and mean something else beside these
const OTHERWISE = /(?:team|work(?:place)?|school|political|business|economic|investment|organi[sz]ational)[ -]climate|clima (?:laboral|organizacional|escolar|político|de trabajo)|(?:carbon|time|error|energy|water|daylight|sugar|calorie)[ -](?:budget\w*|savings?)|data lakes?|(?:machine|deep)[ -]learning|(?:code|system|site|app|team|data|financial|soil|pet|dog|cat)[ -]health|climate control|energy drinks?|water ?(?:colou?r|melon|proof)\w*|(?:new|salt lake|mexico|kansas|manchester)[ -](?:york )?city/giu
// who it is for is not what it is about
const AUDIENCE = /(?<!\p{L})(?:for|at|in|für|para|pour)\s+(?:\p{L}+\s+){0,3}(?:class(?:room)?|schools?|students?|university|meetings?|workshops?|hospital|schule|schüler|escuela|estudiantes|escola|alunos|école|élèves)(?!\p{L})/giu

/** The scene for a topic: of the words that name one, the first. null where none does. */
export function sceneOf(words) {
  const text = String(words ?? '').normalize('NFC').replace(AUDIENCE, ' ').replace(OTHERWISE, ' ')
  const found = SCENE_WORDS.map(([id, pattern]) => ({ id, at: text.search(pattern) })).filter(({ at }) => at >= 0)
  return found.length ? found.reduce((first, one) => (one.at < first.at ? one : first)).id : null
}

/** A plan whose picture is of its topic: the person's own words first, then the page's title. A drawing the agent made stays. */
export function withScene(content, topic) {
  const asked = String(topic ?? '')
  const scene = (asked.length <= 200 ? sceneOf(asked) : null) ?? sceneOf(content.title) ?? NO_SCENE
  const hero = content.sections.find(({ kind }) => kind === 'hero')
  if (hero) return hero.data?.svg || hero.data?.mode === 'raster' ? content : { ...content, sections: content.sections.map((one) => (one === hero ? { ...one, data: { ...one.data, sceneId: scene } } : one)) }
  // (steps that are drawn are the picture themselves)
  if (content.sections.some(({ kind, data }) => kind === 'process' && data?.steps?.some((step) => step?.svg))) return content
  // the page would be given one by its title: only where that one does not fit, or there is none, is it told so
  const ids = new Set(content.sections.map(({ id }) => id)), own = autoHero(content, ids)
  if ((own?.data.sceneId ?? NO_SCENE) === scene) return content
  const [title, ...rest] = content.sections
  const chosen = { id: ids.has('hero') ? 'auto-hero' : 'hero', kind: 'hero', data: { mode: 'vector', concept: conceptOf(content).slice(0, 200) || 'The topic', sceneId: scene } }
  return { ...content, sections: title?.kind === 'title' ? [title, chosen, ...rest] : [chosen, ...content.sections] }
}

const DRAWING = 'posters?|pósters?|pôster|plakat|affiche|cartaz|infograph?ics?|infografía|infográfico|infografik|infographie|diagram(?:a|m|me)?|drawing|illustration|ilustración|ilustração|zeichnung|dibujo|desenho|dessin|fact sheet'
const THE = 'this|the|our|dieses?|diesem|das|dem|im|este|esta|la|del|do|da|deste|desta|neste|nesta|cet|cette|du'
const ENDS = '(?!\\p{L}|\\s+(?:child|board))'
// "the diagram", "este cartel", and a sentence that begins with one: "An explanatory poster about ..."
const OF_IT = new RegExp(`(?<!\\p{L})(?:(?:${THE})\\s+(?:[\\p{L}-]+\\s+)?(?:${DRAWING})|(?:el|este|del)\\s+(?:cartel|${DRAWING})|[oa]\\s+(?:pôster|cartaz|infográfico|diagrama|ilustração|desenho))${ENDS}|^\\s*(?:[\\p{L}-]+\\s+){0,2}(?:${DRAWING})${ENDS}`, 'iu')
const ABOUT_ONE = new RegExp(`(?<!\\p{L})(?:about|on|of|über|zu|sobre|de|sur)\\s.*(?:${DRAWING})`, 'iu')
const MAY_GO = new Set(['note', 'subtitle', 'kicker']), HAS_WORDS = new Set([...MAY_GO, 'text', 'keyMessage', 'heading', 'caption'])
const SENTENCES = /(?<=[.!?])\s+/u

/** A plan with no sentence about the drawing it was made for ("Read the poster from air to sea"): the page has sections. */
export function withoutPosterWords(given, topic) {
  const asked = String(topic ?? ''), about = ABOUT_ONE.test(asked.slice(0, 2000))
  // (a line over the title that only names the thing asked for, "ILLUSTRATED POSTER", says nothing of its topic)
  const { kicker, ...bare } = given, names = asksDrawing(asked) && asksDrawing(kicker) && !asked.toLowerCase().includes(String(kicker).toLowerCase())
  const content = names && (!about || /(?<!\p{L})il+ustr/iu.test(kicker)) ? bare : given
  if (about) return content
  // (what the person asked to have there stays, and so does a sentence with a number: it says something of the topic)
  const goes = (sentence) => OF_IT.test(sentence) && !/[\d{]/.test(sentence) && !asked.includes(sentence.replace(/[.!?]+$/, ''))
  const read = (value) => {
    if (Array.isArray(value)) return value.map(read)
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value).flatMap(([key, one]) => {
      if (typeof one !== 'string' || !HAS_WORDS.has(key)) return [[key, read(one)]]
      const left = one.split(SENTENCES).filter((sentence) => !goes(sentence)).join(' ')
      return left || !MAY_GO.has(key) ? [[key, left || one]] : []
    }))
  }
  const { title, sections, variants, facts, ...rest } = content
  return { title, ...read(rest), sections: sections.map((one) => (one.kind === 'hero' ? one : read(one))), variants, facts }
}

// (an infographic is no drawing by its name, and "draw me an infographic" asks for a page)
const ASKS_DRAWING = /(?<!\p{L})(?:posters?|pósters?|pôster(?:es)?|plakate?|affiches?|cartel(?:es)?|cartaz(?:es)?|diagram(?:as?|ms?|mes?)?|drawings?|illustrat(?:ed?|ions?|ionen)|ilustra\p{L}+|illustr(?:ée?s?|er|iert\p{L}*)|zeichnung(?:en)?|dibujos?|desenhos?|dessins?)(?!\p{L})/iu
/** Whether the person asked for a drawing of its own in words; for "an infographic about coffee" nobody draws one. */
export const asksDrawing = (words) => ASKS_DRAWING.test(String(words ?? '').normalize('NFC'))

const CLEAN = ['bands', 'grid']
/** The looks in the order a person meets them: two pages of sections, then the agent's poster where it made one that can be drawn. */
export function posterLast(content) {
  const hero = content.sections.find(({ kind, data }) => kind === 'hero' && data?.pieces)
  if (!hero || !illustratedPlan(sectionsOf(content), { facts: factMap(content) })) return content
  const poster = content.variants.find(({ layout }) => layout === 'stack') ?? { ...content.variants.at(-1), layout: 'stack' }
  const about = new RegExp(DRAWING, 'iu'), clean = []
  for (const one of content.variants.filter((variant) => variant !== poster)) {
    if (clean.length === content.variants.length - 1) break
    const { why, ...look } = one, again = look.layout === 'stack' || clean.some(({ layout }) => layout === look.layout)
    const layout = again ? CLEAN.find((other) => !clean.some((had) => had.layout === other) && !content.variants.some((given) => given.layout === other)) ?? CLEAN.find((other) => !clean.some((had) => had.layout === other)) ?? look.layout : look.layout
    clean.push({ ...look, layout, ...(why && layout === look.layout && !about.test(why) && { why }) })
  }
  return { ...content, variants: [...clean, poster] }
}

const AMONG = {
  en: 'The drawing you asked for is the last of the looks. The clear page comes first.',
  es: 'El dibujo que pediste es el último de los estilos. Primero va la página clara.',
  de: 'Die gewünschte Zeichnung ist die letzte der Ansichten. Zuerst kommt die klare Seite.',
  fr: 'Le dessin demandé est le dernier des styles. La page claire vient en premier.',
  pt: 'O desenho que você pediu é o último dos estilos. A página clara vem primeiro.',
}
/** What somebody who asked for a drawing is told when the page comes before it. */
export const amongLooks = (lang) => AMONG[String(lang ?? '').slice(0, 2).toLowerCase()] ?? AMONG.en
