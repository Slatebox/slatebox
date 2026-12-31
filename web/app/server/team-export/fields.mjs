// Which fields of a slate, a version, a comment and a presentation a team import takes from an archive, and what each may
// be. Everything else is left out and counted in the import's report (importArchive: report.leftOut), so a field the app
// starts to store belongs here too, or a team that moves loses it: scripts/team-export-fields.test.mjs.
//
// Not listed on purpose, because this server trusts what they say and a file can say anything: who a slate is from or
// made by (userNameOverride, madeByAgent), what holds or manages it (a class, a project, a recipe, the library), what was
// already done to it (lastNativeCanvasProposal), and the keys, people and conversations of the server it left.
const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))
const text = (max) => (value) => typeof value === 'string' && value.length <= max
const flag = (value) => typeof value === 'boolean'
const number = (value) => typeof value === 'number' && Number.isFinite(value)
const counter = (value) => Number.isSafeInteger(value) && value >= 0
const list = Array.isArray
const either = (...shapes) => (value) => shapes.some((shape) => shape(value))
const words = text(200000)
const moment = either(number, text(60), (value) => value instanceof Date)

const SLATE = {
  nodes: list, options: isPlain, description: words,
  // its boards, and the counters their changes are told apart by
  creative: isPlain, boards: isPlain, boardSeq: counter, boardsRevision: counter, nativeConversationRevision: counter,
  nativeCanvasDrawing: flag, workshop: isPlain, security: isPlain,
  importedFrom: isPlain,
}

const OPTIONS = {
  // what the canvas stores with a slate (the engine's own list: slateboxjs core/Serialization.ts serializeSlateOptions)
  name: text(2000), description: words, containerStyle: isPlain, viewPort: isPlain, defaultLineColor: text(200), style: isPlain, styleOriginal: isPlain, space3d: isPlain,
  nodeOrder: list, layoutType: either(text(40), isPlain), disableAutoLayoutOfManuallyPositionedNodes: flag, useLayoutQuadrants: flag, useLayoutQuandrants: flag,
  mindMapMode: flag, autoResizeNodesBasedOnText: flag, autoEnableDefaultFilters: flag, followMe: flag, isLocked: flag,
  enabled: flag, allowDrag: flag, showbirdsEye: flag, sizeOfbirdsEye: number, showMultiSelect: flag, showZoom: flag, showUndoRedo: flag, showStatus: flag, showLocks: flag,
  huddleType: text(40), huddleEnabled: flag,
  // what it was made from and for
  infographic: isPlain, workshopOrigin: isPlain, basedOnTemplate: either(flag, text(400)), templatePrompt: words, creationBrief: words, briefSource: either(text(2000), isPlain),
  startTalk: isPlain, firstRun: isPlain, educatorStart: isPlain, ai: isPlain, uploadedFiles: list, welcomeAid: text(400),
  // the owner's own choices, the note a phone opens on, and where it sits among the slates that came with it
  allowCopy: flag, openOn: text(400), learn: isPlain, up: isPlain, level: either(text(200), number), staticImage: text(4000), staticImageTimestamp: moment,
}

const COMMENT = {
  text: words, timestamp: moment, nodeId: text(200), createdByUserName: text(400), read: flag, resolved: flag, priority: number, fromAgent: flag, mentionedTeamMembers: list,
}

const PRESENTATION = {
  name: text(2000), description: words, version: number, timestamp: moment, created: moment, updated: moment, publishedAt: moment, copiedOn: moment, author: text(400),
  viewpoints: list, viewpointsManuallyChanged: either(flag, isPlain, list), direction: isPlain, style: either(text(200), isPlain), deck: isPlain, deckLook: isPlain, boardStyle: either(text(200), isPlain),
  slateJSON: either(isPlain, text(Infinity)), presentationData: either(isPlain, list, text(Infinity)), orientData: either(isPlain, list, text(Infinity)), svg: text(Infinity), background: either(text(4000), isPlain),
  speakerNotes: either(isPlain, list, words), quality: isPlain, timetable: isPlain,
  showNarrative: flag, hideMenuOnPublish: flag, autoplayOnPublish: flag, playOnHover: flag, isEmbedded: flag, automatic: flag,
  imagesDay: text(40), imagesFound: number, planVersion: number, layoutKey: words, promptsKey: words, intentionId: text(400),
  url: text(4000), imageUrl: text(4000), imageWidth: number, imageHeight: number,
}

const CHAT = {
  version: number, systemPrompt: either(words, isPlain, list), systemPromptRef: either(text(400), isPlain), prompt: either(isPlain, words),
  showNarrative: flag, hideMenuOnPublish: flag, autoplayOnPublish: flag, playOnHover: flag,
}

// What a library item's content holds (export-core.mjs LIBRARY_KINDS).
const LIBRARY = { kind: text(40), workshop: isPlain, slate: isPlain, deck: isPlain }

