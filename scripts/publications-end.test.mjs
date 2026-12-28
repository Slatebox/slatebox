// Every publication ends with its person's right to it: it names the watch that ends it (or that has it read again), or it is
// written here why it needs none. A new one is red here until it does either.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const ts = createRequire(new URL('web/app/package.json', root))('typescript')

// The watches, and what each is: link-protection/live-recheck-meteor.js unless said otherwise.
const WATCHES = {
  keepSlateReadable: 'ends it once its person may not read the slate (or not what may asks)',
  keepSlateEditing: 'ends it once their editing is no longer as it was when it opened',
  keepSlateManaged: 'ends it once they may not manage the slate\'s sharing',
  keepProjectOpen: 'ends it once they have no role in the project',
  keepProjectList: 'ends it once they may not see one of the projects',
  keepTeamOpen: 'ends it once they are in the team no more, or without the claim',
  followReading: 'has it read again once they may not read the slate, and then it is empty',
  'relaySeats.page': 'ends the room\'s seat with the right to it (common/relay-seats-meteor.js)',
  'regularPass.add': 'has it read again when what its access rests on changed, beside its own observers (link-protection/regular-pass.mjs)',
}
const watch = (name) => ({ watch: name })
const because = (reason) => ({ because: reason })

const PUBLICATIONS = {
  'enterprise/server/live/meteor.js': { "'live.listening'": watch('keepSlateReadable') },
  'enterprise/server/meteor.js': { "'connectors.forSlate'": watch('keepSlateReadable') },
  'enterprise/server/recipes/meteor.js': {
    "'recipes.forProject'": watch('keepProjectOpen'),
    "'recipes.liveProjects'": watch('keepProjectList'),
    "'recipes.runsFor'": watch('keepProjectOpen'),
    "'recipes.notesOn'": watch('keepSlateReadable'),
  },
  'web/app/server/agents/meteor.js': { "'agentTasks.forSlate'": watch('keepSlateReadable') },
  'web/app/server/agents/suggestions-publication.js': { "'agentSuggestions.forSlate'": watch('followReading') },
  'web/app/server/ai-control/index.mjs': { "'ai.surfaces.status'": because('which parts of the app have a model set: the same for everyone, and no right to lose') },
  'web/app/server/common/makePublication.js': {
    '{ [name]: fn }': because('a helper that no file uses: it publishes nothing by itself'),
    name: because('a helper that no file uses: it publishes nothing by itself'),
  },
  'web/app/server/growth/meteor.js': { foundUsAsk: because('their own account\'s field alone, chosen by their id') },
  'web/app/server/ideas/meteor.js': { "'ideas.forSlate'": watch('followReading') },
  'web/app/server/learn/in-flight.js': { IN_FLIGHT_PUBLICATION: because('the courses they build themselves, chosen by their id') },
  'web/app/server/methods/collaborators.js': { 'CONSTANTS.publications.collaborators.seat': watch('relaySeats.page') },
  'web/app/server/methods/creative-slates.js': { "'creativeSlates.state'": watch('followReading'), "'slates.presentationState'": watch('followReading') },
  'web/app/server/methods/daily.js': { "'meter.calls'": watch('keepSlateReadable') },
  'web/app/server/methods/joined-slates.js': {
    "'joinedSlates.index'": because('one number of their own record, chosen by their id'),
    "'joinedSlates.rows'": because('the names of slates in their own history: each is asked about again when the slate or its sharing changes, and leaves the list on a no'),
  },
  'web/app/server/methods/workshop-rooms.js': { "'workshops.room'": watch('regularPass.add') },
  'web/app/server/presence/publication.js': { "'agentPresence.forSlate'": watch('followReading') },
  'web/app/server/methods/agent-board-moves.js': { "'agentBoardMoves'": watch('keepSlateReadable') },
  'web/app/server/projects/meteor.js': {
    'CONSTANTS.publications.projects': watch('keepProjectList'),
    SLATE_CHANGES_PUBLICATION: because('a counter alone: who may list the project is asked again before each count is sent, and a no ends it (projects/slate-changes.mjs)'),
    PROJECT_ROLE_PUBLICATION: because('their own role in the project alone, which is what changes when the right ends (projects/live-role.mjs)'),
  },
  'web/app/server/publications.js': {
    'CONSTANTS.publications.slateAccess': watch('keepSlateManaged'),
    'CONSTANTS.publications.tags': because('the fixed catalog of tags, the same for everyone signed in'),
    'CONSTANTS.publications.aiContent': watch('keepSlateReadable'),
    'CONSTANTS.publications.slateOperationRuns': watch('keepSlateReadable'),
    'CONSTANTS.publications.iconPacks': watch('keepTeamOpen'),
    sessionAccountFlag: because('two fields of their own account, chosen by their id'),
    'CONSTANTS.publications.users.me': because('their own account, chosen by their id'),
    'CONSTANTS.publications.shareableSlate': because('a slate only while it is theirs: the query itself names its owner, so it leaves when the owner changes'),
    'CONSTANTS.publications.messages': watch('keepSlateReadable'),
    'CONSTANTS.publications.comments': watch('keepSlateReadable'),
    'CONSTANTS.publications.collaboration': watch('keepSlateReadable'),
    'CONSTANTS.publications.organizations': watch('keepTeamOpen'),
    'CONSTANTS.publications.orgUsers': watch('keepTeamOpen'),
    TEAM_PEOPLE: watch('keepTeamOpen'),
    'CONSTANTS.publications.orgUsersForGuest': watch('keepSlateReadable'),
    'CONSTANTS.publications.claims': because('the fixed catalog of claims, which says nothing of who has one'),
    'CONSTANTS.publications.permissions': watch('keepTeamOpen'),
    'CONSTANTS.publications.approvalRequests': because('the requests they made themselves: the query names them'),
    'CONSTANTS.publications.transcripts': watch('keepSlateReadable'),
    "'organizationSettings'": watch('keepTeamOpen'),
  },
  'web/app/server/rooms/meteor.js': {
    "'rooms.forHost'": because('a room they opened themselves: the queries name its host, which never changes'),
    "'rooms.liveForHost'": because('the room they opened themselves: the query names its host, which never changes'),
    "'rooms.reactionsForHost'": because('counts of reactions in a room they opened themselves, whose host never changes'),
  },
  'web/app/server/slates-opened/meteor.js': { OPENED_CHANGES_PUBLICATION: because('one number for a person\'s own marks: how often a slate their lists leave out has changed, never which slate or what is on it') },
  'web/app/server/voting/meteor.js': { "'votes.forSlate'": watch('followReading') },
}

