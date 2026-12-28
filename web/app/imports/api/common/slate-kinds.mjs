// What a slate is: a design, a presentation, a smart component, kept by a recipe… The tags a list of slates is filtered
// by (My slates, Team slates, a project's), read from what is stored and never from a slate's name or words. Pure: the
// server's lists, the save core, the page and the tests share it.
//
//   from the slate itself  design         a note is a page of a design (options.page)
//                          infographic    it keeps an infographic's record (options.infographic)
//                          3d             a note is a solid, or the slate has a real size (options.space3d)
//                          board          it holds a smart component (the rule of slate-boards.mjs, without the engine it reads with)
//                          course         a course's slate (course-slates.mjs); its questions are not counted as boards
//                          import         it was made from a file or another app's board (importedFrom)
//   from beside it         presentation   the reader saved a presentation of it, or one of it is published
//                          recipe         a recipe that is set up keeps it; recipe:<id> says which
//   none of these          plain
//   who can open it        private, unlisted, public
//
// On a server with 3D switched off (solids/flag.mjs) no list says 3d and none is filtered by it; the mark keeps it.
//
// The first group is stored on the slate as one short text (kindMark, "1:design,3d"), written with every save and worked
// out for a slate saved before there was one (server/slate-kinds). The number is the rules': change what a kind means and
// raise it, and every slate is worked out again as it is listed.
import { isCourseSlate } from './course-slates.mjs'
import { solidsHere } from './solids/flag.mjs'
import { SOLID_NOTE_OPTIONS } from './solids/note-options.mjs'

export const KIND_RULES = 1
/** The kinds a slate's own content says, in the order a mark lists them. */
export const STORED_KINDS = Object.freeze(['design', 'infographic', '3d', 'board', 'course', 'import'])
export const VISIBILITIES = Object.freeze(['private', 'unlisted', 'public'])
const KINDS = Object.freeze([...STORED_KINDS, 'presentation', 'recipe', 'plain'])

/** What each tag is called, over a list and on one slate's card. */
export const TAG_WORDS = Object.freeze({
  design: { many: 'Designs', one: 'Design' },
  presentation: { many: 'Presentations', one: 'Presentation' },
  board: { many: 'Smart components', one: 'Smart component' },
  course: { many: 'Courses', one: 'Course' },
  infographic: { many: 'Infographics', one: 'Infographic' },
  import: { many: 'Imported diagrams', one: 'Imported' },
  '3d': { many: '3D', one: '3D' },
  recipe: { many: 'Kept by a recipe', one: 'Kept by a recipe' },
  plain: { many: 'Plain slates', one: 'Plain slate' },
  private: { many: 'Private', one: 'Private' },
  unlisted: { many: 'Unlisted', one: 'Unlisted' },
  public: { many: 'Public', one: 'Public' },
})

const given = (value) => value !== null && value !== undefined && value !== false && value !== ''
const some = (value, keys) => Boolean(value) && typeof value === 'object' && keys.some((key) => given(value[key]))

const isBoard = (record) => record?.model?.kind === 'workshop' && Boolean(record.model.workshop)
const holdsBoard = ({ creative, boards } = {}) => isBoard(creative) || (Boolean(boards) && typeof boards === 'object' && Object.values(boards).some(isBoard))

/** The kinds a slate's own content says, in STORED_KINDS' order. */
export function storedKinds(slate) {
  const options = slate?.options ?? {}
  const notes = Array.isArray(slate?.nodes) ? slate.nodes : []
  const course = isCourseSlate(slate)
  const is = {
    design: notes.some((note) => given(note?.options?.page)),
    infographic: Boolean(options.infographic) && typeof options.infographic === 'object',
    '3d': some(options.space3d, ['thickness', 'unit', 'mmPerUnit']) || notes.some((note) => some(note?.options, SOLID_NOTE_OPTIONS)),
    board: !course && holdsBoard(slate ?? {}),
    course,
    import: Boolean(slate?.importedFrom?.format),
  }
  return STORED_KINDS.filter((kind) => is[kind])
}

export const kindMark = (slate) => `${KIND_RULES}:${storedKinds(slate).join(',')}`

