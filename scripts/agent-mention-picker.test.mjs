// The @ picker in Ask Slatebox (owner bug report 2026-11-30: typing "@G" listed nothing). The list
// itself is rendered (React to HTML, and in jsdom for clicks); the message box every conversation
// shares (ConversationComposer) is checked by its source, as the other conversation tests read it,
// since it needs Meteor. The filtering and the text it puts in the box: agent-mention-chat.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { mentionChoices } from '../web/app/imports/api/common/agent-mention.mjs'
import { same } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { MemoryRouter } = appRequire('react-router')
const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const panel = read('imports/ui/components/ConversationPanel.jsx')
const native = read('imports/ui/components/NativeCanvasConversation.jsx')
const workshop = read('imports/ui/components/workshop/WorkshopConversation.jsx')
const scene = read('imports/ui/components/SceneConversation.jsx')

const { default: MentionList } = await import('../web/app/imports/ui/components/MentionList.jsx')
const agents = [
  { agentId: 'g', name: 'Google Drive', canAsk: true, color: '#1a73e8' },
  { agentId: 's', name: 'Slack', canAsk: true, color: '#4a154b' },
  { agentId: 'h', name: 'GitHub', canAsk: false, inviterName: 'Ana' },
]
// HTML without the style tags MUI writes between elements; a router only where the list links to a page.
const render = (props, router = false) => {
  const list = React.createElement(MentionList, { id: 'm', onPick() {}, onActive() {}, ...props })
  return renderToStaticMarkup(router ? React.createElement(MemoryRouter, null, list) : list).replace(/<style[^>]*>[^<]*<\/style>/g, '')
}

test('"@G" lists the agents whose names start with G as options of a listbox, the highlighted one selected', () => {
  const html = render({ items: mentionChoices('G', agents), active: 0 })
  assert.match(html, /<ul[^>]*id="m"[^>]*role="listbox"[^>]*aria-label="Agents to mention"/)
  assert.match(html, /<li[^>]*id="m-0"[^>]*role="option"[^>]*aria-selected="true"[^>]*data-mention-option="Google Drive"/)
  assert.match(html, /<li[^>]*id="m-1"[^>]*role="option"[^>]*aria-selected="false"[^>]*aria-disabled="true"[^>]*data-mention-option="GitHub"/)
  assert.match(html, />@Google Drive</)
  assert.match(html, /Only Ana can ask GitHub\./, 'someone else\'s agent says who may ask it')
  assert.doesNotMatch(html, /Slack/)
})

test('@Slatebox, offered while replying to an agent, says it hands the conversation back', () => {
  const html = render({ items: mentionChoices('sla', agents, { replyingTo: 'g' }), active: 0 })
  assert.match(html, /data-mention-option="Slatebox"/)
  assert.match(html, /Hand the conversation back to Slatebox/)
})

test('no agents yet: the list says so and how to invite one, never an empty box', () => {
  const here = render({ items: [], invite: { onInvite() {} } })
  assert.match(here, /role="status"[^>]*>No agents yet\. <button[^>]*type="button"[^>]*>Invite one<\/button>/)
  const integrations = render({ items: [], invite: { href: '/integrations' } }, true)
  assert.match(integrations, /No agents yet\. <a[^>]*href="\/integrations"[^>]*>Invite one<\/a>/)
})

