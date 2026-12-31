// What a team import takes of each row (server/team-export/fields.mjs): the fields it names, in their shapes; the rest is
// left out and counted. Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/team-export-fields.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { slateNamesWritten } from './slate-names.mjs'
import { leftOut, listedFields, listedSlate } from '../web/app/server/team-export/fields.mjs'
import { slateContent } from '../web/app/server/team-export/format.mjs'

const slate = (options = {}, more = {}) => ({ options: { name: 'Plan', ...options }, nodes: [{ options: { id: 'a', text: 'A' }, relationships: { associations: [] } }], ...more })
const read = (row, kind) => {
  const left = leftOut()
  const out = kind ? listedFields(kind, row, left.add) : listedSlate(row, left.add)
  return { out, left: Object.fromEntries(left.list().map(({ name, count }) => [name, count])) }
}

test('a slate keeps what the app stores with one, as it was', () => {
  const whole = slate({
    description: 'About', containerStyle: { backgroundColor: '#fff' }, viewPort: { showGrid: true }, defaultLineColor: '#333333', style: { id: 'ink', v: 1 }, styleOriginal: { nodes: [], options: {} }, space3d: { unit: 'mm', scale: 2 },
    nodeOrder: ['a'], layoutType: { val: 'none' }, mindMapMode: true, autoResizeNodesBasedOnText: false, followMe: true, huddleType: 'audio', huddleEnabled: false,
    infographic: { v: 2 }, workshopOrigin: { x: 1, y: 2 }, basedOnTemplate: true, templatePrompt: 'x', creationBrief: 'A plan', briefSource: 'home', startTalk: { brief: 'A plan', state: 'talk', v: 1 },
    firstRun: { key: 'k', v: 1 }, educatorStart: { start: 'poll', v: 1 }, ai: { isConversation: { active: true } }, uploadedFiles: [{ name: 'a.pdf' }], welcomeAid: 'c1',
    allowCopy: false, openOn: 'a', learn: { compiled: true }, up: { shareId: 'x' }, level: 'Containers', staticImage: 'https://x.example/a.png', staticImageTimestamp: 5,
  }, {
    description: 'Older', creative: { revision: 3, model: { kind: 'workshop' } }, boards: { b1: { revision: 1 } }, boardSeq: 2, boardsRevision: 0, nativeConversationRevision: 4, nativeCanvasDrawing: true,
    security: { v: 1, notes: {} },
  })
  const left = leftOut()
  assert.deepEqual(listedSlate(structuredClone(whole), left.add, { aboveCame: true }), whole)
  assert.deepEqual(left.list(), [])
  // the slate above it, only when that one came along
  assert.equal('up' in read(structuredClone(whole)).out.options, false)
})

test('what this server would trust, and any other name, is left out and counted', () => {
  const { out, left } = read(slate(
    { userNameOverride: 'Slatebox', madeByAgent: 'Claude', guess: 1, 'odd name!': 1 },
    { libraryRef: { itemId: 'i' }, lastNativeCanvasProposal: 'p', guestEditKey: 'k', comments: [1], collaborators: [1], chatHistory: [1], isPublic: true, graph: {}, managedBy: { key: 'x' }, heldOwnerId: 'u' },
  ))
  assert.deepEqual(out, slate())
  assert.deepEqual(left, {
    'options.userNameOverride': 1, 'options.madeByAgent': 1, 'options.guess': 1, 'options.(another name)': 1, 'slates.libraryRef': 1, 'slates.lastNativeCanvasProposal': 1, 'slates.guestEditKey': 1,
    'slates.comments': 1, 'slates.collaborators': 1, 'slates.chatHistory': 1, 'slates.isPublic': 1, 'slates.graph': 1, 'slates.managedBy': 1, 'slates.heldOwnerId': 1,
  })
  // what is set again here is no loss, nor is a field that held nothing
  assert.deepEqual(read(slate({ id: 'x', isPublic: true, searchText: 'plan', accessKey: 'k', userNameOverride: null }, { _id: 's', userId: 'u', revision: 9 })), { out: slate(), left: {} })
})

test('a file cannot say which hidden notes a slate\'s picture was made without: the picture waits until this server makes it again', () => {
  const { out, left } = read(slate({ staticImage: 'https://x.example/a.png' }, { previewHid: ['a'] }))
  assert.deepEqual([out.previewHid, out.options.staticImage, left], [undefined, 'https://x.example/a.png', {}])
})