/** A stored mark's kinds, or null when there is none, or one of other rules: the slate has to be read. */
export function kindsOfMark(mark) {
  if (typeof mark !== 'string' || !mark.startsWith(`${KIND_RULES}:`)) return null
  return mark.slice(`${KIND_RULES}:`.length).split(',').filter((kind) => STORED_KINDS.includes(kind))
}

/** The parts of a slate its mark is read from: what a read for it asks for. */
export const KIND_FIELDS = Object.freeze({
  'nodes.options.page': 1, ...Object.fromEntries(SOLID_NOTE_OPTIONS.map((key) => [`nodes.options.${key}`, 1])),
  'options.space3d': 1, 'options.infographic.v': 1, 'options.learn.compiled': 1, 'libraryOrigin.kind': 1,
  'creative.model.kind': 1, 'creative.model.workshop.kind': 1, boards: 1, 'importedFrom.format': 1,
})
const KIND_ROOTS = ['nodes', 'creative', 'boards', 'importedFrom', 'libraryOrigin', 'options.space3d', 'options.infographic', 'options.learn']
const under = (path, root) => path === root || path.startsWith(`${root}.`) || root.startsWith(`${path}.`)

function put(doc, path, value) {
  const [key, ...rest] = path.split('.')
  const base = doc && typeof doc === 'object' ? doc : {}
  return { ...base, [key]: rest.length ? put(base[key], rest.join('.'), value) : value }
}

/** The mark a save leaves on a slate, or null when the one it has stays. set: the save's $set, paths and all. */
export function markAfter(current, set) {
  const paths = Object.keys(set).filter((path) => KIND_ROOTS.some((root) => under(path, root)))
  if (!paths.length && kindsOfMark(current?.kindMark)) return null
  const mark = kindMark(paths.reduce((slate, path) => put(slate, path, set[path]), current))
  return mark === current?.kindMark ? null : mark
}

/** 'private' | 'unlisted' | 'public', as a card says it (slateVisibility.mjs). */
export const visibilityTag = (options) => (options?.isPublic ? 'public' : options?.isUnlisted ? 'unlisted' : 'private')

const isShown = (tag) => tag !== '3d' || solidsHere()

/**
 * Every tag of a slate: its own kinds, with what is beside it.
 * beside: { presentation: boolean, recipes: [recipe ids] }. → ['design', 'recipe', 'recipe:github-architecture', …, 'private']
 */
export function tagsOf(kinds, { presentation = false, recipes = [], options } = {}) {
  const tags = [...kinds.filter(isShown), ...(presentation ? ['presentation'] : []), ...(recipes.length ? ['recipe', ...recipes.map((id) => `recipe:${id}`)] : [])]
  return [...(tags.length ? tags : ['plain']), visibilityTag(options)]
}

// ---------- what a person chose ----------

const RECIPE_TAG = /^recipe:[a-z0-9-]{1,64}$/
export const isTag = (tag) => typeof tag === 'string' && ((KINDS.includes(tag) && isShown(tag)) || VISIBILITIES.includes(tag) || RECIPE_TAG.test(tag))
/** The most tags one list is filtered by, each way. */
export const TAGS_MOST = 20

/** { only, not } as anybody may send it → known tags, each once, one way (only wins). */
export function cleanChoice({ only, not } = {}) {
  const known = (list) => [...new Set((Array.isArray(list) ? list : []).filter(isTag))].slice(0, TAGS_MOST)
  const kept = known(only)
  return { only: kept, not: known(not).filter((tag) => !kept.includes(tag)) }
}
export const hasChoice = ({ only = [], not = [] } = {}) => only.length + not.length > 0

/**
 * Whether a slate with these tags is listed: of any kind asked for, open to any of those asked for, and nothing that is
 * left out ("designs or presentations, private, not 3D").
 */
export function matchesChoice(tags, { only = [], not = [] }) {
  const has = new Set(tags)
  if (not.some((tag) => has.has(tag))) return false
  const asked = (list) => !list.length || list.some((tag) => has.has(tag))
  return asked(only.filter((tag) => !VISIBILITIES.includes(tag))) && asked(only.filter((tag) => VISIBILITIES.includes(tag)))
}

