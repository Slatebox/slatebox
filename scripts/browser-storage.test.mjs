// What the app keeps in this browser, and when it goes (web/app/imports/api/common/browser-storage.mjs). The list is read
// against the app's own code: a name the code stores under that the list does not have fails here, so a new one is never
// forgotten, and so does a name on the list the code no longer uses. Words (what someone typed, a slate's or a person's
// words) go at the person's own Sign out, a class card's change and a deleted account, or are taken as they are read;
// when only the server ended the session, a person's words stay for that same person.
// Run: node --test scripts/browser-storage.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { typedWords } from '../web/app/imports/api/common/typed-words.mjs'
import { STILL_HERE, createHandOn, launchedHere } from '../web/app/imports/ui/lti/hand-on.mjs'
import { BROWSER_STORAGE, CONVERSATION_PREFIXES, CONVERSATIONS_GO, DEVICE_WORDS, DRAFT_PREFIXES, HISTORY_KEPT_HERE, SESSION_END, TYPED_PREFIX, forgetAtSessionEnd, forgetWordsHere, hasConversations } from '../web/app/imports/api/common/browser-storage.mjs'

const ROOT = new URL('../', import.meta.url).pathname
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const CLIENT = ['web/app/imports', 'web/app/client', 'enterprise/client', 'enterprise/common', 'web/app/public/sw.js']
const sources = (roots) => {
  const out = []
  const walk = (path) => {
    let info
    try { info = statSync(join(ROOT, path)) } catch { return }
    if (info.isDirectory()) { for (const name of readdirSync(join(ROOT, path))) if (name !== 'node_modules') walk(join(path, name)) } else if (/\.(m?js|jsx)$/.test(path) && !/\.test\./.test(path)) out.push(path)
  }
  roots.forEach(walk)
  return out
}
const files = sources(CLIENT).filter((path) => !path.endsWith('browser-storage.mjs'))
const text = new Map(files.map((path) => [path, read(path)]))