test('a room\'s clock and the sizes an older page took away are this server\'s own: a file brings none, nobody is told of a loss, and the slate is the same with or without them', () => {
  const own = { roomTime: { at: 5 }, solidGone: { a: { thickness: 3 } } }
  assert.deepEqual(read(slate({}, own)), { out: slate(), left: {} })
  assert.deepEqual(slateContent(slate({}, own)), slateContent(slate()))
  assert.deepEqual(read(slate({}, { emptySaves: [{ saves: ['a'], savesBy: 'b' }] })), { out: slate(), left: {} })
})

test('a field of the wrong shape is left out: a name that is an object, a counter that is words, a note that is no note', () => {
  const { out, left } = read({ ...slate({ name: { $: 1 }, viewPort: 'big', mindMapMode: 'yes', uploadedFiles: {} }, { boardSeq: 'many', boardsRevision: -1, nativeConversationRevision: 1.5, creative: [1], nativeCanvasDrawing: 1 }), nodes: [null, 'words', 7, [], { options: 'x' }, { options: { id: 'a' } }, { id: 'flat', text: 'An older note' }] })
  assert.deepEqual(out, { options: {}, nodes: [{ options: { id: 'a' } }, { id: 'flat', text: 'An older note' }] })
  assert.deepEqual(left, {
    'slates.nodes': 4, 'options.name': 1, 'options.viewPort': 1, 'options.mindMapMode': 1, 'options.uploadedFiles': 1, 'slates.boardSeq': 1, 'slates.boardsRevision': 1,
    'slates.nativeConversationRevision': 1, 'slates.creative': 1, 'slates.nativeCanvasDrawing': 1,
  })
})

test('where a slate came from stays on it as what a file said', () => {
  const from = { format: 'Visio', fileName: 'a.vsdx', sha256: 'f'.repeat(64), sourceUrl: 'https://x.example/a' }
  assert.deepEqual(read(slate({}, { importedFrom: from })).out.importedFrom, { ...from, fromArchive: true })
  const odd = read(slate({}, { importedFrom: { format: { a: 1 }, sourceUrl: 'javascript:alert(1)', fromArchive: false, more: 1 } }))
  assert.deepEqual([odd.out.importedFrom, odd.left], [{ fromArchive: true }, { 'slates.importedFrom.format': 1, 'slates.importedFrom.sourceUrl': 1 }])
})

test('comments, presentations and their chats keep the fields they are made with', () => {
  const comment = { text: 'Hi', timestamp: 5, nodeId: 'a', createdByUserName: 'Ana', read: false, resolved: true, priority: 5, fromAgent: true, mentionedTeamMembers: ['u'] }
  assert.deepEqual(read({ ...comment, _id: 'c', slateId: 's', createdByUserId: 'u', pinned: true }, 'comments'), { out: comment, left: { 'comments.pinned': 1 } })
  // what a comment's deleted note said stays on this server: it isn't in the file, and nothing is said of it
  assert.deepEqual(read({ ...comment, noteWords: 'Door code', noteWordsAt: 4 }, 'comments'), { out: comment, left: {} })
  const deck = {
    name: 'Talk', description: '', version: 2, timestamp: 5, created: new Date(5), updated: new Date(6), publishedAt: new Date(7), author: 'Ana', viewpoints: [], direction: { steps: [] }, style: { id: 'ink' }, deck: { version: 5, steps: [] },
    presentationData: '{}', slateJSON: '{}', speakerNotes: [], quality: {}, showNarrative: true, playOnHover: false, isEmbedded: false, automatic: false, imagesDay: '2026-12-22', imagesFound: 1, planVersion: 5, layoutKey: 'k', promptsKey: 'p',
  }
  assert.deepEqual(read({ ...deck, _id: 'p', slateShareId: 's', userId: 'u', sourceOwnerId: 'someone', isPublished: true, learn: { itemId: 'i' } }, 'presentations'), { out: deck, left: { 'presentations.learn': 1 } })
  const chat = { version: 1, prompt: { role: 'user', content: 'x' } }
  assert.deepEqual(read({ ...chat, _id: 'x', slateShareId: 's', userId: 'u' }, 'presentationChats'), { out: chat, left: {} })
})

test('a file with a great many names makes a short report', () => {
  const left = leftOut({ most: 3 })
  for (let i = 0; i < 5000; i++) left.add(`options.n${i}`)
  assert.deepEqual(left.list(), [{ name: '(other names)', count: 4997 }, { name: 'options.n0', count: 1 }, { name: 'options.n1', count: 1 }, { name: 'options.n2', count: 1 }])
})

