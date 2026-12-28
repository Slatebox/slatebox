// Conversational parity's intent table (web/app/imports/api/common/chat-intents/): what Ask Slatebox
// reads a message as before the drawing model. Vendors come from the gallery's data (here the built-in
// cards, as integrations.connectables lists them), never per-vendor code; a drawing that only mentions
// connecting stays a drawing.
// Run: node --test scripts/chat-intents.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { INVITE_CARDS, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'
import { CONNECT_ONLY_CARDS } from '../enterprise/common/connect-targets.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { INTENT_ROWS, ROUTED_ROWS, agentsOnSlateForReply, cleanRequest, matchChatIntent, needsVendors, notOnSlateReply, resolveSlateAgent, resolveVendor, slateAgentsForIntents, slateNoteTexts, vendorNames } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { routeChatIntent } from '../web/app/imports/api/common/chat-intents/route.mjs'
import { CONNECT_ROWS } from '../web/app/imports/api/common/chat-intents/connect.mjs'

const seen = new Set()
const vendors = [...INVITE_CARDS, ...NATIVE_CARDS, ...CONNECT_ONLY_CARDS].filter((card) => !seen.has(card.id) && seen.add(card.id))
const ctx = { vendors, shareId: 'slate-1' }
const dir = new URL('../web/app/imports/api/common/chat-intents/', import.meta.url)