function* files(dir) {
  for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const path = `${dir}${entry.name}`
    if (entry.isDirectory()) yield* files(`${path}/`)
    else if (/\.(m?js|jsx|tsx?)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) yield path
  }
}

/** What each publication in this source calls, also through functions of the same file: Map of its name → the calls. */
function published(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const own = new Map()
  const found = new Map()
  const isFunction = (node) => ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
  const each = (node, fn) => { fn(node); ts.forEachChild(node, (child) => each(child, fn)) }
  const callsOf = (node, seen) => {
    const calls = new Set()
    each(node, (at) => {
      if (!ts.isCallExpression(at)) return
      const name = at.expression.getText()
      calls.add(name)
      // publishRows.call(this, …) runs publishRows
      const local = name.replace(/\.(call|apply)$/, '')
      if (!own.has(local) || seen.has(local)) return
      seen.add(local)
      for (const call of callsOf(own.get(local), seen)) calls.add(call)
    })
    return calls
  }
  each(source, (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) own.set(node.name.text, node)
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && isFunction(node.initializer)) own.set(node.name.text, node.initializer)
  })
  each(source, (node) => {
    if (!ts.isCallExpression(node) || !/\bpublish$/.test(node.expression.getText()) || !/Meteor|server/.test(node.expression.getText())) return
    const [first, second] = node.arguments
    const name = first.kind === ts.SyntaxKind.NullKeyword ? second.name?.text ?? 'null' : first.getText()
    assert.ok(!found.has(name), `${path} publishes ${name} twice: give each a name of its own`)
    found.set(name, callsOf(node, new Set()))
  })
  return found
}

/** What is wrong with these publications against the list, one line each. */
function wrong(sources, list) {
  const out = []
  const known = new Set()
  for (const [path, text] of sources) {
    if (!text.includes('publish')) continue
    for (const [name, calls] of published(path, text)) {
      known.add(`${path} ${name}`)
      const says = list[path]?.[name]
      if (!says) out.push(`${path} publishes ${name}: name the watch that ends it with its person's right, or write why it needs none`)
      else if (says.watch && !calls.has(says.watch)) out.push(`${path} ${name}: ${says.watch} is not called`)
    }
  }
  for (const [path, names] of Object.entries(list)) for (const name of Object.keys(names)) if (!known.has(`${path} ${name}`)) out.push(`${path} no longer publishes ${name}`)
  return out
}

const sources = [...files('web/app/server/'), ...files('web/app/imports/'), ...files('enterprise/server/')].map((path) => [path, readFileSync(new URL(path, root), 'utf8')])

test('every publication has its watch, or a reason why it needs none', () => {
  assert.deepEqual(wrong(sources, PUBLICATIONS), [])
  for (const [path, names] of Object.entries(PUBLICATIONS)) {
    for (const [name, says] of Object.entries(names)) assert.ok(says.watch ? WATCHES[says.watch] : says.because.length > 30, `${path} ${name}`)
  }
})

test('one that is new, or whose watch went, is named', () => {
  const text = 'async function rows(sub) { await keepIt(sub) }\nMeteor.publish(\'a\', async function () { return rows.call(this, this) })\nMeteor.publish(\'b\', () => null)\nMeteor.publish(null, function mine() {})'
  const list = { 'x.js': { "'a'": watch('keepIt'), "'b'": because('nothing'), mine: because('nothing') } }
  assert.deepEqual(wrong([['x.js', text]], list), [])
  assert.equal(wrong([['x.js', text.replace('await keepIt(sub)', '')]], list).length, 1)
  assert.equal(wrong([['x.js', `${text}\nMeteor.publish('c', () => null)`]], list).length, 1)
  assert.equal(wrong([['x.js', text.replace("Meteor.publish('b', () => null)", '')]], list).length, 1)
})

// keptFeed (imports/ui/common/kept-feed.mjs) asks again for what the server ended, or could not answer; a plain subscribe asks
// for neither, or only for the first. (Read in the text: a page left without it shows its lists all the same, and only stays
// without them after one ended. What it does is run in scripts/feeds-end.test.mjs.)
test('the pages ask again for a feed of the team that the server ended', () => {
  const lines = sources.filter(([path]) => path.startsWith('web/app/imports/')).flatMap(([path, text]) => text.split('\n')
    .filter((line) => /(Feed|subscribe)\((TEAM_PEOPLE|CONSTANTS\.publications\.(organizations|orgUsers|permissions|iconPacks|organizationSettings|claims))\b/.test(line)).map((line) => [path, line.trim()]))
  assert.ok(lines.length >= 8, `${lines.length} found`)
  for (const [path, line] of lines) assert.match(line, /\bkeptFeed\(/, `${path}: ${line}`)
})