test('in a page (jsdom): a click or tap picks an agent you can ask, never one you cannot, and keeps focus in the box', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><textarea id="box"></textarea><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { act } = React
    const picked = []
    const box = dom.window.document.getElementById('box')
    box.focus()
    const root = createRoot(dom.window.document.getElementById('root'))
    await act(async () => { root.render(React.createElement(MentionList, { id: 'm', items: mentionChoices('G', agents), active: 0, onPick: (item) => picked.push(item.name), onActive() {} })) })
    const option = (name) => dom.window.document.querySelector(`[data-mention-option="${name}"]`)
    const down = new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
    await act(async () => { option('Google Drive').dispatchEvent(down) })
    assert.equal(down.defaultPrevented, true, 'pressing an option never takes focus from the box')
    same(dom.window.document.activeElement, box)
    await act(async () => { option('Google Drive').click(); option('GitHub').click() })
    assert.deepEqual(picked, ['Google Drive'])
    await act(async () => { root.unmount() })
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

test('the message box: the picker takes its keys before Enter sends, and the box is a combobox', () => {
  assert.match(panel, /export function ConversationComposer\(\{[^)]*mentions = null, voice = null \}\)/)
  const keys = panel.slice(panel.indexOf('const mentionKey = event =>'), panel.indexOf('const { available: voiceOn'))
  assert.match(keys, /key === 'Escape'\) \{ event\.preventDefault\(\); event\.stopPropagation\(\)/, 'Escape closes the list, not the panel')
  assert.match(keys, /key === 'ArrowDown' \|\| key === 'ArrowUp'/)
  assert.match(keys, /\(key === 'Enter' && !event\.shiftKey\) \|\| \(key === 'Tab' && !event\.shiftKey\)[\s\S]*pick\(choices\[active\]\)/)
  const onKeyDown = panel.slice(panel.indexOf('onKeyDown={event => {'), panel.indexOf('{mentions && <Popper'))
  assert.ok(onKeyDown.indexOf('if (mentionKey(event)) return') >= 0 && onKeyDown.indexOf('if (mentionKey(event)) return') < onKeyDown.indexOf('requestSubmit()'), 'Enter picks before it sends')
  assert.match(panel, /role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': picking && choices\.length > 0, 'aria-controls': picking \? listId : undefined/)
  assert.match(panel, /'aria-activedescendant': picking && active >= 0 && choices\[active\] \? `\$\{listId\}-\$\{active\}` : undefined/)
  assert.match(panel, /const next = insertMention\(value \?\? '', at\.start, at\.caret, item\.name\)[\s\S]*onChange\(next\.text\)/, 'the mention goes in through the box\'s own onChange')
  assert.match(panel, /onSelect=\{event => readAt\(event\.target\)\}/, 'the caret is followed as it moves, not only as it types')
})

test('Ask Slatebox passes its agents to the picker; the scene chat does not route @name, so gets none', () => {
  assert.match(native, /const mentionList=mentionItems\(agents,\{replyingTo:replying\?\.agentId \?\? null\}\)/)
  assert.match(native, /<ConversationComposer [^\n]*mentions=\{mentions\}/)
  assert.match(native, /const mentionInvite=inviteAvailable \? \{onInvite:\(\)=>requestInvite\(input\.current\)\} : integrationsOpen \? \{href:'\/integrations'\} : null/)
  assert.match(native, /const mentions=mentionList\.length \|\| mentionInvite \? /, 'no picker where there is no agent and no way to invite one')
  // an agent's chip puts "@Name " in the box, as picking it from the list does
  // Restated (chat that flows, 2026-12-26): the agents stand in the tray under the box (Tools), picked the same way.
  assert.match(native, /'data-mention-agent':a\.name,onClick:\(\)=>suggest\(\{text:`@\$\{a\.name\} `\+withoutMention\(text,a\.name\)\}\)/)
  assert.doesNotMatch(scene, /routeMessage|mentions=/)
})

// r2w2-1213 walk (TEST v2.27.0, a pipeline board slate): an agent chip's "Ask in chat" visibly did nothing and "@Walk
// Ideas …" went to the board, because a board slate's Ask Slatebox (WorkshopConversation) neither read openChatWithAtom
// nor routed @name. It does both now, as the plain slate's does (this test said the opposite before the change).
test('a board slate\'s Ask Slatebox routes @name and its chip\'s Ask in chat to the invited agent, with the picker and "Replying to"', () => {
  assert.match(workshop, /const mentionList = mentionItems\(agents, \{ replyingTo: replying\?\.agentId \?\? null \}\)/)
  assert.match(workshop, /<ConversationComposer [\s\S]{0,400}?mentions=\{mentionList\.length \? \{ items: mentionList, invite: null \} : null\}/)
  // Ask in chat: replying to that agent, the box focused, the request taken once
  assert.match(workshop, /const \[chatWith, setChatWith\] = useAtom\(openChatWithAtom\)\n\s+useEffect\(\(\) => \{\n\s+if \(!chatWith\?\.agentId\) return\n\s+setReplyingTo\(chatWith\.agentId\)\n\s+setChatWith\(null\)\n/)
  // and keeps it while the details' popover closes, with no gap on the page body (r2w3-1213 walk B: the old 600 ms retry
  // left it on the body from ~180 to ~600 ms; focusChatBox, in a real popover: agent-details-focus.test.mjs)
  for (const [name, src] of [['workshop', workshop], ['native', native]]) {
    assert.match(src, /requestAnimationFrame\(\(\) ?=> ?\{ ?holdFocus\.current\?\.\(\); ?holdFocus\.current ?= ?focusChatBox\(\(\) ?=> ?input\.current\) ?\}\)/, name)
    // the effect clears its own chatWith, which re-runs it: a cleanup there stopped the hold at once (r2w2-1213 re-walk),
    // so it is stopped only on unmount
    const effect = src.slice(src.indexOf('useAtom(openChatWithAtom)'), src.indexOf('}, [chatWith?.nonce])'))
    assert.doesNotMatch(effect, /return \(\) =>/, name + ': no cleanup in the chatWith effect')
    assert.match(src, /useEffect\(\(\) => \(\) => holdFocus\.current\?\.\(\), \[\]\)/, name)
    assert.match(src, /import \{ ?focusChatBox ?\} from '\.\.?\/(\.\.\/)?presence\/agentDetailsFocus\.mjs'/, name)
  }
  // the message goes to the agent before any board edit, drawing or routed card; the agent's own example never does
  const route = workshop.indexOf('const route = routeMessage(said, { agents, replyingTo })')
  assert.ok(route > 0 && route < workshop.indexOf('intentRouter.current.route(said'), 'routed to the agent before the intent router and the board')
  assert.match(workshop, /if \(!chosenId && !byAgent && !fresh && agents\.length\) \{/)
  assert.match(workshop, /if \(route\.kind === 'agent'\) return askAgent\(route, said, userTurn\)/)
  assert.match(workshop, /const result = await agent\.ask\(asking, \[\], \{ askId: 'turn-' \+ Date\.now\(\) \}\)\n\s+const reply = agentChatReply\(agent\.name, result\)/)
  assert.match(workshop, /if \(!agent\.canAsk\) \{ const reply = agent\.why \|\|/, 'only its inviter can ask it')
  assert.match(workshop, /placeholder=\{replying \? `Reply to \$\{replying\.name\}, or @Slatebox`/)
  assert.match(workshop, /data-replying-to=\{replying\.name\}[\s\S]{0,600}data-replying-clear="" onClick=\{\(\) => setReplyingTo\(null\)\}/)
  // the agent's details close, so the conversation is in sight
  const corner = read('imports/ui/components/presence/CornerPresence.jsx')
  assert.match(corner, /const chatWith = useAtomValue\(openChatWithAtom\)\n\s+useEffect\(\(\) => \{\n\s+if \(!chatWith\?\.agentId\) return\n\s+setDetails\(null\)/)
})

// r2w2-1213 walk: after "Ask in chat" the agent's details popover gave focus back to the agent trigger as it closed, and
// focus sat on the page body ~350 ms before the retry put it in the box. The popover gives nothing back now; Escape or a
// click outside still returns focus to the trigger it opened at (agentDetailsReturn).
test('Ask in chat: the agent\'s details give no focus back as they close, so the chat box keeps it; Escape returns it to the trigger', async () => {
  const listener = read('imports/ui/components/AgentPresenceListener.jsx')
  const details = listener.slice(listener.indexOf('export function AgentDetails('))
  const popover = details.slice(details.indexOf('<Popover'), details.indexOf('slotProps='))
  assert.match(popover, /\n\s+disableRestoreFocus\n/)
  assert.match(popover, /onClose=\{\(event, reason\) => \{\n\s+onClose\?\.\(event, reason\)\n\s+agentDetailsClosed\(anchorEl\)\n\s+\}\}/)
  assert.match(listener, /import \{ agentDetailsClosed \} from '\.\/presence\/agentDetailsFocus\.mjs'/)

  // agentDetailsReturn: back to the trigger while it is on the page; never to one that has gone
  const { agentDetailsReturn } = await import('../web/app/imports/ui/components/presence/agentDetailsFocus.mjs')
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><button id="trigger">Agents</button><textarea id="box"></textarea>', { url: 'http://localhost/' })
  try {
    const doc = dom.window.document
    const trigger = doc.getElementById('trigger')
    const box = doc.getElementById('box')
    box.focus()
    assert.equal(agentDetailsReturn(trigger), true)
    same(doc.activeElement, trigger, 'Escape or a click outside: back to the trigger')
    box.focus()
    trigger.remove()
    assert.equal(agentDetailsReturn(trigger), false)
    same(doc.activeElement, box, 'a trigger that has gone takes nothing')
    assert.equal(agentDetailsReturn(null), false)
    same(doc.activeElement, box)
  } finally {
    dom.window.close()
  }
})

// r2w2-1213 walk: on a board slate an invited agent's answer was headed "Slatebox" beside Slatebox's sparkle; on a plain
// slate it is the agent's turn, with its name and mark. The board labels it the same way now, keeps it so across reloads,
// shows the wait as the agent's, and Slatebox's AI hears it as who was asked, never as its own words.
test('a board slate\'s Ask Slatebox labels an invited agent\'s answer with the agent, as a plain slate does', async () => {
  const { agentHeard, agentOfTurn } = await import('../web/app/imports/api/common/agent-mention.mjs')
  const { default: ChatTurn } = await import('../web/app/imports/ui/components/ChatTurn.jsx')
  // the saved turn and how it draws
  const agent = agentOfTurn({ name: 'Walk Ideas', color: '#1a73e8', agentId: 'a1', canAsk: true })
  assert.deepEqual(agent, { name: 'Walk Ideas', color: '#1a73e8' })
  const turn = { role: 'assistant', content: 'Walk Ideas suggested 2 notes.', agent }
  const html = renderToStaticMarkup(React.createElement(ChatTurn, { who: turn.agent ? 'agent' : 'slatebox', agent: turn.agent ?? null }, turn.content))
  assert.match(html, /data-chat-turn="agent"/)
  assert.match(html, /data-chat-agent="Walk Ideas"/)
  assert.match(html, />Walk Ideas: </, 'a screen reader hears the agent, not Slatebox')
  assert.doesNotMatch(html, /Slatebox: /)
  // what Slatebox's AI is told of it
  assert.equal(agentHeard(turn), '(Walk Ideas was asked this.)')
  assert.equal(agentHeard({ role: 'assistant', content: 'Added a lane.' }), 'Added a lane.')
  assert.equal(agentHeard({ role: 'user', content: '@Walk Ideas ideas', agent }), '@Walk Ideas ideas')

  // the board's conversation: the agent's answer (and its failure) carries the agent; turns draw by it; kept on reload
  assert.match(workshop, /const who = agentOfTurn\(agent\)/)
  assert.equal((workshop.match(/append\(userTurn\(said\), \{ role: 'assistant', content: reply, \.\.\.\(who && \{ agent: who \}\) \}\)/g) || []).length, 2, 'its answer and its error')
  assert.match(workshop, /: <ChatTurn who=\{turn\.agent \? 'agent' : 'slatebox'\} agent=\{turn\.agent \?\? null\} key=\{index\}/)
  assert.doesNotMatch(workshop, /: <ChatTurn who="slatebox" key=\{index\}/)
  assert.match(workshop, /\.\.\.\(role === 'assistant' && agentOfTurn\(agent\) && \{ agent: agentOfTurn\(agent\) \}\)/)
  // the wait is the agent's, as on a plain slate
  // Restated (chat that flows, 2026-12-26): one turn says what is being done (ChatWait), under the agent's own name on both.
  assert.match(workshop, /<ChatWait as="li" words=\{doing\} agent=\{asking \? askingAgent : null\}>/)
  assert.match(workshop, /: askingAgent \? `\$\{askingAgent\.name\} is working…`/)
  assert.match(native, /<ChatWait words=\{doing \|\| landingWaitWords\(lastWait\.current,\{turn:turn\.id,busy\}\) \|\| previewWaitWords\(waited\)\} agent=\{turn\.agent \?\? null\}>/)
  const { ChatWait } = await import('../web/app/imports/ui/components/ChatTurn.jsx')
  assert.match(renderToStaticMarkup(React.createElement(ChatWait, { words: 'Walk Ideas is working…', agent })), /data-chat-agent="Walk Ideas"/)
  // the board's AI and drawing calls hear an agent's answer as who was asked
  assert.match(workshop, /const spoken = turns => turns\.map\(turn => \(\{ role: turn\.role, content: agentHeard\(turn\) \}\)\)/)
  assert.match(workshop, /message: history\[i\]\.content, reply: replyOf\(history\[i \+ 1\]\) \}\)/)
  // (a drawing that waits has no words of its own yet and is told by its heading; every other answer is heard with its agent)
  assert.match(workshop, /replyOf = turn => \(turn\.preview && !turn\.content && drawing\?\.turn === turn\.id \? previewSaid\(drawing, drawingHeading\(drawing\)\) : agentHeard\(turn\)\)/)
  // Restated (every message heard, 2026-12-28): talkSent keeps Slatebox's own answer within what the server takes, and leaves who was asked as it is.
  assert.match(workshop, /Meteor\.callAsync\(via \+ '\.preview', shareId, message, talkSent\(turns, /)
  const { talkSent } = await import('../web/app/imports/api/common/talk-sent.mjs')
  const asked = agentHeard({ role: 'assistant', content: 'x'.repeat(9000), agent }), own = agentHeard({ role: 'assistant', content: 'y'.repeat(9000) })
  const sent = talkSent([{ message: '@Walk Ideas ideas', reply: asked }, { message: 'Add a lane', reply: own }])
  assert.equal(sent[0].reply, '(Walk Ideas was asked this.)')
  assert.ok(sent[1].reply.length <= 4000 && sent[1].reply.startsWith('yyyy'))
})
// The same close in a real MUI Popover (Escape back to the trigger, Ask in chat gives none back): agent-details-focus.test.mjs
// (its own file: MUI must load after the page exists, and this file loads it first for the server render).