test('the module is pure: no Meteor, no React, no enterprise code', () => {
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.mjs'))) {
    const source = readFileSync(new URL(file, dir), 'utf8')
    assert.doesNotMatch(source, /from\s+['"](?:meteor\/|react|\/imports|\/server|.*enterprise)/, file)
  }
})

test('every row keeps the contract: intent, actionId, card, mcpTool or a reason only a person can do it', () => {
  assert.ok(INTENT_ROWS.length >= ROUTED_ROWS.length && ROUTED_ROWS.length >= CONNECT_ROWS.length)
  // the rows matchChatIntent answers (connect, export); the other areas keep their own matchers and contracts, and
  // scripts/conversational-guard.test.mjs checks every INTENT_ROWS row names its action and its agent tool
  for (const row of ROUTED_ROWS) {
    assert.match(row.intent, /^[a-z][A-Za-z]*(\.[a-z][A-Za-z]*)+$/, row.intent)
    assert.match(row.actionId, /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/, row.intent)
    assert.equal(typeof row.card, 'string', row.intent)
    assert.ok(typeof row.match === 'function' || Array.isArray(row.patterns), row.intent)
    assert.ok(typeof row.mcpTool === 'string' || (row.personOnly && row.personOnlyReason), `${row.intent}: an MCP tool, or why only a person can`)
    if (row.mcpTool) assert.match(row.mcpTool, /^[a-z][a-z0-9_]{0,63}$/)
  }
  // the areas later units fill exist now, each its own file
  for (const area of ['connect', 'import', 'export', 'share-present', 'facilitation']) assert.ok(readdirSync(dir).includes(`${area}.mjs`), area)
})

const CONNECTS = [
  ['connect to PostHog', 'posthog'],
  ['Connect GitHub', 'github'],
  ['connect canva', 'canva'],
  ['connect Google Drive', 'googledrive'],
  ['set up Slack', 'slack'],
  ['link my Linear account', 'linear'],
  ['connect Miro', 'miroboard'],
  ['connect Vanta', 'vanta'],
  ['connect context7', 'context7'],
  // alias and case variants
  ['CONNECT TO POSTHOG', 'posthog'],
  ['connect to post hog', 'posthog'],
  ['please connect my posthog account.', 'posthog'],
  ['Can you hook up GitHub?', 'github'],
  ['connect drive', 'googledrive'],
  ['connect Jira', 'atlassian'],
  ['connect monday', 'monday'],
  ['connect Apollo', 'apollo'],
  ['integrate with Notion', 'notion'],
  ['connect Slatebox to Linear', 'linear'],
  ['sign in to Sentry', 'sentry'],
  ['connect the Hugging Face integration', 'huggingface'],
]

test('"connect (to) X", "set up X", "link my X": every vendor named in the gallery resolves, any case or alias', () => {
  for (const [said, cardId] of CONNECTS) {
    const found = matchChatIntent(said, ctx)
    assert.ok(found, said)
    assert.equal(found.intent, 'integrations.connect', said)
    assert.equal(found.actionId, 'integrations.connectLink', said)
    assert.equal(found.card, 'connect', said)
    assert.equal(found.args.cardId, cardId, said)
    assert.equal(found.personOnly, true)
    assert.match(found.personOnlyReason, /your window/)
    assert.equal(found.mcpTool, 'get_connect_link')
    assert.equal(found.confirm, false)
  }
})

test('"disconnect X" confirms first; "remove X from this slate" takes its agent off this slate only', () => {
  const off = matchChatIntent('disconnect GitHub', ctx)
  assert.deepEqual({ ...off, personOnlyReason: undefined }, { intent: 'integrations.disconnect', actionId: 'integrations.disconnect', card: 'disconnect', args: { cardId: 'github', vendor: 'GitHub', from: 'account' }, confirm: true, personOnly: true, personOnlyReason: undefined, mcpTool: 'remove_agent' })
  assert.equal(matchChatIntent('unlink my Slack', ctx).args.cardId, 'slack')
  assert.equal(matchChatIntent('remove the Notion integration', ctx).args.cardId, 'notion')
  const here = matchChatIntent('remove the GitHub agent from this slate', ctx)
  assert.equal(here.actionId, 'connectors.disconnect')
  assert.equal(here.args.from, 'slate')
  assert.equal(here.confirm, true)
  assert.equal(matchChatIntent('remove this note', ctx), null)
  assert.equal(matchChatIntent('remove GitHub', ctx), null, 'too short to be sure: it could be a note')
})

// r2w4-1213 walk B: "remove Walk Ideas from this slate" (a custom MCP server) and "take Walk Ideas off this slate" drew an
// empty preview; bare "add DeepWiki" drew a note about DeepWiki. The agents invited here (ctx.onSlate) are names too.
const askable = [
  { agentId: 'a-w', name: 'Walk Ideas', connectionId: 'c-w', integrationId: 'i-w', galleryId: null, removable: true, canAsk: true },
  { agentId: 'a-d', name: 'DeepWiki', connectionId: 'c-d', integrationId: 'i-d', galleryId: 'deepwiki', removable: true, canAsk: true },
  { agentId: 'a-x', name: 'Their Bot', connectionId: 'c-x', integrationId: 'i-x', removable: false, canAsk: false },
]
const here = { ...ctx, onSlate: slateAgentsForIntents(askable) }

test('the agents Ask Slatebox may remove are the ones this person may take off: each with its connection', () => {
  assert.deepEqual(slateAgentsForIntents(askable), [
    { name: 'Walk Ideas', connectionId: 'c-w', integrationId: 'i-w' },
    { name: 'DeepWiki', connectionId: 'c-d', integrationId: 'i-d', galleryId: 'deepwiki' },
  ])
  assert.deepEqual(slateAgentsForIntents(null), [])
  assert.deepEqual(slateAgentsForIntents([{ name: 'No id', removable: true }]), [])
  assert.equal(resolveSlateAgent('the Walk Ideas agent', here.onSlate)?.connectionId, 'c-w')
  assert.equal(resolveSlateAgent('walk ideas', here.onSlate)?.connectionId, 'c-w')
  assert.equal(resolveSlateAgent('walk', here.onSlate), null, 'the whole name only')
  assert.equal(resolveSlateAgent('Walk Ideas', []), null)
})

test('"remove <agent> from this slate", "take <agent> off this slate" and a bare "remove <agent>" route to its removal card, custom MCP servers too', () => {
  for (const said of ['remove Walk Ideas from this slate', 'take Walk Ideas off this slate', 'take Walk Ideas off', 'remove Walk Ideas', 'please remove the Walk Ideas agent from here', 'kick Walk Ideas out', 'remove walk ideas from this slate please', 'take off Walk Ideas from this slate']) {
    const found = matchChatIntent(said, here)
    assert.equal(found?.intent, 'integrations.disconnect', said)
    assert.equal(found.card, 'disconnect', said)
    assert.equal(found.actionId, 'connectors.disconnect', said)
    assert.equal(found.confirm, true, said)
    assert.deepEqual(found.args, { vendor: 'Walk Ideas', connectionId: 'c-w', integrationId: 'i-w', from: 'slate' }, said)
    assert.equal(needsVendors(said), true, said)
  }
  // a gallery agent on the slate: its own connection, its card for the logo
  assert.deepEqual(matchChatIntent('take DeepWiki off this slate', here).args, { vendor: 'DeepWiki', connectionId: 'c-d', integrationId: 'i-d', cardId: 'deepwiki', from: 'slate' })
  // the same words routed on a board's chat (route.mjs) read the agents too
  assert.deepEqual(routeChatIntent('remove Walk Ideas from this slate', here)?.match.args.connectionId, 'c-w')
  // a gallery vendor named, not on the slate: "take GitHub off this slate" reaches the vendor's card, which says it is not here
  const github = matchChatIntent('take GitHub off this slate', here)
  assert.deepEqual(github.args, { cardId: 'github', vendor: 'GitHub', from: 'slate' })
  assert.equal(github.actionId, 'connectors.disconnect')
  // not this person's to remove (another person's agent on a slate they do not own): not offered
  assert.equal(matchChatIntent('remove Their Bot', here), null)
  // still not agents: notes, and a gallery name alone ("remove GitHub" could be a note)
  for (const said of ['remove this note', 'remove GitHub', 'drop the login note', 'take the notes off this slate', 'remove Walk', 'get the team out']) assert.equal(matchChatIntent(said, here), null, said)
  // "disconnect <agent>" still ends the account's sign-in, as before
  assert.equal(matchChatIntent('disconnect DeepWiki', here).args.from, 'account')
})

// r4 walk: "GitHub isn't on this slate. No agents are on it." while the corner said "Agents, 1 on this slate" (a visiting
// MCP agent, on the roster but never invited). The reply lists every agent the corner shows.
test('"isn\'t on this slate" lists the agents the corner shows, a visiting MCP agent included', () => {
  const roster = [{ agentId: 'mcp-claude', label: 'Claude', invited: false }]
  const onSlate = agentsOnSlateForReply([], roster)
  assert.deepEqual(onSlate, [{ name: 'Claude', removable: false, visiting: true }])
  assert.deepEqual(notOnSlateReply('remove GitHub', { vendors, agentsHere: onSlate, noteTexts: [] }), { say: 'GitHub isn\'t on this slate. Agents on it: Claude.' })
  // invited agents and visitors together, each once: an invited agent is on the roster too (its extra), by id or name
  const both = agentsOnSlateForReply(askable, [
    { agentId: 'a-w', label: 'Walk Ideas', invited: true },
    { agentId: 'a-d-run', label: 'DeepWiki', invited: false },
    { agentId: 'mcp-claude', label: 'Claude' },
    { agentId: 'mcp-cursor', label: 'Cursor' },
    { agentId: 'mcp-cursor-2', label: 'cursor' },
    { agentId: 'blank', label: '  ' },
  ])
  assert.deepEqual(both.map((a) => a.name), ['Walk Ideas', 'DeepWiki', 'Their Bot', 'Claude', 'Cursor'])
  assert.deepEqual(notOnSlateReply('take GitHub off this slate', { vendors, agentsHere: both, noteTexts: [] }), { say: 'GitHub isn\'t on this slate. Agents on it: Walk Ideas, DeepWiki, Their Bot, Claude and Cursor.' })
  // naming the visitor: it is here, working on its own connection; never "isn't on this slate". Someone who may edit is
  // pointed to Pause all agents (the control they can use)…
  assert.deepEqual(notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], canEdit: true }), {
    say: 'Claude is working on this slate through its own connection, so there is nothing to remove here. Pause all agents in the agents menu to stop its changes.',
  })
  // …and someone who may not (a viewer or commenter: agents.control refuses them) to the slate's owner, never to Pause
  for (const who of [{ canEdit: false }, {}]) {
    const reply = notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], ...who })
    assert.deepEqual(reply, { say: 'Claude is working on this slate through its own connection, so there is nothing to remove here. To stop its changes, ask the slate\'s owner to pause agents.' })
    assert.doesNotMatch(reply.say, /Pause all agents/)
  }
  // r13-1214: the slate's own owner is never told to ask the slate's owner. On a phone in view mode the owner may not
  // edit there (canEdit false), so they are told to tap Edit, then Pause all agents
  const owner = notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], canEdit: false, isOwner: true })
  assert.deepEqual(owner, { say: 'Claude is working on this slate through its own connection, so there is nothing to remove here. To stop its changes, tap Edit, then Pause all agents in the agents menu.' })
  assert.doesNotMatch(owner.say, /owner/i)
  // r1215: an editor (the sharing lets them edit) on a phone in view mode is not the owner either: tap Edit, never "ask
  // the slate's owner"
  const editor = notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], canEdit: false, mayEdit: true })
  assert.deepEqual(editor, owner)
  assert.doesNotMatch(editor.say, /owner/i)
  // a viewer or commenter (mayEdit false) still hears the owner's name
  assert.match(notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], canEdit: false, mayEdit: false }).say, /ask the slate's owner/)
  // the owner who may edit gets the same words as any editor
  assert.deepEqual(notOnSlateReply('remove Claude from this slate', { vendors, agentsHere: onSlate, noteTexts: [], canEdit: true, isOwner: true }), {
    say: 'Claude is working on this slate through its own connection, so there is nothing to remove here. Pause all agents in the agents menu to stop its changes.',
  })
  // an invited agent this person may not remove: someone else hears who can; the owner never hears "only ... the slate's
  // owner can remove it" (the Remove card answers the owner)
  const invitedHere = [{ name: 'Walk Ideas', removable: false }]
  assert.deepEqual(notOnSlateReply('remove Walk Ideas from this slate', { vendors, agentsHere: invitedHere, noteTexts: [] }), {
    say: 'Walk Ideas is on this slate, but only the person who invited it or the slate\'s owner can remove it.',
  })
  assert.equal(notOnSlateReply('remove Walk Ideas from this slate', { vendors, agentsHere: invitedHere, noteTexts: [], isOwner: true }), null)
  // nothing on the roster and nothing invited: as before
  assert.deepEqual(agentsOnSlateForReply(null, null), [])
  assert.deepEqual(notOnSlateReply('remove GitHub', { vendors, agentsHere: agentsOnSlateForReply([], []), noteTexts: [] }), { say: 'GitHub isn\'t on this slate. No agents are on it.' })
})

