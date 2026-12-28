// A slate made by just opening a new-slate page, with nothing done on it since, is kept but left out of its owner's lists
// (every visit to /new left an "Untitled slate"). It shows from its first edit on.
//
// The server keeps the addresses it gave a new-slate page that was just opened (server/slates-opened), so nothing on the
// slate says so and a copy, at another address, is not one. A slate made by an agent, the API, an import, a copy, a
// template or "Add a slate" is not among them and always shows, blank or not.
//
// When in doubt it shows: every rule here names what an untouched slate holds, so anything else, known or not, shows it.
// Pure, no Meteor (scripts/only-opened.test.mjs).
import { SAVE_KEEPS } from './save-keeps.mjs'
import { defaultContainerStyle } from './slateBackground.mjs'

// what the slate's document is made with (server/methods/native-slate-save.mjs); what its saves keep for themselves, a mere
// look's too, is no work of anyone's
const HOLDS = new Set(['_id', 'userId', 'orgId', 'shareId', 'created', 'nodes', 'options', ...SAVE_KEEPS])
// what the page's own saves write as the slate opens, with nobody touching it
const OPENING = new Set(['options.collabBaseline', 'options.viewPort'])
// The slate's own settings. Said by the page itself, whatever they are (where it is looked at from, its search words):
const ANY = new Set(['id', 'container', 'instance', 'shareId', 'viewPort', 'collabBaseline', 'searchName', 'searchDescription', 'searchText'])
// ...and those that must be as a new slate starts (api/client/createSlate.js); the name and background are checked below.
// A setting not named here shows the slate: where it was placed (up, level), a recipe's, a style, an agent's.
const STARTS = {
  description: '', isPublic: false, isPrivate: true, isUnlisted: false, enabled: true, allowDrag: true, followMe: true, mindMapMode: true, autoResizeNodesBasedOnText: false,
  useLayoutQuadrants: false, autoEnableDefaultFilters: false, showbirdsEye: true, showMultiSelect: true, showZoom: true, showUndoRedo: true, showStatus: true, showLocks: true,
  isTemplate: false, allowCollaboration: true, defaultLineColor: '#333', huddleType: 'audio', huddleEnabled: false,
  layoutType: 'manual', disableAutoLayoutOfManuallyPositionedNodes: false, tags: [], templateMarkdown: '', templatePrompt: '', ai: {},
}
const same = (a, b) => {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return Array.isArray(a) === Array.isArray(b) && [...keys].every((key) => same(a[key], b[key]))
}
/** Whether a slate's background is the one nobody chose. */
export const plainBackground = (style) => same(style, defaultContainerStyle())

/**
 * Whether nothing was done on this slate since a new-slate page made it. `slate` is its whole document, `row` { _id, userId } the
 * address given, `teamStyle` the background its team's new slates start on (slateBackground.mjs presetContainerStyle), if it has one.
 */
export function onlyOpened(slate, row, teamStyle = null) {
  const { options, nodes, revision, recentTouches } = slate ?? {}
  if (!options || !row || !slate.shareId || slate.shareId !== row._id || !row.userId || slate.userId !== row.userId) return false
  if (!Array.isArray(nodes) || nodes.length) return false
  if (options.name !== 'Untitled slate' || options.isPrivate !== true) return false
  if (!plainBackground(options.containerStyle) && !(teamStyle && same(options.containerStyle, teamStyle))) return false
  if (!Object.entries(options).every(([key, value]) => key === 'name' || key === 'containerStyle' || ANY.has(key) || (key in STARTS && same(value, STARTS[key])))) return false
  if (!Object.keys(slate).every((key) => HOLDS.has(key))) return false
  // every save since it was made is remembered, and none changed anything but what opening writes
  if (!Array.isArray(recentTouches) || revision !== 1 + recentTouches.length) return false
  return recentTouches.every((touch) => !touch.all && Array.isArray(touch.properties) && !touch.properties.length &&
    Array.isArray(touch.fields) && touch.fields.every((field) => OPENING.has(field)))
}
