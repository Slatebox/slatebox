// The slate menu: its short first level, its submenus, and the tools for a group that wait while nobody else is here
// (owner, 2026-12-24: "this has grown far too long", and "should they be even available when there is no one else on the
// slate?"). The order and the rule are imports/ui/common/slateMenu.mjs. Who may see a line is the toolbar's own list, read
// here from its source and run for one person after another, so this table follows the page's conditions, never a copy.
// The menu in a browser, alone and with a second person: slate-menu.spec.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { offersReport } from '../web/app/imports/api/common/slate-reports/offer.mjs'
import { SLATE_MENU_GROUPS, SLATE_MENU_PARTS, WAITS, headsFor, slateMenuLines, waitsForOthers } from '../web/app/imports/ui/common/slateMenu.mjs'

const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
const toolbar = read('components/CanvasToolbar.jsx')

// ---------- the page's own list, for one person ----------

const between = (from, to) => { const at = toolbar.indexOf(from); assert.ok(at > 0, from); return toolbar.slice(at + from.length, toolbar.indexOf(to, at)) }
const LIST = between('const allSlateItems = ', '.filter(Boolean)').replace(/<[A-Z]\w* \/>/g, 'null')
const IN_HEADER = between('const linkInHeader = ', '\n')
const LARGER = new Set(JSON.parse(between('const LARGER_SCREEN_ITEMS = new Set(', ')').replaceAll("'", '"')))
// a name this table does not set is a stub, so a new condition that needs one fails here with its name
const HANDLERS = new Set(['startRename', 'onSettings', 'openVoting', 'openIdeas', 'setSyncedCards', 'openSignOff', 'onHistory', 'navigate', 'copyLink', 'openMermaid', 'setConnectAgent',
  'onOutput', 'openImport', 'makeCopy', 'deleteSlate', 'afterSlateMenu', 'courseBuilderLink', 'setLinkPhotos'])
const run = (source, facts) => new Function('facts', `with (facts) { return (${source}) }`)(new Proxy(facts, { // eslint-disable-line no-new-func
  has: (_, name) => typeof name === 'string',
  get: (_, name) => { if (name === Symbol.unscopables) return undefined; if (name in facts) return facts[name]; if (name in globalThis) return globalThis[name]
    if (HANDLERS.has(name)) return () => {}
    throw new Error(`the slate menu reads ${String(name)}, which this table does not know`) },
}))

const UNLISTED = { isUnlisted: true }, PUBLIC = { isPublic: true }, PRIVATE = { isPrivate: true }
const ACCOUNT = { _id: 'me', orgId: 'team' }, GUEST = { _id: 'me', isAnonymous: true }
function person({ user = ACCOUNT, own = false, edit = false, privacy = UNLISTED, wide = true, phone = false, student = false, team = false, board = false, enterprise = true, overlay = false,
  library = false, copying = true, others = 0, connected = true, running = {}, busy = false, photos = false, reports = false } = {}) {
  const slate = { shareId: 's', userId: own ? user?._id : 'someone', orgId: team ? 'team' : 'other', options: { id: 's1', copying } }
  const facts = { user, slate, privacy, busy, route: 's', manage: edit, owner: own, guest: Boolean(user?.isAnonymous), narrow: phone || !wide, overlayKind: overlay, onWorkshop: board, draftBoards: board ? [{}] : [],
    syncedCardsSlot: enterprise ? {} : undefined, credit: library ? { text: 'Copied from Retro in the library', href: '/library' } : null, working: busy ? WAITS.busy : null,
    studentHere: () => student, photoLinksHere: () => photos, slateReportsHere: () => reports, offersReport, report: { open: () => {} }, copyAllowed: (options) => options.copying, CONNECT_AGENT_WORDS: { label: 'Connect your agent (MCP)', hint: 'Claude, ChatGPT, Cursor and more' }, WAITS,
    waits: (key) => waitsForOthers({ others, connected, owner: own, running: running[key] }) }
  facts.linkInHeader = run(IN_HEADER, facts)
  return run(LIST, facts).filter(Boolean).filter((item) => !phone || !LARGER.has(item.key))
}
// as it reads: a group is its label with its lines, a divider a dash
const says = (who) => slateMenuLines(person(who)).map((line) => (line === 'divider' ? '-' : line.items ? `${line.label} > ${line.items.map((one) => one.label).join(', ')}` : line.label))
const count = (who) => says(who).filter((line) => line !== '-').length

