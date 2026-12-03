// What a slate in a project is, for the project page's kind icon and projects.items.list: what it was added from
// the library as (libraryRef.kind, projects.items.add), else an infographic (it holds an infographic's record,
// options.infographic), else what it was copied from the library as (libraryOrigin.kind), else a slate.
// Pure: the browser, the server and the tests read it.

export const PROJECT_ITEM_KINDS = Object.freeze(['slate', 'infographic', 'component', 'presentation'])

export const PROJECT_ITEM_WORDS = Object.freeze({
  slate: 'Slate',
  infographic: 'Infographic',
  component: 'Smart component',
  presentation: 'Presentation',
})

// The library kinds a project takes (recipes keep a project up to date from its Recipes tab; integrations are connected).
export const ADDABLE_LIBRARY_KINDS = Object.freeze(['component', 'slate', 'presentation'])

// The fields projectItemKind reads, for a projection.
export const PROJECT_ITEM_FIELDS = Object.freeze({ libraryRef: 1, 'libraryOrigin.kind': 1, 'options.infographic.v': 1 })

/** The kind of one slate row: 'slate', 'infographic', 'component' or 'presentation'. */
export function projectItemKind(slate) {
  const ref = slate?.libraryRef?.kind
  if (PROJECT_ITEM_KINDS.includes(ref)) return ref
  if (slate?.options?.infographic && typeof slate.options.infographic === 'object') return 'infographic'
  const origin = slate?.libraryOrigin?.kind
  if (PROJECT_ITEM_KINDS.includes(origin)) return origin
  return 'slate'
}

/** Whether a library item of this kind can be added to a project. */
export const canAddToProject = (libraryKind) => ADDABLE_LIBRARY_KINDS.includes(libraryKind)

/** What the person is told once an item is in a project. */
export function addedWords({ name, projectName, kind } = {}) {
  const what = name ? `“${name}”` : `The ${(PROJECT_ITEM_WORDS[kind] || 'slate').toLowerCase()}`
  return projectName ? `${what} is in ${projectName}.` : `${what} is in the project.`
}

// ─── "add X to project Y" in chat ────────────────────────────────────

// "Add the retro to project Launch", "put Roadmap into the Launch project", "copy “AI timeline” to my project Course".
// The item and the project in the person's words, or null. "this", "it" and "this slate" are the slate itself (Move to
// project), never a library item.
const ADD_TO_PROJECT = /^(?:please\s+)?(?:add|put|copy)\s+(?:the\s+|a\s+|an\s+)?["“']?(.+?)["”']?\s+(?:from\s+the\s+library\s+)?(?:to|into|in)\s+(?:the\s+|my\s+|our\s+)?(?:project\s+["“']?(.+?)["”']?|["“']?(.+?)["”']?\s+project)\s*[.!]?$/i
const SELF = /^(?:this|it|this slate|this one|that|that slate)$/i

export function readAddToProjectRequest(message) {
  const words = typeof message === 'string' ? message.replace(/\s+/g, ' ').trim() : ''
  if (!words || words.length > 200) return null
  const found = ADD_TO_PROJECT.exec(words)
  if (!found) return null
  const item = found[1].trim()
  const project = (found[2] || found[3] || '').trim()
  if (!item || !project || SELF.test(item)) return null
  return { item, project }
}

const fold = (text) => String(text ?? '').toLocaleLowerCase('en-US').replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim()

/** The project the words name, among those the person can add to: its name exactly, else the one name that starts with them. */
export function pickProject(projects, name) {
  const want = fold(name)
  if (!want) return null
  const list = Array.isArray(projects) ? projects : []
  const exact = list.filter((p) => fold(p.name) === want)
  if (exact.length === 1) return exact[0]
  const starts = list.filter((p) => fold(p.name).startsWith(want))
  return starts.length === 1 ? starts[0] : null
}

/**
 * The library item the words name, among a search's answers a project takes: its title or slug exactly, else the
 * first whose title holds the words or is held by them ("the retro" names "Retro"). Nothing close: null, so a
 * request that only looks like this one ("add a risk column to the project plan") is answered as usual.
 */
export function pickLibraryItem(items, words) {
  const want = fold(words).replace(/^(?:the|a|an)\s+/, '')
  if (!want) return null
  const list = (Array.isArray(items) ? items : []).filter((item) => canAddToProject(item?.kind))
  return list.find((item) => fold(item.title) === want || fold(item.slug) === want)
    || list.find((item) => { const title = fold(item.title); return title && (title.includes(want) || want.includes(title)) })
    || null
}
