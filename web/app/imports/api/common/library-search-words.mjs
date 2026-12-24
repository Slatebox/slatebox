// Words people search the library with that name an item by what it is called elsewhere (posture 2026-12-11): a
// "kanban" is the Team board, a "postmortem" the Incident review, an "org chart" the Reorg & hiring sandbox, an "OKR"
// Goals & owners and the OKR health check. A component's own synonyms already hold some of these, but the library's
// other searches (a self-hosted server's snapshot, Cloud's catalog for installs) read only titles and summaries, and a
// slate item keeps no synonyms of its own. So the search widens a query to the words of the item it means, the same
// way on every path. Pure: no Meteor.

// each row: the words people type (lowercase, whole query) → the words of the item they mean
const ALIASES = Object.freeze([
  [['kanban', 'kanban board', 'kanban boards', 'scrum board', 'task board', 'sprint board'], ['team board', 'kanban']],
  [['postmortem', 'post-mortem', 'post mortem', 'postmortems', 'post-mortems', 'blameless postmortem', 'incident postmortem'], ['incident review', 'postmortem', 'post-mortem']],
  [['org chart', 'org charts', 'orgchart', 'organization chart', 'organizational chart', 'org diagram'], ['org chart', 'reorg']],
  [['okr', 'okrs', 'objectives and key results'], ['okr', 'key results']],
  // the design starters (library-designs/kit.mjs SEARCH_WORDS), by the other names people give a flyer or a post
  [['flyers', 'flier', 'fliers', 'leaflet', 'leaflets', 'handout'], ['flyer']],
  [['posters', 'banner', 'banners', 'sign', 'signs'], ['poster']],
  [['invite', 'invites', 'invitations'], ['invitation']],
  [['social media', 'social media post', 'social media posts', 'social posts', 'instagram', 'instagram post', 'instagram posts', 'facebook post', 'linkedin post', 'instagram story', 'post template'], ['social post']],
])

const tidy = (query) => String(query ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The phrases a library query looks for: the query itself, then the words of the item it means when it is one of
 * the aliases above. → string[] (lowercase, at least the query; [] for an empty query)
 */
export function searchPhrases(query) {
  const said = tidy(query).slice(0, 100)
  if (!said) return []
  const row = ALIASES.find(([typed]) => typed.includes(said))
  return [...new Set([said, ...(row ? row[1] : [])])]
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One case-insensitive pattern for a Mongo $regex that matches any of the query's phrases. */
export function searchPattern(query) {
  const phrases = searchPhrases(query)
  return phrases.length ? { $regex: phrases.map(escapeRegex).join('|'), $options: 'i' } : null
}

/** Whether any of the texts (title, summary, synonyms…) holds one of the query's phrases. */
export function matchesSearch(query, texts) {
  const phrases = searchPhrases(query)
  if (!phrases.length) return true
  const hay = (Array.isArray(texts) ? texts : [texts]).flat().map((text) => String(text ?? '').toLowerCase()).join('\n')
  return phrases.some((phrase) => hay.includes(phrase))
}