const SESSION = 'Run a session > Vote and timer, Private ideas'
const VERSIONS = 'Versions and sign-off > Versions, Mark as reviewed'
const FILES = 'Import and export > Export, Import a diagram, Mermaid, Outline, Embed'
const MCP = 'Connect your agent (MCP)'
const COPIES = 'Make a copy or course > Make a copy, Make a course from this slate'
const STYLE = ['Rename', 'Slate style', 'Slate settings']

test('each person gets a short first level, with the lines they had', () => {
  const table = [
    ['the owner', { own: true, edit: true }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES, 'Delete slate…']],
    // the design studio's Photos by link stands with the files, so the first level stays as it was
    ['the owner, Photos by link on', { own: true, edit: true, photos: true }, [...STYLE, '-', SESSION, VERSIONS, 'Import and export > Export, Import a diagram, Photos by link, Mermaid, Outline, Embed', MCP, '-', COPIES, 'Delete slate…']],
    ['a guest who edits, Photos by link on', { user: GUEST, edit: true, photos: true }, [...STYLE, '-', SESSION, 'Import and export > Export, Mermaid, Outline, Embed', MCP, '-', 'Make a copy']],
    ['the owner, private', { own: true, edit: true, privacy: PRIVATE }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES, 'Delete slate…']],
    ['the owner of a board', { own: true, edit: true, board: true }, [...STYLE, '-', SESSION, VERSIONS, FILES, `Connect > ${MCP}, Linear cards`, '-', COPIES, 'Delete slate…']],
    ['the owner of a board, self-hosted with no enterprise code', { own: true, edit: true, board: true, enterprise: false }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES, 'Delete slate…']],
    ['an editor', { edit: true }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES]],
    ['an editor, private', { edit: true, privacy: PRIVATE }, [...STYLE, 'Copy link', '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES]],
    ['a guest who edits', { user: GUEST, edit: true }, [...STYLE, '-', SESSION, 'Import and export > Export, Mermaid, Outline, Embed', MCP, '-', 'Make a copy']],
    ['a guest on their own slate', { user: GUEST, own: true, edit: true }, [...STYLE, '-', SESSION, 'Import and export > Export, Mermaid, Outline, Embed', MCP, '-', 'Make a copy', 'Delete slate…']],
    ['someone who views, unlisted', {}, ['Versions', 'Import and export > Import a diagram, Mermaid, Outline', MCP, '-', 'Make a course from this slate']],
    ['someone who views, public', { privacy: PUBLIC }, ['Versions', 'Import and export > Import a diagram, Mermaid, Outline', MCP, '-', COPIES]],
    ['someone who views, public, copying off', { privacy: PUBLIC, copying: false }, ['Versions', 'Import and export > Import a diagram, Mermaid, Outline', MCP, '-', 'Make a course from this slate']],
    ['someone who views, private', { privacy: PRIVATE }, ['Copy link', '-', 'Versions', 'Import and export > Import a diagram, Mermaid, Outline', MCP, '-', 'Make a course from this slate']],
    ['a teammate who views', { team: true }, [VERSIONS, 'Import and export > Import a diagram, Mermaid, Outline', MCP, '-', 'Make a course from this slate']],
    ['no account', { user: null }, ['Import and export > Mermaid, Outline', MCP]],
    ['no account, a narrow window', { user: null, wide: false }, ['Copy link', '-', 'Import and export > Mermaid, Outline', MCP]],
    ['a guest who views a public slate', { user: GUEST, privacy: PUBLIC }, ['Import and export > Mermaid, Outline', MCP, '-', 'Make a copy']],
    ['a student, own slate', { own: true, edit: true, student: true }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', 'Make a copy', 'Delete slate…']],
    ['a student who views', { student: true }, ['Versions', 'Import and export > Import a diagram, Mermaid, Outline', MCP]],
    ['the owner on a phone', { own: true, edit: true, phone: true }, [...STYLE, '-', VERSIONS, 'Import and export > Export, Mermaid, Outline', MCP, '-', COPIES, 'Delete slate…']],
    ['the owner on a phone, view mode', { own: true, phone: true }, ['Versions', 'Import and export > Mermaid, Outline', MCP, '-', COPIES]],
    ['someone who views on a phone', { phone: true }, ['Copy link', '-', 'Versions', 'Import and export > Mermaid, Outline', MCP, '-', 'Make a course from this slate']],
    ['the owner of a slate with its own drawing', { own: true, edit: true, overlay: true }, [...STYLE, '-', VERSIONS, FILES.replace(', Outline', ''), MCP, '-', 'Delete slate…']],
    ['the owner of a library copy', { own: true, edit: true, library: true }, [...STYLE, '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES, 'Delete slate…']],
    ['the owner of a library copy, a narrow window', { own: true, edit: true, library: true, wide: false }, [...STYLE, 'Copied from Retro in the library', '-', SESSION, VERSIONS, FILES, MCP, '-', COPIES, 'Delete slate…']],
  ]
  for (const [who, facts, lines] of table) assert.deepEqual(says(facts), lines, who)
})

test('nine lines at most for everyone; ten only with a library copy\'s credit in a narrow window', () => {
  const yes = [true, false]
  let seen = 0
  for (const user of [ACCOUNT, GUEST, null]) for (const own of yes) for (const edit of yes) for (const privacy of [PRIVATE, UNLISTED, PUBLIC]) for (const screen of [{}, { wide: false }, { phone: true }])
    for (const student of yes) for (const team of yes) for (const board of yes) for (const overlay of yes) for (const library of yes) for (const photos of yes) {
      if (!user && (own || edit)) continue
      // photos: the design studio's Photos by link, off and on
      const facts = { user, own, edit, privacy, ...screen, student, team, board, overlay, library, photos }
      const lines = count(facts)
      const room = library && screen.wide === false ? 10 : 9
      assert.ok(lines >= 2 && lines <= room, `${lines}: ${JSON.stringify(facts)}`)
      seen += 1
    }
  assert.ok(seen > 1000)
})

// Report (public.slateReports.on, off by default; docs/slate-reports.md): the lines above are counted without it. It is one
// line more, so somebody who edits another person's slate can have ten.
test('Report on: one line more, the last one, on somebody else\'s slate only; every other line stands as it did', () => {
  const yes = [true, false]
  let offered = 0
  for (const user of [ACCOUNT, GUEST, null]) for (const own of yes) for (const edit of yes) for (const privacy of [PRIVATE, UNLISTED, PUBLIC]) for (const screen of [{}, { wide: false }, { phone: true }]) for (const student of yes) for (const team of yes) for (const board of yes) {
    if (!user && (own || edit)) continue
    const facts = { user, own, edit, privacy, ...screen, student, team, board }
    const before = says(facts), after = says({ ...facts, reports: true })
    const here = !own && !(team && user === ACCOUNT)
    assert.deepEqual(after, here ? [...before, '-', 'Report this slate'] : before, JSON.stringify(facts))
    if (here) offered += 1
  }
  assert.ok(offered > 100)
})

// 3D is no line of this menu: its switch stands beside the zoom control wherever 3D can be opened at all, on a phone, in a
// narrow window and in view mode too (a line only where that switch isn't on the screen). If a screen ever
// goes without the switch, its line belongs there, right after Slate settings.
test('See it in 3D is no line of the menu: the switch beside the zoom is there for everyone, on every screen', () => {
  assert.doesNotMatch(toolbar, /solidsHere|solid-view|key: 'solid'|in 3D/)
  assert.match(read('pages/Canvas.jsx'), /\{solidsHere\(\) && boardLoaded && !overlayKind && !asEmbed && slate\.current && \(\n\s*<React\.Suspense fallback=\{null\}>\n\s*<SolidButton /)
  const button = read('components/solid/SolidButton.jsx')
  assert.match(button, /if \(!element\) return null\n/)
  assert.equal(button.match(/return null/g).length, 1, 'nothing else leaves it out')
  assert.match(button, /\{phone \? side\(state \? '2d' : '3d', false\) : /)
  assert.match(button, /createPortal\(buttons, control \?\? element\)/, 'also where the zoom control is not drawn')
})

test('any set of lines: each stands once, no submenu of one or none, no divider with nothing beside it, no small print on the first level', () => {
  const keys = [...LIST.matchAll(/\{ key: '([a-z]+)'/g)].map((m) => m[1])
  assert.equal(keys.length, new Set(keys).size)
  const groups = Object.values(SLATE_MENU_GROUPS)
  const placed = SLATE_MENU_PARTS.flat().flatMap((key) => SLATE_MENU_GROUPS[key]?.keys ?? [key])
  assert.deepEqual([...placed].sort(), [...keys].sort(), 'every line of the menu has its place, and no place is for a line that is gone')
  for (let set = 0; set < 2 ** keys.length; set += 1) {
    const here = keys.filter((_, i) => set & (1 << i)) // eslint-disable-line no-bitwise
    const lines = slateMenuLines(here.map((key) => ({ key, label: key, hint: 'small print' })))
    const shown = lines.flatMap((line) => (line === 'divider' ? [] : line.items ? line.items.map((one) => one.key) : [line.key]))
    if (shown.length !== here.length || !here.every((key) => shown.includes(key))) assert.fail(`${here} became ${shown}`)
    for (const [i, line] of lines.entries()) {
      if (line === 'divider') { if (!i || i === lines.length - 1 || lines[i - 1] === 'divider') assert.fail(`a loose divider: ${here}`) }
      else if (line.items ? line.items.length < 2 || !line.items.every((one) => one.hint) || !groups.some((group) => group.label === line.label) : 'hint' in line) assert.fail(`${line.key}: ${here}`)
    }
  }
  assert.deepEqual(slateMenuLines([]), [])
  // a line nobody placed is never lost
  assert.deepEqual(slateMenuLines([{ key: 'delete' }, { key: 'newer' }]).map((line) => line.key ?? line), ['newer', 'divider', 'delete'])
})

// ---------- tools for a group ----------

test('a tool for a group waits only when this person is known to be alone and nothing of it runs', () => {
  for (const owner of [true, false]) for (const others of [0, 1, 7]) for (const connected of [true, false]) for (const running of [true, false]) for (const wasOn of [true, false]) {
    const alone = !others && connected && !running && !wasOn
    assert.equal(waitsForOthers({ others, connected, running, wasOn, owner }), alone ? (owner ? WAITS.aloneOwner : WAITS.alone) : null, JSON.stringify({ others, connected, running, wasOn, owner }))
  }
  assert.equal(waitsForOthers(), null, 'nothing known: never locked')
  assert.equal(WAITS.aloneOwner, 'Needs someone else on this slate. Share it first.')
  assert.equal(WAITS.alone, 'Needs someone else on this slate.', 'no Share button to send them to')
  for (const line of Object.values(WAITS)) assert.doesNotMatch(line, /\bAI\b|!|…/, line)
})

test('in the menu: vote and ideas wait alone, turn on with someone here, and each stays while its own round runs', () => {
  const off = (facts) => Object.fromEntries(person({ own: true, edit: true, ...facts }).filter((item) => item.off).map((item) => [item.key, item.off]))
  assert.deepEqual(off(), { vote: WAITS.aloneOwner, ideas: WAITS.aloneOwner })
  assert.deepEqual(off({ own: false }), { vote: WAITS.alone, ideas: WAITS.alone })
  assert.deepEqual(off({ others: 1 }), {})
  assert.deepEqual(off({ connected: false }), {}, 'an install with no live connection')
  assert.deepEqual(off({ running: { vote: true } }), { ideas: WAITS.aloneOwner })
  assert.deepEqual(off({ running: { ideas: true } }), { vote: WAITS.aloneOwner })
  assert.deepEqual(off({ busy: true, others: 1, board: true }), Object.fromEntries(['settings', 'colors', 'vote', 'ideas', 'linear', 'review', 'history'].map((key) => [key, WAITS.busy])))
})

test('the page: who is here is the header\'s own number, and only a room that is up can say nobody is', () => {
  assert.match(toolbar, /const people = useAtomValue\(collaborationUsers\)/)
  assert.match(toolbar, /const others = people\.length/)
  assert.match(toolbar, /useGroupTools\(\{ open: Boolean\(slateMenu \|\| presentMenu\), shareId: slate\?\.shareId \?\? route, others, owner \}\)/)
  assert.match(toolbar, /vote: Boolean\(vote\?\.round \|\| vote\?\.timer\)/)
  // Present to everyone here is for a group too; Let people join is how people come, and never waits for them
  const present = toolbar.slice(toolbar.indexOf('const presentItems = ['), toolbar.indexOf('const presentLeftOff'))
  assert.match(present, /key: 'everyone'[^]*?off: live\.offline \? WAITS\.reconnecting : live\.disabled \? WAITS\.moment : waits\('everyone'\)/)
  assert.equal(present.match(/waits\(/g).length, 1)
  const canvas = read('pages/Canvas.jsx')
  assert.match(canvas, /return Boolean\(live\?\.isCollabConnected\?\.\(\) && live\.synced !== false\)/)
  // the people of the slate before are never taken for people here
  assert.match(canvas, /slate\.current\?\.destroy\?\.\(\)\n\s*slate\.current = null\n[^]{0,120}setCurrentCollaborators\(\[\]\)/)
})

test('a line that is off stays in reach and says why, by tooltip, small print and description', () => {
  const line = toolbar.slice(toolbar.indexOf('const menuItem = '), toolbar.indexOf('const peerList'))
  assert.match(line, /aria-disabled=\{item\.off \? true : undefined\}/)
  assert.match(line, /onClick=\{item\.off \? undefined : /)
  assert.match(line, /aria-describedby=\{why\}/)
  assert.doesNotMatch(line, /[^-]disabled=/, 'never out of the arrows\' reach')
  assert.match(read('components/HeaderMenu.jsx'), /<MenuList \{\.\.\.props\} disabledItemsFocusable>/)
  assert.equal(read('components/HeaderSubmenu.jsx').match(/<MenuList [^>]*disabledItemsFocusable/g).length, 3)
})

test('the submenu comes with the toolbar: on a connection that is gone, Export and Versions stay in reach', () => {
  assert.match(toolbar, /^import HeaderSubmenu from '\.\/HeaderSubmenu'$/m)
})

// ---------- the pointer's way to a submenu ----------

test('a pointer on its way to the submenu keeps it open, on either side; one that goes down or away does not', () => {
  const right = { left: 300, right: 520, top: 100, bottom: 240 }
  assert.equal(headsFor({ x: 200, y: 120 }, { x: 220, y: 135 }, right), true, 'the diagonal')
  assert.equal(headsFor({ x: 200, y: 120 }, { x: 201, y: 150 }, right), false, 'down the lines')
  assert.equal(headsFor({ x: 200, y: 120 }, { x: 200, y: 121 }, right), false)
  assert.equal(headsFor({ x: 200, y: 120 }, { x: 190, y: 122 }, right), false, 'away')
  const left = { left: 40, right: 260, top: 100, bottom: 240 }
  assert.equal(headsFor({ x: 400, y: 120 }, { x: 380, y: 130 }, left), true)
  assert.equal(headsFor({ x: 400, y: 120 }, { x: 420, y: 130 }, left), false)
  assert.equal(headsFor({ x: 100, y: 120 }, { x: 110, y: 130 }, left), false, 'over it already')
})