// r14-1214: the corner's roster names an MCP visitor "<name>'s agent · Claude" (agentLabel). "remove Claude" names it
// by its product name as well as by the whole roster name; before, it matched neither and fell through to the drawing.
test('"remove Claude" names a roster agent called "<name>\'s agent · Claude", by product name or full name', () => {
  const label = "Tim's agent · Claude"
  const visiting = agentsOnSlateForReply([], [{ agentId: 'mcp-claude', label, invited: false }])
  const said = `${label} is working on this slate through its own connection, so there is nothing to remove here. Pause all agents in the agents menu to stop its changes.`
  for (const text of ['remove Claude', 'remove Claude from this slate', 'take Claude off this slate', 'remove the Claude agent', `remove ${label}`]) {
    assert.deepEqual(notOnSlateReply(text, { vendors, agentsHere: visiting, noteTexts: [], canEdit: true }), { say: said }, text)
  }
  // another product is still not on this slate, and the reply lists the roster name
  assert.deepEqual(notOnSlateReply('remove Cursor from this slate', { vendors, agentsHere: visiting, noteTexts: [] }), { say: `Cursor isn't on this slate. Agents on it: ${label}.` })
  // an invited agent this person may take off, named the same way: the Remove card for its own connection
  const onSlate = [{ name: "Ada's agent · Claude", connectionId: 'conn-claude' }]
  assert.equal(resolveSlateAgent('Claude', onSlate), onSlate[0])
  assert.equal(resolveSlateAgent("Ada's agent · Claude", onSlate), onSlate[0])
  assert.equal(resolveSlateAgent('Ada', onSlate), null)
  const card = matchChatIntent('remove Claude', { vendors, onSlate, noteTexts: [] })
  assert.equal(card?.args?.connectionId, 'conn-claude')
  assert.equal(card?.args?.from, 'slate')
})