const LISTS = { library: LIBRARY, slates: SLATE, options: OPTIONS, comments: COMMENT, presentations: PRESENTATION, presentationChats: CHAT }

// Set again here, or true only of the server it left: left out without a word.
const OURS = {
  library: new Set(),
  slates: new Set(['_id', 'shareId', 'userId', 'orgId', 'created', 'lastSaved', 'revision', 'recentTouches', 'projectId', 'sharingRevision', 'archivedDate',
    // which hidden notes its picture was made without: this server's own word, so until it makes the picture again a slate that hides some shows none
    'previewHid', 'pictureQuizzes', 'pictureFor',
    // what this server knows of its own pages and saves: a room's clock, and the sizes an older page took away
    'roomTime', 'solidGone', 'emptySaves',
    // what kinds of slate it is, worked out from it again as it is saved here (slate-save-core.mjs)
    'kindMark',
    // no pictures are looked for by its words unasked (import-core.mjs keeps it as this server does)
    'pictureSearch']),
  options: new Set(['id', 'shareId', 'userId', 'orgId', 'isPrivate', 'isPublic', 'isUnlisted', 'searchName', 'searchText', 'searchDescription', 'accessKey', 'url_name', 'urlName',
    'container', 'instance', 'collabBaseline', 'isTemplate', 'templateApproved', 'isFeatured', 'isCommunity', 'isSharing', 'allowCollaboration']),
  // (what a deleted note said is told on this server only, to whoever may edit its slate: common/note-words-kept.mjs)
  comments: new Set(['_id', 'slateId', 'createdByUserId', 'noteWords', 'noteWordsAt']),
  presentations: new Set(['_id', 'slateShareId', 'userId', 'orgId', 'isPublic', 'isPublished', 'isFeatured', 'publishedFor', 'publishedAs', 'changesOf', 'quizzes', 'snapshotGeneration', 'sourceOwnerId', 'originalPresentationId', 'originalSlateShareId']),
  presentationChats: new Set(['_id', 'slateShareId', 'userId', 'presentationId']),
}

// A field that holds nothing is no loss: the canvas saves tags [] and templateMarkdown '' with every slate.
const isNothing = (value) => value === undefined || value === null || value === '' || (list(value) && !value.length)

/** The fields of one row that are listed and hold what they should. left(name): called for each other one. */
export function listedFields(kind, row, left = () => {}) {
  const shapes = LISTS[kind]
  const out = {}
  for (const [name, value] of Object.entries(row)) {
    if (Object.hasOwn(shapes, name) && shapes[name](value)) out[name] = value
    else if (!isNothing(value) && !OURS[kind].has(name)) left(`${kind}.${name}`)
  }
  return out
}

// Where a slate came from before (its file's name and link): shown on the slate, never part of a sign-off, which would
// have this server vouch for what a file says (attestations/core.mjs: fromArchive).
function importedFrom(from, left) {
  const out = { fromArchive: true }
  for (const [name, max] of [['format', 80], ['fileName', 200], ['sha256', 64], ['sourceUrl', 2000]]) {
    if (from[name] === undefined || from[name] === null) continue
    if (text(max)(from[name]) && (name !== 'sourceUrl' || /^https:\/\//i.test(from[name]))) out[name] = from[name]
    else left(`slates.importedFrom.${name}`)
  }
  return out
}

/**
 * A slate, or a version of one, with its listed fields only. A note is an object, its settings too. aboveCame: whether
 * the slate above it (options.up) came along; it is in no other.
 */
export function listedSlate(slate, left = () => {}, { aboveCame = false } = {}) {
  const out = listedFields('slates', slate, left)
  if (out.options) {
    out.options = listedFields('options', out.options, left)
    if (!aboveCame) delete out.options.up
    // It belongs to no published course here; how a course's slate is shown stays.
    if (out.options.learn) {
      const { itemId: _itemId, ...shown } = out.options.learn
      out.options.learn = shown
    }
  }
  if (out.nodes) {
    out.nodes = out.nodes.filter((note) => {
      const ok = isPlain(note) && (note.options === undefined || isPlain(note.options))
      // (an empty place in the list is no note)
      if (!ok && note !== null) left('slates.nodes')
      return ok
    })
  }
  if (out.importedFrom) out.importedFrom = importedFrom(out.importedFrom, left)
  return out
}

/** What was left out, by name: [{ name, count }], the most first. A name is the file's, so it is kept short and plain. */
export function leftOut({ most = 200 } = {}) {
  const counts = new Map()
  return {
    add(name) {
      const plain = /^[A-Za-z0-9_.-]{1,80}$/.test(name) ? name : `${name.split('.')[0]}.(another name)`
      const key = counts.has(plain) || counts.size < most ? plain : '(other names)'
      counts.set(key, (counts.get(key) || 0) + 1)
    },
    list: () => [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
  }
}