// The page loads only the clearing and its short lists (clear-browser-storage.mjs); they say exactly what the list says
test('what the page clears is what the list says, and no page loads the whole list', () => {
  const names = (entries) => entries.map(({ key, store, prefix }) => [key, store, prefix])
  assert.deepEqual(CONVERSATION_PREFIXES, BROWSER_STORAGE.filter((entry) => entry.conversation).map((entry) => entry.key))
  assert.deepEqual(DRAFT_PREFIXES, BROWSER_STORAGE.filter((entry) => entry.draft).map((entry) => entry.key))
  assert.deepEqual(names(DEVICE_WORDS), names(BROWSER_STORAGE.filter((entry) => entry.words && entry.cleared.includes('sign-out') && !entry.by && !entry.conversation && !entry.draft && !entry.typing)))
  assert.deepEqual([TYPED_PREFIX], BROWSER_STORAGE.filter((entry) => entry.typing).map((entry) => entry.key))
  assert.deepEqual(names(SESSION_END), names(BROWSER_STORAGE.filter((entry) => entry.cleared.includes('session-end') && !entry.by)))
  assert.deepEqual(files.filter((path) => /from ['"][^'"]*\/browser-storage\.mjs['"]/.test(text.get(path))), [])
  assert.ok(files.filter((path) => /\/clear-browser-storage\.mjs['"]/.test(text.get(path))).includes('web/app/imports/api/client/signOut.js'))
})

// A storage name the code uses: the first word given to getItem/setItem/removeItem, a constant named as a key, a prefix or
// a channel, and a word shaped like a prefix ('slatebox:…:', 'sb-….') in a file that touches storage.
const NAMED = /^(?:slatebox|sb|Meteor)[-:._]\w|^(?:mui-mode|nativeEdit:|react-router-scroll-positions|sourcesByVersion|MeteorDynamicImportCache)$/
function storedNames() {
  const found = new Map()
  const add = (name, path) => { if (!found.has(name)) found.set(name, new Set()); found.get(name).add(path) }
  for (const [path, src] of text) {
    const touches = /Storage|getItem|setItem|removeItem|indexedDB|caches\./.test(src)
    for (const m of src.matchAll(/\.(?:setItem|getItem|removeItem)\(\s*(['"`])([^'"`$\\]+)/g)) add(m[2], path)
    for (const m of src.matchAll(/\b(?:const|let|var)\s+(?:\w*(?:KEY|Key|PREFIX|Prefix|STORAGE|STORE|CHANNEL)\w*|SHELL|ASSETS)\s*=\s*(?:\([^)]*\)\s*=>\s*)?(['"`])([^'"`$\\]+)/g)) if (NAMED.test(m[2])) add(m[2], path)
    if (touches) for (const m of src.matchAll(/(['"`])((?:slatebox|sb)[-:._][\w.:-]*[:.])\1/g)) add(m[2], path)
  }
  return found
}
const listed = (name) => BROWSER_STORAGE.some((entry) => name === entry.key || (entry.prefix && name.startsWith(entry.key)))

test('every name the app stores under is on the list, with whose it is, its words and when it goes', () => {
  const names = storedNames()
  assert.ok(names.size > 60, `found ${names.size}`)
  const missing = [...names].filter(([name]) => !listed(name)).map(([name, where]) => `${name} (${[...where].join(', ')})`)
  assert.deepEqual(missing, [], 'add these to BROWSER_STORAGE in browser-storage.mjs')
})

test('nothing on the list that the code no longer uses', () => {
  const everywhere = [...sources([...CLIENT, 'web/app/packages', 'enterprise/server']).map(read), read('web/app/imports/api/common/sign-out.mjs')].join('\n')
  const stale = BROWSER_STORAGE.filter((entry) => !entry.vendor && !everywhere.includes(entry.key)).map((entry) => entry.key)
  assert.deepEqual(stale, [])
  assert.equal(new Set(BROWSER_STORAGE.map((entry) => entry.key)).size, BROWSER_STORAGE.length, 'one line each')
})

test('the list is whole: each line says where, whose, words and when it goes, and words never stay for good', () => {
  const CLEARED = new Set(['sign-out', 'session-end', 'gone', 'taken', 'expiry', 'tab', 'never'])
  for (const entry of BROWSER_STORAGE) {
    assert.ok(['local', 'session', 'indexeddb', 'cache'].includes(entry.store), entry.key)
    assert.ok(['person', 'device', 'slate'].includes(entry.whose), entry.key)
    assert.equal(typeof entry.words, 'boolean', entry.key)
    assert.ok(entry.cleared.length && entry.cleared.every((when) => CLEARED.has(when)), entry.key)
    if (entry.cleared.includes('never')) assert.equal(entry.cleared.length, 1, `${entry.key}: never and something else`)
    // words go at a Sign out, or as they are read
    if (entry.words) assert.ok(entry.cleared.includes('sign-out') || entry.cleared.includes('taken'), `${entry.key} holds words and stays`)
    // a person's words that stay after the server ended a session are theirs alone: their id is in the name
    if (entry.words && entry.whose === 'person' && !entry.cleared.includes('session-end') && !entry.cleared.includes('taken') && entry.store === 'local' && !entry.by)
      assert.ok(entry.conversation || entry.typing, `${entry.key}: whose words, kept past a session's end`)
  }
  // (the words of an open text field: the person's id is the first thing in their name, and they are the only such line)
  assert.deepEqual(BROWSER_STORAGE.filter((entry) => entry.typing).map((entry) => entry.key), ['slatebox:typed:'])
  const store = memory({}); typedWords({ storage: store, userId: 'ana', slateId: 's1', page: 'p1' }).keep({ noteId: 'a', text: 'new', opened: 'old' })
  assert.deepEqual([...store.map.keys()], ['slatebox:typed:ana:s1:p1:a'])
  // the conversations with Slatebox: three, per person (prefix + userId + ':' + shareId), gone at Sign out and with the account
  assert.deepEqual(CONVERSATION_PREFIXES, ['slatebox:native-chat:', 'slatebox-workshop-studio:', 'slatebox-map-studio:'])
  for (const prefix of CONVERSATION_PREFIXES) assert.ok(BROWSER_STORAGE.find((entry) => entry.key === prefix).cleared.includes('gone'))
  assert.deepEqual(DRAFT_PREFIXES, ['slatebox.workshop.v1.', 'slatebox.map.v1.', 'slatebox.map.import.v1.', 'slatebox.release.v1.'])
})

// A Sign out from the menu clears the person's own words by their id: read before the keeping stops, after which deviceUserId()
// answers nobody
test('the menu\'s Sign out knows whose words it clears: the id is read before anything stops', () => {
  const client = read('web/app/imports/api/client/signOut.js')
  const now = client.split('async function signOutNow')[1].split('\n}\n')[0]
  assert.match(read('web/app/imports/api/client/offlineDevice.js'), /export function deviceUserId\(\) \{\n\s+if \(left\) return null/)
  const [before, after] = now.split('stopKeeping()')
  assert.match(before, /const id = deviceUserId\(\)/)
  assert.doesNotMatch(after, /deviceUserId\(\)/, 'nothing after stopKeeping() asks who it is')
  assert.match(after, /forgetWordsHere\(\{ local: storage\(\), session: tabStorage\(\), userId: id, everyone: true \}\)/)
  assert.match(after, /forgetGuestsHere\(storage\(\), id\)/)
})

test('what a line says clears it at a Sign out does: its function runs there', () => {
  const client = read('web/app/imports/api/client/signOut.js')
  const now = client.split('async function signOutNow')[1].split('\n}\n')[0]
  const rules = read('web/app/imports/api/common/sign-out.mjs')
  for (const entry of BROWSER_STORAGE.filter((one) => one.by)) {
    const where = entry.by === 'clearSession' ? rules.split('export async function signOutAndLeave')[1] ?? rules : now
    assert.match(where, new RegExp(`\\b${entry.by}\\(`), `${entry.key}: ${entry.by} at Sign out`)
  }
})

const memory = (rows = {}) => {
  const map = new Map(Object.entries(rows))
  return { map, get length() { return map.size }, key: (i) => [...map.keys()][i] ?? null, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }
}

test('Sign out: that person\'s conversations on every slate go, and the words kept here with no name; nobody else\'s', () => {
  const turns = JSON.stringify([{ role: 'user', content: 'plan the launch' }])
  const local = memory({
    'slatebox:native-chat:ana:s1': turns, 'slatebox-workshop-studio:ana:s2': turns, 'slatebox-map-studio:ana:s3': turns,
    'slatebox:native-chat:ben:s1': turns, 'slatebox-workshop-studio:anabel:s1': turns,
    'slatebox.startTalk.s9': turns, 'slatebox-agent-sign-in': '{"code":"x"}', 'mui-mode': 'dark', 'slatebox:last-board:s1': 'b2',
  })
  const session = memory({ 'slatebox.workshop.v1.ana': 'draft:{}', 'slatebox.workshop.v1.ben': 'draft:{}', 'sb-slate-trail': '[]', 'sb-slate-trail-links': '[]', 'slatebox.keptAnswers': '{}', 'slatebox.deletingTeam': '{}', 'sb-drill': '1' })
  assert.equal(hasConversations(local, 'ana'), true)
  const gone = forgetWordsHere({ local, session, userId: 'ana', everyone: true })
  assert.deepEqual([...local.map.keys()].sort(), ['mui-mode', 'slatebox-workshop-studio:anabel:s1', 'slatebox:last-board:s1', 'slatebox:native-chat:ben:s1'])
  assert.deepEqual([...session.map.keys()].sort(), ['sb-drill', 'slatebox.workshop.v1.ben'])
  assert.equal(gone.length, 10)
  assert.equal(hasConversations(local, 'ana'), false)
  assert.equal(hasConversations(local, 'ben'), true)
})

test('words of a field still open go with their person, never with another one', () => {
  const kept = () => memory({ 'slatebox:typed:ana:s1:p1:a': '{}', 'slatebox:typed:anabel:s1:p1:a': '{}', 'slatebox:typed:ben:s1:p1:a': '{}' })
  for (const everyone of [true, false]) {
    const local = kept()
    forgetWordsHere({ local, session: memory(), userId: 'ana', everyone })
    assert.deepEqual([...local.map.keys()].sort(), ['slatebox:typed:anabel:s1:p1:a', 'slatebox:typed:ben:s1:p1:a'])
  }
})

test('a deleted account: only that person\'s words; and an empty conversation is no conversation', () => {
  const local = memory({ 'slatebox:native-chat:ana:s1': '[{"message":"hi"}]', 'slatebox.startTalk.s9': '[]', 'slatebox:native-chat:cy:s1': '[]' })
  forgetWordsHere({ local, session: memory(), userId: 'ana' })
  assert.deepEqual([...local.map.keys()].sort(), ['slatebox.startTalk.s9', 'slatebox:native-chat:cy:s1'])
  assert.equal(hasConversations(local, 'cy'), false, '[] holds nothing')
  assert.equal(hasConversations(null, 'cy'), false)
  // a browser that blocks storage: nothing throws
  const blocked = { get length() { throw new Error('blocked') }, key: () => { throw new Error('blocked') }, getItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  assert.doesNotThrow(() => forgetWordsHere({ local: blocked, session: blocked, userId: 'ana', everyone: true }))
  assert.equal(hasConversations(blocked, 'ana'), false)
})

test('the sign-out wiring: own Sign out and a class card clear the words; a session the server ended keeps them; a gone account loses its own', () => {
  const client = read('web/app/imports/api/client/signOut.js')
  const now = client.split('async function signOutNow')[1].split('\n}\n')[0]
  assert.match(now, /forgetWordsHere\(\{ local: storage\(\), session: tabStorage\(\), userId: id, everyone: true \}\)/)
  const here = client.split('export const signOutHere')[1].split('\n}\n')[0]
  assert.match(here, /if \(forget\) forgetWordsHere\(\{ local: storage\(\), session: tabStorage\(\), userId: id, everyone: true \}\)/)
  assert.doesNotMatch(client.split('Accounts.onLogout(')[1].split('\n  })\n')[0], /forgetWordsHere/, 'the server ending a session keeps them for that person')
  // (their own Sign out in another tab is what leftElsewhere asks about first: scripts/sign-out-tabs.test.mjs)
  assert.match(client.split('function leftElsewhere')[1].split('\n}\n')[0], /^\(id\) \{\n  if \(!leftHere\(id\)\) return\n/)
  const device = read('web/app/imports/api/client/offlineDevice.js')
  assert.match(device.split('async function forgetGoneAccount')[1].split('\n}\n')[0], /forgetWordsHere\(\{ local: browserStorage\('localStorage'\), session: browserStorage\('sessionStorage'\), userId \}\)/)
  // no click of its own: the window opens only for changes not saved yet, and then says it when there is something to lose
  assert.equal(CONVERSATIONS_GO, 'Your conversations with Slatebox on this computer are removed.')
  const leave = client.split('async function mayLeave')[1].split('\n}\n')[0]
  assert.equal(leave.match(/askToLeave\(/g).length, 1, 'one window, for changes not saved yet')
  // (the reasons the window opens: a guest's slates not in the account yet, changes not saved yet; nothing else opens it)
  assert.match(leave, /const why = \[owedTokens\(\)\.length && OWED, unsaved && ASK\]\.filter\(Boolean\)\n/)
  assert.match(leave, /if \(why\.length && hasConversations\(storage\(\), deviceUserId\(\)\)\) why\.push\(CONVERSATIONS_GO\)\n/, 'said only when the window opens anyway')
  assert.match(leave, /return !why\.length \|\| askToLeave\(why\.join\(' '\)\)/, 'nothing to lose: no window, conversations or not')
  // the class card's window is the same one (signOutHere forget → mayLeave); a page that asked it itself just before says so
  // (asked), and only the Zoom panel's "Not me" does, after its own mayLeave
  assert.match(here, /if \(forget && !asked && !await mayLeave\(\)\) return false/)
  const callers = ['web/app/imports/ui/pages/ClassJoin.jsx', 'web/app/imports/ui/lti/lti.jsx', 'web/app/imports/ui/pages/ConfirmAddress.jsx', 'enterprise/client/live/ZoomPanel.jsx']
  assert.deepEqual(callers.filter((file) => /signOutHere\(\{[^}]*asked: true/.test(read(file))), ['enterprise/client/live/ZoomPanel.jsx'])
  assert.match(read('enterprise/client/live/ZoomPanel.jsx'), /mayGo: mayLeave/)
})

test('Ask Slatebox says beforehand, quietly, where its history is kept: both panels, only when there is a history', () => {
  assert.equal(HISTORY_KEPT_HERE, 'Kept on this computer until you sign out.')
  // Restated (chat that flows, 2026-12-26): the first line of the one list, once, before anything said (what was said on the start page too).
  const LINE = /<Box component="ol" aria-label="Conversation"[^\n]*\n[^\n]*\n\s+\{talk && <Typography component="li" variant="caption" color="text\.secondary" data-history-kept-here="" .*>\{HISTORY_KEPT_HERE\}<\/Typography>\}/
  const panels = {
    'web/app/imports/ui/components/NativeCanvasConversation.jsx': LINE,
    'web/app/imports/ui/components/workshop/WorkshopConversation.jsx': LINE,
  }
  for (const [path, line] of Object.entries(panels)) {
    const src = read(path)
    assert.match(src, /import \{ HISTORY_KEPT_HERE\b[^}]*\} from '(?:\.\.\/)+api\/common\/clear-browser-storage\.mjs'/, path)
    assert.match(src, line, path)
    assert.equal(src.split('HISTORY_KEPT_HERE').length - 1, 2, `${path}: said once`)
  }
})

test('any end of a session, the server\'s too: a sign-in\'s answer goes; a person\'s own words stay theirs', () => {
  const turns = JSON.stringify([{ role: 'user', content: 'plan the launch' }])
  const local = memory({ 'slatebox-agent-sign-in': '{"code":"x"}', 'slatebox:native-chat:ana:s1': turns, 'slatebox.startTalk.s9': turns, 'mui-mode': 'dark' })
  const session = memory({ 'slatebox.workshop.v1.ana': 'draft:{}' })
  assert.deepEqual(forgetAtSessionEnd({ local, session }), ['slatebox-agent-sign-in'])
  assert.deepEqual([...local.map.keys()].sort(), ['mui-mode', 'slatebox.startTalk.s9', 'slatebox:native-chat:ana:s1'])
  assert.deepEqual([...session.map.keys()], ['slatebox.workshop.v1.ana'])
  const blocked = { get length() { throw new Error('blocked') }, key: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } }
  assert.doesNotThrow(() => forgetAtSessionEnd({ local: blocked, session: blocked }))
  // the server's end of a session runs it
  const client = read('web/app/imports/api/client/signOut.js')
  assert.match(client.split('Accounts.onLogout(')[1].split('\n  })\n')[0], /forgetAtSessionEnd\(\{ local: storage\(\), session: tabStorage\(\) \}\)/)
})

test('every way in on the launch pages hands the computer on as a class card does; the same person goes on at once', async () => {
  const world = ({ here = null, resumes = here, stays = false } = {}) => {
    const did = []
    let now = here
    const handOn = createHandOn({
      here: () => now,
      settled: async () => { did.push('settled'); now = resumes },
      signOutHere: async (options) => { did.push(['out', options]); if (stays) return false; now = null; return true },
    })
    return { handOn, did, here: () => now }
  }
  const out = ['settled', ['out', { forget: true }]]
  // nobody there, or the launch opens the account that is signed in: at once, nobody is asked or signed out
  for (const [here, launched] of [[null, 'ada'], [null, null], ['ada', 'ada']]) {
    const w = world({ here })
    assert.deepEqual([await w.handOn(launched), w.did, w.here()], [true, [], here])
  }
  // somebody else, or nobody can say whose the launch is: they go first, once their own session has resumed
  for (const launched of ['tom', null, undefined, '']) {
    const w = world({ here: 'ada' })
    assert.deepEqual([await w.handOn(launched), w.did, w.here()], [true, out, null])
  }
  // their session had ended by itself; and they stay: nothing goes on
  const ended = world({ here: 'ada', resumes: null })
  assert.deepEqual([await ended.handOn('tom'), ended.did], [true, ['settled']])
  const stays = world({ here: 'ada', stays: true })
  assert.deepEqual([await stays.handOn('tom'), stays.did, stays.here()], [false, out, 'ada'])
  assert.match(STILL_HERE, /^Someone is still signed in here/)

  // the pages: no sign-in that does not go through it
  const lti = read('web/app/imports/ui/lti/lti.jsx')
  assert.match(lti, /createHandOn\(\{ here: \(\) => Meteor\.userId\(\), settled, signOutHere \}\)/)
  assert.match(lti, /const who = launchedHere\(document\.cookie\)\n    if \(who\) handOn\(who\)\.then\(\(goesOn\) => \{ if \(goesOn\) finish\(\); else setStays\(true\) \}\)\n    else finish\(\)\n/)
  assert.match(lti, /const signIn = \(\) => handOn\(\)\.then\(\(goesOn\) => \{ if \(goesOn\) navigate\('\/login\?to=school'\) \}\)/)
  assert.match(lti, /const startNew = \(\) => handOn\(\)\.then\(\(goesOn\) => \{ if \(goesOn\) answer\('new'\) \}\)/)
  assert.equal(lti.match(/answer\('new'\)/g).length, 1)
  assert.equal(lti.match(/onClick=\{startNew\}/g).length, 2)
  // the account is the one the launch named in this browser's cookie, not one an address names
  assert.equal(launchedHere('a=1; slatebox_lti_who=Ab12; b=2'), 'Ab12')
  for (const none of ['', undefined, 'slatebox_lti_who=', 'xslatebox_lti_who=Ab12', 'slatebox_lti_who=a b']) assert.equal(launchedHere(none), null)
  assert.equal(lti.match(/callLoginMethod\(/g).length, 2)
})

test('a student who signs in where nobody is signed in any more: the words this device keeps with no name go first', () => {
  const join = read('web/app/imports/ui/pages/ClassJoin.jsx')
  const signIn = join.split('function signInAs(')[1].split('\n}\n')[0]
  // someone still signed in: the class card hands the device on (signOutHere forget, which clears them too)
  assert.match(signIn, /if \(Meteor\.userId\(\)\) signOutHere\(\{ forget: true \}\)/)
  // nobody: they go before the student is in
  const none = signIn.split('else {')[1]
  assert.ok(none, 'a branch for nobody signed in')
  assert.ok(none.indexOf("forgetWordsHere({ local: store('localStorage'), session: store('sessionStorage'), everyone: true })") !== -1)
  assert.ok(none.indexOf('forgetWordsHere(') < none.indexOf('go()'))
  // every way a student signs in goes through it
  assert.equal((join.match(/Accounts\.callLoginMethod\(/g) || []).length, 1)
})