test('Ask Slatebox reads the corner\'s roster for the reply: CornerPresence writes it, the conversation reads it when a message is sent', () => {
  const app = new URL('../web/app/imports/ui/components/', import.meta.url)
  const chat = readFileSync(new URL('NativeCanvasConversation.jsx', app), 'utf8')
  assert.match(chat, /notOnSlateReply\(message,\{vendors,canEdit,agentsHere:agentsOnSlateForReply\(agents,rosterStore\.get\(rosterOnSlateAtom\)\),/)
  // the edit right comes from the canvas (the corner's own rule for Pause: not view-only, not comment-only)
  assert.match(chat, /export default function NativeCanvasConversation\(\{[^)]*canEdit=false,isOwner=false,mayEdit=false\}\)/)
  // the owner flag reaches the reply (r13-1214: never "ask the slate's owner" to the owner)
  assert.match(chat, /notOnSlateReply\(message,\{[^\n]*,isOwner,mayEdit\}\)/)
  const canvas = readFileSync(new URL('../pages/Canvas.jsx', app), 'utf8')
  assert.match(canvas, /<NativeCanvasConversation key=\{id\} shareId=\{id\} board=\{nativeBoard\} library=\{libraryRequest\}\n\s*canEdit=\{!viewOnly && !commentOnly\}/)
  assert.match(canvas, /canEdit=\{!viewOnly && !commentOnly\}\n\s*isOwner=\{Boolean\(viewer\.userId && viewer\.userId === \(nativeBoard\?\.userId \?\? slate\.current\?\.userId\)\)\}/)
  // the canvas mounts it from the presence chunk (common/later-parts.mjs, 2026-12-15), with the same props
  assert.match(canvas, /<LaterPart load=\{loadPresence\} part="CornerPresence" [^\n]*canEdit=\{!viewOnly && !commentOnly\}/)
  // r1215: the editor flag is the sharing's edit grant, which a phone's view mode does not change, and only where the
  // phone offers Edit (phoneCanvasMode): a workshop's edit link before joining on a computer has no Edit, so "tap Edit"
  // is said only where Edit is there to tap
  assert.match(canvas, /isOwner=\{Boolean\(viewer\.userId && viewer\.userId === \(nativeBoard\?\.userId \?\? slate\.current\?\.userId\)\)\}\n\s*mayEdit=\{Boolean\(accessLevel\.current\.isEditable && phoneMode\.offerEdit\)\}/)
  // the file still compiles: a name it already declares (its own store()) broke the Meteor build once, unseen by text pins
  const parser = createRequire(new URL('../web/app/package.json', import.meta.url))('@babel/parser')
  for (const file of ['NativeCanvasConversation.jsx', 'presence/CornerPresence.jsx']) {
    assert.doesNotThrow(() => parser.parse(readFileSync(new URL(file, app), 'utf8'), { sourceType: 'module', plugins: ['jsx'] }), file)
  }
  const corner = readFileSync(new URL('presence/CornerPresence.jsx', app), 'utf8')
  assert.match(corner, /setRosterOnSlate\(JSON\.parse\(rosterKey\)/)
  assert.match(corner, /const rosterKey = JSON\.stringify\(roster\.map/)
})

// growth-1213 walks: a bare "remove X" or "take X off" naming no agent here drew an empty preview. Ask Slatebox now says
// so in words, with the agents that are here; a note that says X stays the drawing's to remove.
test('"remove X" / "take X off" naming no agent here: a plain reply listing the agents that are, never a card or a drawing', () => {
  const notes = ['Login flow', 'Risks', 'Ship by Friday']
  const atSlate = { ...here, agentsHere: askable }
  const listed = 'Agents on it: Walk Ideas, DeepWiki and Their Bot.'
  for (const [said, who] of [
    ['remove GitHub', 'GitHub'], ['take GitHub off', 'GitHub'], ['take GitHub off this slate', 'GitHub'], ['remove GitHub from this slate', 'GitHub'],
    ['remove Context7', 'Context7'], ['drop PostHog', 'PostHog'], ['remove Old Helper', 'Old Helper'], ['remove the helper agent', 'helper'],
    ['please take Neon off this slate', 'Neon'], ['kick Old Helper out', 'Old Helper'],
  ]) {
    assert.equal(matchChatIntent(said, atSlate), null, `${said}: no Remove card for an agent that is not here`)
    assert.deepEqual(notOnSlateReply(said, { vendors, agentsHere: askable, noteTexts: notes }), { say: `${who} isn't on this slate. ${listed}` }, said)
  }
  // no agents here at all
  assert.deepEqual(notOnSlateReply('remove DeepWiki', { vendors, agentsHere: [], noteTexts: [] }), { say: 'DeepWiki isn\'t on this slate. No agents are on it.' })
  // here but another person's: said so, never "isn't on this slate"
  assert.deepEqual(notOnSlateReply('remove Their Bot', { vendors, agentsHere: askable, noteTexts: notes }), { say: 'Their Bot is on this slate, but only the person who invited it or the slate\'s owner can remove it.' })
  assert.equal(matchChatIntent('take Their Bot off this slate', atSlate), null)
  // here and removable: the Remove card answers, not these words
  for (const said of ['remove Walk Ideas', 'take DeepWiki off this slate']) {
    assert.equal(notOnSlateReply(said, { vendors, agentsHere: askable, noteTexts: notes }), null, said)
    assert.equal(matchChatIntent(said, atSlate)?.card, 'disconnect', said)
  }
  // the drawing's: a note says it, everyday words, the account's words, and a bare remove where the notes are unknown
  for (const said of ['remove Risks', 'remove Login flow', 'take Risks off this slate', 'remove this note', 'remove the blue box', 'remove Blue box', 'take the notes off this slate',
    'drop the login note', 'get the team out', 'disconnect GitHub', 'remove GitHub from my account', 'remove the GitHub integration', 'add GitHub', 'remove']) {
    assert.equal(notOnSlateReply(said, { vendors, agentsHere: askable, noteTexts: notes }), null, said)
  }
  // review 2026-12-13: a diagram's own words stay the drawing's: a word of X on a note, or words that say a note
  const diagram = ['API Gateway', 'S3', 'Lambda handler', 'Users DB']
  for (const said of ['remove the API box', 'remove the S3 bucket', 'remove the second Lambda', 'remove the Users DB note', 'take the API Gateway off this slate',
    'remove step 3', 'remove all TODOs', 'remove the CTA button', 'remove Old Helper card']) {
    assert.equal(notOnSlateReply(said, { vendors, agentsHere: askable, noteTexts: diagram }), null, said)
  }
  assert.deepEqual(notOnSlateReply('remove GitHub', { vendors, agentsHere: askable, noteTexts: diagram }), { say: `GitHub isn't on this slate. ${listed}` })
  assert.deepEqual(notOnSlateReply('remove the GitHub agent', { vendors, agentsHere: askable, noteTexts: diagram }), { say: `GitHub isn't on this slate. ${listed}` })
  assert.equal(notOnSlateReply('remove GitHub', { vendors, agentsHere: askable, noteTexts: null }), null)
  assert.ok(notOnSlateReply('remove GitHub from this slate', { vendors, agentsHere: askable, noteTexts: null }), 'with "this slate" the words say an agent')
  // a slate's note texts, from its JSON nodes or the live engine's
  assert.deepEqual(slateNoteTexts({ nodes: [{ options: { text: 'Risks' } }, { options: {} }, { text: 'Plain' }] }), ['Risks', 'Plain'])
  assert.deepEqual(slateNoteTexts({ nodes: { allNodes: [{ options: { text: 'Live' } }] } }), ['Live'])
  assert.equal(slateNoteTexts({ nodes: null }), null)
})

test('Ask Slatebox answers the not-here reply after the intent cards, before the library and the drawing preview', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const intentAt = src.indexOf('matchChatIntent(message,{vendors,onSlate:slateAgentsForIntents(agents),agentsHere:agents,')
  const absentAt = src.indexOf('notOnSlateReply(message,{vendors,canEdit,agentsHere:agentsOnSlateForReply(agents,rosterStore.get(rosterOnSlateAtom)),noteTexts:slateNoteTexts(')
  const libraryAt = src.indexOf('const lib=await libraryModule()')
  const previewAt = src.indexOf("Meteor.callAsync(via+'.preview'")
  assert.ok(intentAt > 0 && absentAt > intentAt && libraryAt > absentAt && previewAt > libraryAt, `${intentAt} ${absentAt} ${libraryAt} ${previewAt}`)
  assert.match(src.slice(absentAt, libraryAt), /tell\(\{reply:absent\.say\}\)\s*return replyAnswer\(absent\.say\)/) // Restated (chat that flows, 2026-12-26): tell() is remember() with this turn's own words and files
  assert.match(src.slice(absentAt - 400, absentAt), /readNodes\(\)|const absent=/)
})

test('a bare "add <vendor>" typed as a name gives the invite card; everyday words stay drawing words', () => {
  for (const [said, cardId] of [['add DeepWiki', 'deepwiki'], ['Add DeepWiki please', 'deepwiki'], ['add Context7', 'context7'], ['add PostHog', 'posthog'], ['can you add GitHub', 'github']]) {
    const found = matchChatIntent(said, ctx)
    assert.equal(found?.intent, 'integrations.invite', said)
    assert.equal(found.args.cardId, cardId, said)
    assert.equal(found.card, 'invite', said)
  }
  for (const said of ['add neon', 'add a box', 'add zoom', 'add pitch', 'add a note', 'Add a sticky note', 'add Sarah']) assert.equal(matchChatIntent(said, ctx), null, said)
})

test('"what\'s connected" and its phrasings give the connected list', () => {
  for (const said of ['what\'s connected', 'What is connected?', 'what integrations do I have', 'which integrations are connected', 'show my integrations', 'list our connections', 'what\'s connected here', 'my integrations']) {
    const found = matchChatIntent(said, ctx)
    assert.equal(found?.intent, 'integrations.list', said)
    assert.equal(found.card, 'connected')
    assert.equal(found.mcpTool, 'list_integrations')
  }
})

test('"invite X onto this slate" and "add the X agent here" give the invite card', () => {
  for (const [said, cardId] of [['invite GitHub onto this slate', 'github'], ['invite Linear here', 'linear'], ['add the PostHog agent here', 'posthog'], ['bring Notion onto this slate', 'notion'], ['add Sentry to this slate', 'sentry']]) {
    const found = matchChatIntent(said, ctx)
    assert.equal(found?.intent, 'integrations.invite', said)
    assert.equal(found.args.cardId, cardId, said)
    assert.equal(found.actionId, 'integrations.invite')
    assert.equal(found.mcpTool, 'invite_integration_to_slate')
  }
})

test('everyday phrasings: closing courtesy, a bare greeting, how-to questions, word order and missing apostrophes', () => {
  for (const [said, intent, cardId] of [
    ['connect posthog please', 'integrations.connect', 'posthog'],
    ['connect PostHog, thanks!', 'integrations.connect', 'posthog'],
    ['Hey Slatebox, connect PostHog', 'integrations.connect', 'posthog'],
    ['how do I connect PostHog?', 'integrations.connect', 'posthog'],
    ['can I connect GitHub', 'integrations.connect', 'github'],
    ['I want you to connect Linear', 'integrations.connect', 'linear'],
    ['hook PostHog up', 'integrations.connect', 'posthog'],
    ['get Slack connected', 'integrations.connect', 'slack'],
    ['sign into GitHub', 'integrations.connect', 'github'],
    ['log into Notion', 'integrations.connect', 'notion'],
    ['disconnect from GitHub', 'integrations.disconnect', 'github'],
    ['disconnect GitHub please', 'integrations.disconnect', 'github'],
    ['invite GitHub', 'integrations.invite', 'github'],
    ['bring in Linear', 'integrations.invite', 'linear'],
    ['add GitHub here', 'integrations.invite', 'github'],
    ['add the PostHog integration', 'integrations.invite', 'posthog'],
  ]) {
    const found = matchChatIntent(said, ctx)
    assert.equal(found?.intent, intent, said)
    assert.equal(found.args.cardId, cardId, said)
  }
  for (const said of ['whats connected', 'what do I have connected', 'what am I connected to', 'what have we connected so far']) assert.equal(matchChatIntent(said, ctx)?.intent, 'integrations.list', said)
  // still not intents: a how-to about the drawing, and invites of people
  for (const said of ['how do I connect these two notes', 'invite Sarah', 'invite people', 'add a note please', 'get me a timeline']) assert.equal(matchChatIntent(said, ctx), null, said)
})

test('drawings, notes and questions that mention connecting are not intents: the drawing model gets them', () => {
  for (const said of [
    'draw a flowchart of our connect flow',
    'connect the login note to the signup note',
    'connect these two notes',
    'link the notes about pricing',
    'set up a retro board',
    'add a note about GitHub',
    'add 5 notes about onboarding risks',
    'make a diagram of how we connect to Slack',
    'what is connected to the database note?',
    'invite people to the retro',
    'connect',
    '',
  ]) assert.equal(matchChatIntent(said, ctx), null, said)
})

test('with no vendors (a build without integrations) nothing names a vendor, so nothing is intercepted', () => {
  assert.equal(matchChatIntent('connect to PostHog', {}), null)
  assert.equal(matchChatIntent('connect to PostHog', { vendors: [] }), null)
  // the list asks no vendor, so it still answers (its card says what this server has)
  assert.equal(matchChatIntent('what\'s connected', {}).intent, 'integrations.list')
  assert.equal(matchChatIntent('what\'s connected', { integrations: false }), null, 'nothing to list where integrations do not run')
})

test('needsVendors: the gallery is read only for messages that could name one', () => {
  assert.equal(needsVendors('connect to PostHog'), true)
  assert.equal(needsVendors('disconnect GitHub'), true)
  assert.equal(needsVendors('invite Linear here'), true)
  assert.equal(needsVendors('draw a flowchart'), false)
  assert.equal(needsVendors('Add a retro'), true, '"add" may be "add the X agent": a read, then nothing matches')
})

test('vendors resolve from data: id, name, joined names, say words, domain endings', () => {
  const jira = vendors.find((card) => card.id === 'atlassian')
  assert.ok(vendorNames(jira).includes('jira'))
  assert.ok(vendorNames(jira).includes('confluence'))
  assert.equal(resolveVendor('my GitHub account', vendors)?.id, 'github')
  assert.equal(resolveVendor('Monday.com', vendors)?.id, 'monday')
  assert.equal(resolveVendor('the login note', vendors), null)
  assert.equal(resolveVendor('g', vendors), null)
  // a new card is understood the day it is listed: no code names it
  assert.equal(matchChatIntent('connect Acme Widgets', { vendors: [...vendors, { id: 'acmewidgets', name: 'Acme Widgets' }] }).args.cardId, 'acmewidgets')
  assert.equal(cleanRequest('  Hey Slatebox, please   connect to PostHog!! '), 'connect to PostHog')
})

test('storedIntent: what a conversation keeps on this device, read back with its fields checked', async () => {
  const { storedIntent, intentReply } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const found = matchChatIntent('connect to PostHog', ctx)
  assert.deepEqual(storedIntent(found), { intent: 'integrations.connect', actionId: 'integrations.connectLink', card: 'connect', args: { cardId: 'posthog', vendor: 'PostHog' }, confirm: false, personOnly: true, mcpTool: 'get_connect_link' })
  assert.equal(storedIntent({ intent: 'x', card: '<script>' }), null)
  assert.deepEqual(storedIntent({ intent: 'x', card: 'connect', args: { cardId: 'posthog', evil: { nested: 1 }, 'bad key': 'y' } }).args, { cardId: 'posthog' })
  assert.match(intentReply(found), /^Here is PostHog\. Signing in and approving are always your own click\.$/)
  assert.match(intentReply(matchChatIntent('disconnect GitHub', ctx)), /Nothing changes until you confirm/)
  assert.equal(intentReply({ intent: 'nope' }), 'Here it is.')
})

test('Ask Slatebox reads intents after an @mention, feedback and add-to-project, and before the library, recipes and previews', () => {
  const chat = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  const at = (needle) => {
    const i = chat.indexOf(needle)
    assert.ok(i > 0, needle)
    return i
  }
  const intent = at('matchChatIntent(message,')
  assert.ok(at('routeMessage(message,') < intent)
  assert.ok(at('isFeedbackRequest(message)') < intent)
  assert.ok(at('readAddToProjectRequest(message)') < intent)
  assert.ok(intent < at('lib?.libraryTurn(message)'))
  assert.ok(intent < at("Meteor.callAsync('nativeCanvas.recipe'"))
  assert.ok(intent < at("Meteor.callAsync(via+'.preview'"))
  // the gallery is read only for a message that could name a vendor, and only where integrations run
  assert.match(chat, /needsVendors\(message\) \? await chatVendors\(\) : \[\]/)
  assert.match(chat, /if\(!integrationsOpen\) return Promise\.resolve\(\[\]\)/)
  // the card is its own chunk, and a card that settles leaves its words as the turn's reply
  assert.match(chat, /const ChatIntentCard=lazy\(\(\)=>import\('\.\/chat-cards\/index'\)\)/)
  assert.match(chat, /onSettled=\{said=>remember\(\{\.\.\.plain\(turn\),reply:said\}\)\}/) // Restated (chat that flows, 2026-12-26): the turn keeps its files too
})
