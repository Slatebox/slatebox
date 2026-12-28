// A course's emblem: the small drawing in the middle of its badge and on its certificate (server/learn/badge-medal.mjs).
// Each of Slatebox's own courses has one of its own; any other course gets the one its title speaks of, else a
// graduation cap. A certificate issued before there were emblems finds its own the same way, by its course.
// Each is drawn in a square of 100: `lines` are stroked (round ends), `solid` is filled. Our own drawings. Pure.

const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const box = (x, y, w, h, r = 4) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`
const spark = (x, y, r) => `M${x} ${y - r}Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y}Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r}Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y}Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z`

export const EMBLEMS = Object.freeze({
  network: { lines: 'M20 28L50 16M20 28L50 50M20 28L50 84M20 72L50 16M20 72L50 50M20 72L50 84M50 16L80 50M50 50L80 50M50 84L80 50', solid: [20, 28, 20, 72, 50, 16, 50, 50, 50, 84, 80, 50].reduce((d, v, i, all) => (i % 2 ? d + dot(all[i - 1], v, 9) : d), '') },
  hourglass: { lines: 'M24 12H76M24 88H76M31 12V24C31 38 46 44 46 50C46 56 31 62 31 76V88M69 12V24C69 38 54 44 54 50C54 56 69 62 69 76V88', solid: 'M39 30H61C59 36 53 40 50 43C47 40 41 36 39 30ZM38 82C38 72 46 68 50 63C54 68 62 72 62 82Z' },
  shield: { lines: 'M50 10L82 21V47C82 67 69 82 50 91C31 82 18 67 18 47V21ZM35 50L46 61L66 39' },
  siren: { lines: 'M28 72V54A22 22 0 0 1 72 54V72M18 72H82V86H18ZM50 10V18M17 24L23 30M83 24L77 30M7 50H15M85 50H93', solid: 'M50 42A12 12 0 0 1 62 54H54A4 4 0 0 0 50 50Z' },
  lock: { lines: `M30 46V32A20 20 0 0 1 70 32V46${box(20, 46, 60, 42, 6)}`, solid: `${dot(50, 63, 6)}M47 65H53L55 78H45Z` },
  columns: { lines: 'M14 38L50 14L86 38ZM26 46V72M42 46V72M58 46V72M74 46V72M18 78H82M12 88H88', solid: dot(50, 29, 4.5) },
  branch: { lines: 'M30 30V72M30 60C30 46 70 56 70 38', solid: `${dot(30, 21, 10)}${dot(30, 80, 10)}${dot(70, 28, 10)}` },
  rocket: { lines: 'M50 8C66 20 70 38 66 62H34C30 38 34 20 50 8ZM34 44L20 60V76L35 66M66 44L80 60V76L65 66M42 72V82M50 72V92M58 72V82', solid: dot(50, 36, 7) },
  target: { lines: `${dot(50, 50, 32)}${dot(50, 50, 16)}M50 8V26M50 74V92M8 50H26M74 50H92`, solid: dot(50, 50, 5) },
  card: { lines: `${box(10, 22, 80, 56, 6)}M56 40H78M56 52H78M56 64H70M22 66C22 52 46 52 46 66`, solid: dot(34, 42, 8) },
  everyone: { lines: `${dot(50, 50, 40)}M28 38L43 43H57L72 38M43 43V58L36 78M57 43V58L64 78M43 58H57`, solid: dot(50, 28, 7) },
  blocks: { lines: `${box(26, 72, 48, 16, 4)}${box(26, 52, 48, 16, 4)}${box(26, 32, 48, 16, 4)}M50 26V8M42 15L50 7L58 15` },
  arcs: { lines: 'M18 64C18 14 82 14 82 64M39 64C39 34 82 34 82 64M61 64C61 50 82 50 82 64', solid: `${box(9, 70, 18, 18, 4)}${box(30, 70, 18, 18, 4)}${box(51, 70, 18, 18, 4)}${box(72, 70, 18, 18, 4)}` },
  tiles: { lines: `${box(10, 16, 80, 20, 5)}M50 42V56M43 50L50 57L57 50`, solid: `${box(10, 64, 32, 22, 5)}${box(47, 64, 16, 22, 5)}${box(68, 64, 22, 22, 5)}` },
  grid: { lines: `${box(14, 14, 72, 72, 5)}M38 14V86M62 14V86M14 38H86M14 62H86`, solid: 'M42 18H58V34H42ZM18 42H34V58H18ZM66 42H82V58H66ZM42 66H58V82H42Z' },
  gauge: { lines: 'M14 72A38 38 0 1 1 86 72M50 66L68 40M50 26V34M22 40L29 44M20 84H80', solid: dot(50, 67, 7) },
  lens: { lines: `${dot(42, 42, 28)}M63 63L86 86M30 36H54M30 47H46` },
  agent: { lines: 'M22 24L74 44L52 53L43 75Z', solid: `${spark(76, 22, 13)}${spark(68, 76, 9)}` },
  week: { lines: `${box(14, 20, 72, 66, 6)}M14 38H86M32 12V26M68 12V26M36 62L46 72L65 52` },
  // for any other course, by what its title speaks of
  book: { lines: 'M50 26C40 17 26 15 12 17V76C26 74 40 76 50 85C60 76 74 74 88 76V17C74 15 60 17 50 26ZM50 26V85' },
  bulb: { lines: 'M37 66C37 56 26 52 26 36A24 24 0 0 1 74 36C74 52 63 56 63 66ZM39 76H61M43 86H57M50 66V48L42 40M50 48L58 40' },
  globe: { lines: `${dot(50, 50, 38)}M12 50H88M50 12C30 32 30 68 50 88M50 12C70 32 70 68 50 88M19 31H81M19 69H81` },
  heart: { lines: 'M50 86C24 68 12 52 12 35A19 19 0 0 1 50 28A19 19 0 0 1 88 35C88 52 76 68 50 86ZM14 48H34L42 36L52 62L60 48H86' },
  flask: { lines: 'M40 12V38L18 78C15 84 18 88 24 88H76C82 88 85 84 82 78L60 38V12M33 12H67M28 62H72', solid: `${dot(44, 75, 5)}${dot(60, 70, 3.5)}` },
  coins: { lines: 'M16 34A24 10 0 1 0 64 34A24 10 0 1 0 16 34M16 34V74C16 80 27 84 40 84S64 80 64 74V34M16 54C16 60 27 64 40 64S64 60 64 54M70 48C80 49 86 53 86 57V74C86 80 78 83 70 84M70 66C80 65 86 62 86 57' },
  chat: { lines: 'M12 18H70V56H40L26 70V56H12ZM78 36H88V72H78V86L64 72H46M26 32H56M26 43H46' },
  leaf: { lines: 'M18 82C18 34 44 16 86 14C86 58 66 82 28 72M18 88C24 66 40 48 62 38' },
  code: { lines: 'M32 26L10 50L32 74M68 26L90 50L68 74M58 16L42 84' },
  people: { lines: 'M28 84C28 58 72 58 72 84ZM8 74C8 58 20 54 28 58M92 74C92 58 80 54 72 58', solid: `${dot(50, 40, 14)}${dot(22, 40, 9)}${dot(78, 40, 9)}` },
  chart: { lines: 'M14 14V86H88M24 58L42 42L56 52L82 22M68 22H82V36' },
  pen: { lines: 'M18 82L24 60L66 18L82 34L40 76ZM56 28L72 44M24 60L40 76', solid: 'M18 82L21 71L29 79Z' },
  cap: { lines: 'M50 20L92 40L50 60L8 40ZM26 50V68C36 80 64 80 74 68V50M84 44V68', solid: dot(84, 72, 5) },
})

// Slatebox's own courses, by their library slug (library-courses/index.mjs)
const OWN = Object.freeze({
  'ai-2010-2026': 'hourglass', 'security-awareness': 'shield', 'incident-response': 'siren', 'ransomware-tabletop': 'lock',
  'ai-literacy-at-work': 'columns', 'git-for-teams': 'branch', 'secure-your-startup': 'rocket', 'threat-modeling-as-a-team': 'target',
  'personal-data-at-work': 'card', 'accessibility-for-product-teams': 'everyone', 'backprop-from-scratch': 'network',
  'gpt-from-scratch': 'blocks', 'transformer-visually': 'arcs', 'tokenizer-from-scratch': 'tiles', 'bigrams-to-mlp': 'grid',
  'evals-for-llm-apps': 'gauge', 'check-before-you-share': 'lens', 'agents-on-your-canvas': 'agent', 'your-first-week-here': 'week',
})
/** The courses with an emblem of their own → its name. */
export const COURSE_EMBLEMS = OWN
// The names on their badges: a team's copy of one, or a self-hosted server's, has the same emblem.
const NAMED = Object.freeze({
  'AI history: 2010 to 2026': 'hourglass', 'Security awareness': 'shield', 'Incident response for teams': 'siren', 'Ransomware tabletop': 'lock',
  'AI literacy at work': 'columns', 'Version control for teams': 'branch', 'Startup security decisions': 'rocket', 'Threat modeling as a team': 'target',
  'Handling personal data at work': 'card', 'Accessibility for product teams': 'everyone', 'Backprop from scratch': 'network', 'Build a GPT from scratch': 'blocks',
  'Inside a transformer': 'arcs', 'Build a tokenizer from scratch': 'tiles', 'Bigrams to an MLP': 'grid', 'Evals for LLM apps': 'gauge',
  'Lateral reading': 'lens', 'Agents on a team canvas': 'agent', 'First week, done well': 'week',
})

// The words a title is known by, the most telling first (a word stands whole, or begins one: "secur" is security, secure)
const WORDS = [
  ['lock', /\b(ransomware|password|encrypt|privacy)/i], ['shield', /\b(secur|safe|phish|scam|fraud|cyber)/i], ['siren', /\b(incident|emergenc|first aid|crisis|outage)/i],
  ['columns', /\b(law|legal|act|compliance|policy|government|ethic|regulat|civic)/i], ['card', /\b(gdpr|personal data|hipaa|records)/i],
  ['everyone', /\b(accessib|inclus|wcag|disabilit)/i], ['branch', /\b(git|github|version control)/i],
  ['network', /\b(neural|machine learning|deep learning|network)/i], ['arcs', /\b(transformer|attention)/i], ['agent', /\b(agent|mcp|ai|llm|gpt|chatbot|prompt)/i],
  ['code', /\b(code|coding|program|python|javascript|sql|software|api|web dev)/i], ['gauge', /\b(eval|test|quality|measure|metric|performance)/i],
  ['week', /\b(onboard|first week|first day|new hire|plan|schedule|time management)/i], ['rocket', /\b(startup|launch|founder|entrepreneur|space)/i],
  ['coins', /\b(money|finance|budget|invest|account|tax|econom|sales|pricing)/i], ['chart', /\b(data|statistic|analytic|growth|math|spreadsheet|excel)/i],
  ['heart', /\b(health|medic|nurs|wellbeing|wellness|fitness|care|heart)/i], ['flask', /\b(science|chemis|physics|biolog|experiment|lab)/i],
  ['leaf', /\b(climate|environment|nature|garden|plant|sustainab|ecolog|farm|coffee|tea)/i], ['globe', /\b(geograph|world|travel|language|culture|spanish|french|history of)/i],
  ['pen', /\b(design|draw|art|writ|paint|photo|brand|music)/i], ['chat', /\b(communicat|feedback|speak|present|negotiat|customer|support|interview)/i],
  ['people', /\b(team|leader|manage|collaborat|people|hiring|coach|facilitat)/i], ['bulb', /\b(idea|creativ|innovat|think|design thinking|problem)/i],
  ['hourglass', /\b(history|timeline|century|ancient)/i], ['lens', /\b(research|investigat|fact|media literacy|search)/i], ['book', /\b(read|book|literature|story|learn|course|lesson|guide)/i],
]

/**
 * The emblem of a certificate's course → a key of EMBLEMS. title, badge, projectId: as its record keeps them (a library
 * course's projectId is "lib:builtin-course-<slug>").
 */
export function emblemFor({ title = '', badge = '', projectId = '' } = {}) {
  const slug = (/^lib:builtin-course-([a-z0-9-]+)$/.exec(String(projectId)) || [])[1]
  if (slug && Object.hasOwn(OWN, slug)) return OWN[slug]
  if (Object.hasOwn(NAMED, badge)) return NAMED[badge]
  const said = `${badge} ${title}`
  return WORDS.find(([, words]) => words.test(badge))?.[0] ?? WORDS.find(([, words]) => words.test(said))?.[0] ?? 'cap'
}