test('a slate as the canvas saves it loses nothing worth a word', () => {
  // everything the engine writes (slateboxjs core/Serialization.ts serializeSlateOptions), as an ordinary slate holds it
  const saved = {
    id: 'x', name: 'Plan', description: '', container: 'slate', instance: 'i', shareId: 's', enabled: true, allowDrag: true, followMe: false, mindMapMode: false, autoResizeNodesBasedOnText: true,
    useLayoutQuadrants: false, autoEnableDefaultFilters: true, showbirdsEye: false, sizeOfbirdsEye: 200, showMultiSelect: true, showZoom: true, showUndoRedo: true, showStatus: true, showLocks: true,
    isPublic: false, isUnlisted: false, isPrivate: true, isTemplate: false, basedOnTemplate: false, allowCollaboration: true, defaultLineColor: '#333', style: { id: 'ink' }, infographic: {}, styleOriginal: {},
    layoutType: { val: 'none' }, disableAutoLayoutOfManuallyPositionedNodes: true, nodeOrder: [], huddleType: 'audio', huddleEnabled: true, tags: [], templateMarkdown: '', templatePrompt: '', ai: {},
    collabBaseline: { t: 1, c: 1 }, viewPort: {}, containerStyle: {},
  }
  assert.deepEqual(read(slate(saved)).left, {})
  assert.deepEqual(read(slate({ ...saved, tags: ['plan'], templateMarkdown: 'Words' })).left, { 'options.tags': 1, 'options.templateMarkdown': 1 })
})

// Whether an import takes the field in some shape, or leaves it out without a word because this server sets it again
const decided = (kind, name) => {
  if (['x', true, 1, {}, []].some((value) => name in listedFields(kind, { [name]: value }))) return true
  const left = leftOut()
  listedFields(kind, { [name]: 'x' }, left.add)
  return !left.list().length
}

test('every setting the server stores on a slate is one an import takes, sets again, or refuses on purpose', () => {
  // (boardSource: the connected tool a board's cards come from, which this server has no connection to)
  const refused = new Set(['madeByAgent', 'userNameOverride', 'drawLink', 'boardSource', 'textSearch', 'nameSearch', 'descriptionSearch', 'isSharing', 'allowCollaboration', 'lastSavedGoogleDocUrl', 'staticFrameImage'])
  const notes = new Set(['text', 'id', 'xPos', 'yPos', 'link', 'image', 'backgroundColor', 'name_text_options', 'page', 'styleRole']) // a note's own
  const names = new Set()
  const walk = (dir) => {
    for (const item of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
      if (item.isDirectory()) { if (item.name !== 'node_modules') walk(`${dir}${item.name}/`) }
      else if (/\.m?js$/.test(item.name)) for (const [, name] of readFileSync(new URL(dir + item.name, import.meta.url), 'utf8').matchAll(/['"`]options\.([A-Za-z]\w*)/g)) names.add(name)
    }
  }
  walk('../web/app/server/')
  assert.ok(names.size > 20)
  assert.deepEqual([...names].filter((name) => !decided('options', name) && !refused.has(name) && !notes.has(name)), [], 'add it to server/team-export/fields.mjs, or a team that moves loses it')
})

test('every name the server writes at the top of a slate is one an import takes, sets again, or refuses on purpose', () => {
  // who holds it here, the library's and the class's own marks, and what an agent already did: this server trusts them, so no file may say them
  const refused = new Set(['library', 'classCopy', 'classCopyFrom', 'held', 'heldOwnerId', 'formerOwnerId', 'leftFrom', 'lastNativeCanvasProposal',
    // (what an import keeps until its team goes live; it takes this name out of every row of a file, import-core OWNERSHIP)
    'importedVisibility'])
  const names = slateNamesWritten(new URL('../web/app/server/', import.meta.url))
  for (const known of ['nodes', 'options', 'lastSaved', 'projectId', 'previewHid', 'solidGone', 'roomTime']) assert.ok(names.has(known), `the search finds ${known}`)
  assert.deepEqual([...names].filter((name) => !decided('slates', name) && !refused.has(name)).sort(), [], `decide in server/team-export/fields.mjs what an import does with it. If it is this server's own and no part of what
the slate holds, it goes into NOT_IN_A_FILE (format.mjs) too, never into another list there: a server from before counts it in the slate's hash and leaves the slate out`)
})