/** How a tag stands: 'only', 'not' or 'off'. */
export const standing = ({ only = [], not = [] }, tag) => (only.includes(tag) ? 'only' : not.includes(tag) ? 'not' : 'off')

/** One press on a tag: only these, then not these, then neither. twoWay: a tag that is left out already has no "not". */
export function pressTag(choice, tag, { twoWay = false } = {}) {
  const now = standing(choice, tag)
  const only = choice.only.filter((one) => one !== tag)
  const not = choice.not.filter((one) => one !== tag)
  if (now === 'off') return { only: [...only, tag], not }
  if (now === 'only' && !twoWay) return { only, not: [...not, tag] }
  return { only, not }
}

const said = (text) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text)
const either = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words.at(-1)}` : words[0])

/** What is chosen, in words: "Only designs or presentations, private, not 3D". '' when nothing is. */
export function choiceWords({ only = [], not = [] }, labelOf = tagLabel) {
  const named = (list) => list.map((tag) => (tag.startsWith('recipe:') ? labelOf(tag) : said(labelOf(tag))))
  const kinds = named(only.filter((tag) => !VISIBILITIES.includes(tag)))
  const open = named(only.filter((tag) => VISIBILITIES.includes(tag)))
  const parts = [...(kinds.length ? [either(kinds)] : []), ...(open.length ? [either(open)] : [])]
  const text = [...(parts.length ? [`only ${parts.join(', ')}`] : []), ...(not.length ? [`not ${either(named(not))}`] : [])].join(', ')
  return text ? text[0].toUpperCase() + text.slice(1) : ''
}

export const tagLabel = (tag) => TAG_WORDS[tag]?.many ?? 'A recipe'

/**
 * The tags worth showing over a list of `total` slates: those that tell some of them from the others, those kept apart
 * from the list (their slates are in no other place), and any that is chosen, even with nothing under it. The one recipe
 * there is says it all: "Kept by a recipe" joins it when there are two.
 */
export function usefulTags(tags, total, choice = { only: [], not: [] }) {
  const recipes = tags.filter(({ id }) => id.startsWith('recipe:')).length
  const tells = ({ id, count, apart }) => count > 0 && (apart || count < total) && !(id === 'recipe' && recipes === 1)
  const gone = [...choice.only, ...choice.not].filter((id) => !tags.some((tag) => tag.id === id)).map((id) => ({ id, label: tagLabel(id), count: 0 }))
  return [...tags.filter((tag) => standing(choice, tag.id) !== 'off' || tells(tag)), ...gone]
}

/** A card's tag pressed: only that kind (what is left out, and who can open them, stay chosen); pressed again, off. */
export function pressCardTag(choice, tag) {
  const same = VISIBILITIES.includes(tag) ? (one) => VISIBILITIES.includes(one) : (one) => !VISIBILITIES.includes(one)
  const only = choice.only.filter((one) => !same(one))
  return { only: standing(choice, tag) === 'only' ? choice.only.filter((one) => one !== tag) : [...only, tag], not: choice.not.filter((one) => one !== tag) }
}

// ---------- the address ----------

const NAMES = { only: 'tags', not: 'not', words: 'q', page: 'page' }
/** What a list's address asks for: { only, not, words, page }. */
export function readListAddress(search) {
  const params = new URLSearchParams(search || '')
  const list = (name) => (params.get(name) || '').split(',')
  const page = Number(params.get(NAMES.page))
  return { ...cleanChoice({ only: list(NAMES.only), not: list(NAMES.not) }), words: (params.get(NAMES.words) || '').slice(0, 200), page: Number.isInteger(page) && page > 1 && page < 100000 ? page : 1 }
}

/** The address with a choice in it, everything else it says kept: '?tags=design&not=3d', or ''. */
export function writeListAddress(search, { only, not, words, page }) {
  const params = new URLSearchParams(search || '')
  const setTo = (name, value) => (value ? params.set(name, value) : params.delete(name))
  setTo(NAMES.only, only.join(','))
  setTo(NAMES.not, not.join(','))
  setTo(NAMES.words, words.trim())
  setTo(NAMES.page, page > 1 ? String(page) : '')
  // (commas and colons read as they are)
  const text = params.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')
  return text ? `?${text}` : ''
}
