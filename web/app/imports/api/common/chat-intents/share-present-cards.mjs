// What each share/present chat card shows and what its buttons do (conversational parity, unit 4). Pure: the card
// components (imports/ui/components/chat-cards/share-present.jsx) draw these states, and the transcripts
// (scripts/chat-transcripts/share-present.test.mjs) press their buttons with fake runners.
//
// A card state: { kind, intent, title, words, fields?, buttons, data, done?, error?, autoRun? }
//   buttons  [{ id, label, primary?, danger?, confirm?, run?: { actionId, input } | client?: { step, args } }]
//            run:    a registry action, through the chat runner (chatActions.run): the same action MCP, exec and
//                    the API call, as the person (their click is the consent)
//            client: a step only the person's own screen takes: presentHere (?present=1), huddleJoin (the huddle
//                    button's join, which runs daily.join), liveOpen / liveZoom (Listen to a call, whose Start runs
//                    live.open after Tell the room), copy (the clipboard), makePublic / makePrivate (Share's own
//                    link setting, slateAccess.configureLink)
//            href:   a page of the app, opened beside this one; row: the row of data.rows it stands in
//            confirm: the card first turns into "Are you sure?" with the words given, and runs only on Confirm
//   autoRun  the run the card makes as it opens, for what the words asked outright and that sends nothing to
//            anyone outside: a presentation (planned for the asker only), presenting to the people already here,
//            moving or ending that, opening a room, reading the room's results, the huddle's link
//
// press(card, buttonId, { run, client, values }) → the next state (a promise). run(actionId, input) and
// client(step, args) are the host's; values are the card's fields as the person left them.

import { leftWords, placed, sayWhich } from '../step-words.mjs'
import { STYLE_NAMES, styleSentence } from '../presentation-style-words.mjs'
import { plainWords } from './share-present.mjs'
import { MAKING_MUSIC, MUSIC_COUNTS, plainlyOther, soundAsk } from '../slate-sound.mjs'
import { readWish, VIBES } from '../music-wish.mjs'

const MUSIC_ASK = 'What mood should the music have? Say it in a few words, or pick one.'

import { linkState, listState, openLinksCard, stillSharedState, turnedOffState } from './links-card.mjs'

export const ROLE_LABELS = Object.freeze({ read: 'Can view', comment: 'Can comment', edit: 'Can edit' })
const ROLE_OF_WORDS = Object.freeze({ view: 'read', read: 'read', comment: 'comment', edit: 'edit' })
export const ROOM_ASK_KINDS = Object.freeze({ poll: 'Poll', rating: 'Rating (1 to 5)', pulse: 'Pace check' })
const DEFAULT_POLL = Object.freeze(['Yes', 'No', 'Not sure'])

const errorWords = (error) => error?.reason || error?.message || 'That did not work. Try again.'
// The style the words named, as styleAsked answered it (params: { style?, near?, unknown? }).
const askedOf = ({ style, near, unknown } = {}) => (STYLE_NAMES[style] ? { style, near } : typeof unknown === 'string' ? { unknown } : null)
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
/** The most coaching suggestions a presentation card offers at once (the rest stay in the checklist). */
export const MAX_COACHING = 4
// The quality bar's coaching (presentation-quality.mjs) as the card offers it: each a question with Keep and Discard.
/** "Show the pages as slides" (presentationPages.mjs). */
const BY_PAGE = /^one slide for each page/i
const coachingOf = (result, gone = []) => (Array.isArray(result?.checklist?.coaching) ? result.checklist.coaching : [])
  .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.ask === 'string' && !gone.includes(entry.id))
  .slice(0, MAX_COACHING).map((entry) => ({ id: entry.id, ask: entry.ask }))
// The style asked for, as the card says it: it is saved with the presentation, and nothing promises how it looks at first
// (until the slate wears the style, the first play shows the notes as they are).
const styleSaid = (asked, made) => styleSentence(asked, made) || (asked?.style ? `Its style is saved as ${STYLE_NAMES[asked.style]}.` : '')
const after = (sentence) => (sentence ? ` ${sentence}` : '')
const stepWords = (steps) => steps.map((s) => s.caption || s.kicker || s.title || '').filter(Boolean).slice(0, 12)
const coachingLine = (count) => (count ? (count === 1 ? ' One idea to make it more striking: keep it or discard it.' : ` ${count} ideas to make it more striking: keep or discard each.`) : '')

// The conversation's memory of what its cards started on this slate: the live presentation it leads, the room it
// opened. Kept by the host (one per slate in the page) and passed in as `here.session`.
export function createCardSession() {
  return { live: null, room: null }
}

/** What a message about sound asks, as presentations.setSound takes it. */
const soundInput = (shareId, { on, music, piece, about, reuse, level, effects }) => ({ shareId, ...(on !== undefined ? { on } : {}), ...(music ? { music } : {}), ...(piece ? { piece } : {}), ...(about ? { about } : {}), ...(reuse ? { reuse } : {}), ...(level !== undefined ? { level } : {}), ...(effects ? { effects } : {}) })
/** Where a mood goes when a piece is made of it: said before anybody presses. */
const MUSIC_GOES = `Google makes it from those words in about a minute. ${MUSIC_COUNTS}`
/** What the question about a new piece is asked from (settle, presentations.getSound). */
const musicOf = ({ wish, mood, say, check, ask }) => ({ wish, mood, say: say || '', ...(check ? { check: true } : {}), ...(ask ? { ask } : {}) })
const LIFT_TITLES = Object.freeze({ on: 'Present in 3D', off: 'Present in 2D', calm: 'Calmer 3D', look: 'The light in 3D', scene: 'How it is seen in 3D', copy: 'One scene on other steps', add: 'Another scene', auto: 'Automatic again' })

// The button a card shows in place of its autoRun when the words did not come from the person typing them.
const AUTO_RUN_LABELS = Object.freeze({
  'presentations.create': 'Make the presentation', 'presentations.setLift': 'Change it', 'presentations.setSound': 'Change it', 'presentations.live.start': 'Present to everyone', 'presentations.live.move': 'Move everyone',
  'presentations.live.end': 'End the presentation', 'rooms.open': 'Open a room', 'rooms.rotateCode': 'Make a new code', 'rooms.results': 'Show the results', 'huddle.link': 'Find the call',
  'links.get': 'Show the links', 'links.list': 'Show what I share',
})

/**
 * The card a matched row opens. here: { shareId, session, typed, guest }.
 * guest: nobody is signed in: a presentation card then offers only what runs without an account.
 * typed: the words are the person's own, typed (or a retry of them). Words from anywhere else (an agent's starter, a
 * library entry's add message, the voice agent, a brief) never run anything as the card opens: the card's autoRun
 * becomes its first button, so the person's click starts it. Text an agent or a slate wrote never acts on its own.
 */
export function openCard(match, here = {}) {
  const card = cardFor(match, here)
  if (!card?.autoRun || here.typed !== false) return card
  const { autoRun, ...rest } = card
  return { ...rest, autoRun: null, words: card.title + '. Nothing runs until you press it.', buttons: [{ id: 'go', label: AUTO_RUN_LABELS[autoRun.actionId] || 'Go ahead', primary: true, run: autoRun }, { id: 'cancel', label: 'Not now' }, ...(card.buttons || [])] }
}

/** What was asked, as the action takes it ("on every step" is no step at all there). */
const askOf = ({ all: _all, left: _left, ...ask }) => ask

function cardFor(match, here) {
  const { intent, params = {} } = match
  const shareId = here.shareId
  const session = here.session || createCardSession()
  const base = { intent, data: { shareId }, buttons: [] }
  switch (intent) {
    case 'share.email': {
      const role = ROLE_OF_WORDS[params.role] || 'read'
      return {
        ...base, kind: 'share', title: 'Invite by email',
        words: `Slatebox emails ${params.email} a link to this slate. Anyone with that link gets ${ROLE_LABELS[role].toLowerCase().replace('can ', '')} access, so it turns on the slate's invitation link.`,
        fields: { email: params.email, role },
        buttons: [
          { id: 'send', label: 'Send invite', primary: true, run: { actionId: 'invites.email', input: { shareId, email: params.email, role } } },
          { id: 'cancel', label: 'Not now' },
        ],
      }
    }
    case 'share.invite':
    case 'share.viewLink':
    case 'share.copyLink': {
      const role = ROLE_OF_WORDS[params.role] || 'read'
      return {
        ...base, kind: 'share', title: intent === 'share.copyLink' ? 'Copy a link' : 'Share this slate',
        words: 'Pick what people with the link can do, then make the link. It works for anyone who has it; you can withdraw it any time.',
        fields: { role },
        data: { shareId, copy: Boolean(params.copy) },
        buttons: [
          { id: 'create', label: 'Create link', primary: true, run: { actionId: 'slates.issueInvite', input: { shareId, role } } },
          { id: 'cancel', label: 'Not now' },
        ],
      }
    }
    case 'links.share':
    case 'links.get':
    case 'links.turnOff':
    case 'links.list':
      return openLinksCard(base, params)
    case 'share.protect':
      return {
        ...base, kind: 'share', title: 'Protect the link',
        words: 'People opening the slate\'s link enter the password first; after the end date it no longer opens the slate. People you added by name are not asked.',
        fields: { password: '', expiresAt: '' },
        data: { shareId, protect: true, expires: Boolean(params.expires) },
        buttons: [
          { id: 'protect', label: 'Save', primary: true, run: { actionId: 'invites.protect', input: { shareId } } },
          { id: 'cancel', label: 'Not now' },
        ],
      }
    case 'share.private':
    case 'share.revoke':
      return {
        ...base, kind: 'share', title: intent === 'share.revoke' ? 'Withdraw the link' : 'Make it private',
        words: 'Anyone holding the slate\'s link loses access at once. People you added by name keep theirs. A link for anyone, if you made one, stays on: say “turn off the link” for that one.',
        buttons: [
          { id: 'confirm', label: intent === 'share.revoke' ? 'Withdraw link' : 'Make private', danger: true, confirm: 'Withdraw the link now?', run: { actionId: 'slates.revokeInvite', input: { shareId } } },
          { id: 'cancel', label: 'Keep it' },
        ],
      }
    case 'share.public':
      return {
        ...base, kind: 'share', title: 'Make it public',
        words: 'A public slate is open to anyone on the web, and search engines may find it. Only you can do this.',
        buttons: [
          { id: 'confirm', label: 'Make public', danger: true, confirm: 'Make this slate public for anyone on the web?', client: { step: 'makePublic', args: { shareId } } },
          { id: 'cancel', label: 'Keep it as it is' },
        ],
      }
    case 'present.create':
      return {
        ...base, kind: 'present', title: 'A presentation of this slate',
        words: BY_PAGE.test(params.brief ?? '') ? 'One slide for each page.' : STYLE_NAMES[params.style] ? `The agent is grouping the notes into steps. The style is ${STYLE_NAMES[params.style]}.` : 'The agent is grouping the notes into steps.',
        data: { shareId, asked: askedOf(params), ...(here.guest && { guest: true }), ...(BY_PAGE.test(params.brief ?? '') && { byPage: true }) },
        autoRun: { actionId: 'presentations.create', input: { shareId, ...(params.brief && { brief: params.brief }), ...(STYLE_NAMES[params.style] && { style: params.style }) } },
      }
    case 'present.sound': {
      const { ask } = params
      // a piece costs something, so the words only open the question; the slate's sound is read first, as not everybody can have one made
      if (ask.music === 'made') {
        return { ...base, kind: 'present', title: 'Presentation music', words: 'One moment.', data: { shareId, music: musicOf(ask) }, autoRun: { actionId: 'presentations.getSound', input: { shareId } } }
      }
      return {
        ...base, kind: 'present', title: 'Presentation sound', words: 'Setting the sound.',
        data: { shareId, soundWords: params.text, ...(ask.piece && ask.mood ? { mood: ask.mood } : {}) },
        autoRun: { actionId: 'presentations.setSound', input: soundInput(shareId, ask) },
      }
    }
    case 'present.lift': {
      // "make this step flat": the step everyone is on, in a presentation this chat leads (-1 there is the opening, or the whole slate, which is no step)
      const ask = placed(params.ask, session.live ? Math.max(session.live.step, session.live.opening ?? -1) : -1)
      const card = { ...base, kind: 'present', title: LIFT_TITLES[params.ask.want] || LIFT_TITLES.on, data: { shareId, brief: params.text, ...(params.ask.left && { left: params.ask.left }) } }
      if (!ask) return { ...card, ...(params.ask.unsure && { title: '3D or not?' }), words: sayWhich(params.ask), done: true }
      if ([ask.step, ...(ask.to ?? [])].some((step) => step < 0)) return { ...card, words: 'There is no step before the opening. Nothing was changed.', done: true }
      return { ...card, words: 'Choosing how each step is shown.', autoRun: { actionId: 'presentations.setLift', input: { shareId, ...askOf(ask) } } }
    }
    case 'present.here':
      return {
        ...base, kind: 'present', title: 'Present on this screen',
        words: 'Full screen, step by step, on your screen only.',
        buttons: [{ id: 'here', label: 'Present here', primary: true, client: { step: 'presentHere', args: { shareId } } }, { id: 'cancel', label: 'Not now' }],
      }
    case 'present.everyone':
      return {
        ...base, kind: 'present', title: 'Presenting to everyone here',
        words: 'Everyone with this slate open follows your steps.',
        autoRun: { actionId: 'presentations.live.start', input: { shareId } },
      }
    case 'present.next':
    case 'present.end': {
      const live = session.live
      // nothing this chat leads to end: say so, and never offer to start presenting to a request to stop
      if (!live && intent === 'present.end') {
        return { ...base, kind: 'present', title: 'Not presenting to everyone from here', words: 'This chat is not leading a presentation on this slate. End one you started with Present from its own bar.', done: true }
      }
      if (!live) {
        return {
          ...base, kind: 'present', title: 'Not presenting to everyone',
          words: 'You are not presenting this slate to everyone from here. Start, and everyone with it open follows.',
          buttons: [{ id: 'start', label: 'Present to everyone', primary: true, run: { actionId: 'presentations.live.start', input: { shareId } } }],
        }
      }
      const card = { ...base, kind: 'present', title: 'Presenting to everyone here', data: { shareId, live } }
      if (intent === 'present.end') return { ...card, words: 'Ending the presentation.', autoRun: { actionId: 'presentations.live.end', input: liveInput(shareId, live) } }
      const to = Number.isInteger(params.step) ? openingAt(live) + params.step : Math.max(openingAt(live), live.step) + (params.back ? -1 : 1)
      return { ...card, words: 'Moving everyone along.', autoRun: { actionId: 'presentations.live.move', input: { ...liveInput(shareId, live), step: clampStep(to, live.steps) } } }
    }
    case 'present.gamma':
    case 'present.slides':
      return {
        ...base, kind: 'place', title: intent === 'present.gamma' ? 'Make a Gamma deck' : 'Make Google Slides',
        words: 'Pick it below. It opens a card that shows what is sent and waits for your Approve; nothing is sent before. Not listed? Connect it on Integrations first.',
        data: { shareId, place: 'present.menu', want: params.want },
      }
    case 'rooms.open':
      return { ...base, kind: 'room', title: 'Join by phone', words: 'Opening a room.', autoRun: { actionId: 'rooms.open', input: { shareId } } }
    case 'rooms.rotateCode': {
      // The room this chat opened, else the slate's own room (taken up as the Present mode badge does).
      const room = session.room
      return {
        ...base, kind: 'room', title: 'New room code', data: { shareId, room },
        words: 'Making a new code. The old code and QR stop working; people already in keep their seats.',
        autoRun: { actionId: 'rooms.rotateCode', input: room ? { roomId: room.roomId } : { shareId } },
      }
    }
    case 'rooms.end': {
      const room = session.room
      if (!room) return { ...base, kind: 'room', title: 'No room open here', words: 'This chat has not opened a room on this slate. End it from the room panel.', done: true }
      return {
        ...base, kind: 'room', title: 'End the room', data: { shareId, room },
        words: 'Phones stop answering and the code stops working. Its answers are deleted a day later.',
        buttons: [{ id: 'end', label: 'End room', danger: true, confirm: 'End the room now?', run: { actionId: 'rooms.end', input: { roomId: room.roomId } } }, { id: 'cancel', label: 'Keep it open' }],
      }
    }
    case 'rooms.ask': {
      const kind = ROOM_ASK_KINDS[params.kind] ? params.kind : 'poll'
      return {
        ...base, kind: 'roomAsk', title: 'Ask the room', data: { shareId, room: session.room },
        words: session.room ? 'People answer from their phones; answers stay hidden until you reveal them.' : 'It is added to the slate. Let people join by phone to open it on their phones.',
        fields: { question: params.question || '', kind, options: [...DEFAULT_POLL] },
        buttons: [{ id: 'ask', label: 'Ask', primary: true, run: { actionId: 'rooms.ask', input: { shareId } } }],
      }
    }
    case 'rooms.results': {
      const room = session.room
      if (!room) return { ...base, kind: 'roomAsk', title: 'No room open here', words: 'Open a room first: say "let people join by phone".', done: true }
      return { ...base, kind: 'roomAsk', title: 'Room results', data: { shareId, room }, words: 'Reading the answers.', autoRun: { actionId: 'rooms.results', input: { roomId: room.roomId } } }
    }
    case 'live.start':
    case 'live.zoom':
      return {
        ...base, kind: 'live', title: intent === 'live.zoom' ? 'Invite Slatebox to a Zoom meeting' : 'Slatebox Live',
        words: 'The agent listens to the call and builds this slate as people talk. You tell the room first, and it starts only when you press Start.',
        data: { shareId, source: params.source || 'dock' },
        buttons: [
          { id: 'listen', label: 'Start listening', primary: intent !== 'live.zoom', client: { step: 'liveOpen', args: { shareId, source: 'dock' } } },
          { id: 'zoom', label: 'Invite to Zoom meeting', primary: intent === 'live.zoom', client: { step: 'liveZoom', args: { shareId, source: 'zoom' } } },
        ],
      }
    case 'huddle.start':
      return { ...base, kind: 'huddle', title: 'Huddle', words: 'Finding the call on this slate.', data: { shareId, mode: params.mode || 'voice' }, autoRun: { actionId: 'huddle.link', input: { shareId } } }
    default:
      return null
  }
}

/** A pending email invite an agent asked for, shown to the person to send or not. */
export function pendingInviteCard(invite) {
  return {
    kind: 'share', intent: 'share.pending', title: 'Send this invite?',
    words: `${invite.agentName || 'An agent'} asked to email ${invite.email} a link to this slate (${ROLE_LABELS[invite.role] || ROLE_LABELS.read}). Nothing is sent until you press Send.`,
    data: { inviteId: invite.inviteId, shareId: invite.shareId },
    buttons: [
      { id: 'send', label: 'Send', primary: true, run: { actionId: 'invites.approveEmail', input: { inviteId: invite.inviteId } } },
      { id: 'decline', label: 'Don\'t send', run: { actionId: 'invites.declineEmail', input: { inviteId: invite.inviteId } } },
    ],
  }
}

const liveInput = (shareId, live) => ({ shareId, sessionId: live.sessionId, controlKey: live.controlKey, revision: live.revision })
/** The step the presenter's bar counts as 0: -1 where that is the whole slate before the first step. */
const openingAt = (live) => live.opening ?? -1
const clampStep = (step, steps) => Math.max(-1, Math.min(Number.isInteger(steps) && steps > 0 ? steps - 1 : step, step))

function liveCard(card, live, words) {
  const opening = openingAt(live), here = Math.max(opening, live.step)
  const at = here > opening ? `step ${here - opening} of ${live.steps - 1 - opening}` : opening < 0 ? 'the whole slate' : 'the opening'
  return {
    ...card, kind: 'present', title: 'Presenting to everyone here', data: { ...card.data, live }, error: null, autoRun: null,
    words: words || `Everyone here follows you. Now on ${at}.`,
    buttons: [
      { id: 'back', label: 'Back', run: { actionId: 'presentations.live.move', input: { ...liveInput(card.data.shareId, live), step: clampStep(here - 1, live.steps) } } },
      { id: 'next', label: 'Next', primary: true, run: { actionId: 'presentations.live.move', input: { ...liveInput(card.data.shareId, live), step: clampStep(here + 1, live.steps) } } },
      { id: 'end', label: 'End', run: { actionId: 'presentations.live.end', input: liveInput(card.data.shareId, live) } },
    ],
  }
}

const joinWayOf = (ways) => (typeof ways?.code === 'string' && ways.code && typeof ways.link === 'string' && ways.link ? { code: ways.code, link: ways.link } : {})

function roomCard(card, room, joinWays = null) {
  const words = room.status === 'locked'
    ? `Locked: no new seats. ${plural(room.seatCount || 0, 'person', 'people')} in.`
    : `${plural(room.seatCount || 0, 'person', 'people')} in. Scan the code or type it at the join page.`
  return {
    ...card, kind: 'room', title: 'Join by phone', error: null, autoRun: null,
    data: { ...card.data, room: { roomId: room.roomId, status: room.status, seatCount: room.seatCount || 0 }, ...(joinWays && { code: joinWays.code, link: joinWays.link }) },
    words,
    buttons: [
      // The code and link rooms.open (or rooms.rotateCode) answered: the server keeps only their hashes, so the card
      // is drawn with them (chatActions.js sends a newer code this screen was shown, as after the badge's New code).
      { id: 'joinCard', label: 'Show join card', run: { actionId: 'rooms.showJoinCard', input: { roomId: room.roomId, ...joinWayOf(joinWays || card.data) } } },
      room.status === 'locked'
        ? { id: 'unlock', label: 'Unlock', run: { actionId: 'rooms.unlock', input: { roomId: room.roomId } } }
        : { id: 'lock', label: 'Lock', run: { actionId: 'rooms.lock', input: { roomId: room.roomId } } },
      ...(!joinWays && !card.data.code ? [{ id: 'newCode', label: 'New code', run: { actionId: 'rooms.rotateCode', input: { roomId: room.roomId } } }] : []),
      { id: 'end', label: 'End', danger: true, confirm: 'End the room now?', run: { actionId: 'rooms.end', input: { roomId: room.roomId } } },
    ],
  }
}

function resultsWords(results) {
  if (!results || !results.responders) return 'No answers yet.'
  const rows = (results.rows || []).map((row) => `${row.label}: ${row.count}`).join(', ')
  return `${plural(results.responders, 'answer')}. ${rows}${results.average != null ? ` (average ${results.average})` : ''}`
}

/** What the card shows after its run answered (or failed). session is the host's createCardSession(). */
export function settle(card, actionId, result, session = createCardSession()) {
  const shareId = card.data?.shareId
  switch (actionId) {
    case 'invites.email': {
      const sent = result?.status === 'sent'
      return { ...card, done: true, buttons: [], words: sent ? `Invite sent to ${result.email}.` : result?.status === 'pending' ? `Waiting for you to send it from Ask Slatebox.` : (result?.message || 'Not sent.') }
    }
    case 'invites.approveEmail':
      return { ...card, done: true, buttons: [], words: result?.status === 'sent' ? `Invite sent to ${result.email}.` : (result?.message || 'Not sent.') }
    case 'invites.declineEmail':
      return { ...card, done: true, buttons: [], words: 'Not sent.' }
    case 'slates.issueInvite':
      return {
        ...card, title: 'Link ready', done: false, error: null, data: { ...card.data, link: result.url, inviteId: result.inviteId, role: result.role },
        words: `${ROLE_LABELS[result.role] || 'Can view'}: anyone with this link. ${result.url}`,
        buttons: [
          { id: 'copy', label: 'Copy link', primary: true, client: { step: 'copy', args: { text: result.url } } },
          { id: 'withdraw', label: 'Withdraw link', confirm: 'Withdraw the link now?', run: { actionId: 'slates.revokeInvite', input: { shareId, inviteId: result.inviteId } } },
        ],
      }
    case 'invites.protect':
      return { ...card, done: true, buttons: [], words: [result?.passwordProtected ? 'The link asks for its password now.' : 'The link has no password.', result?.expiresAt ? `It stops working ${new Date(result.expiresAt).toUTCString().slice(0, 16)}.` : ''].filter(Boolean).join(' ') }
    case 'slates.revokeInvite':
      // the slate's link for anyone is still on: said, with the way to turn it off (links-card.mjs)
      if (result?.sharedLink) return stillSharedState(card, result)
      // a public slate stays public when its link goes (chat-actions/run.mjs sets `public`): never "private again"
      return { ...card, done: true, buttons: [], words: result?.public ? 'The link is withdrawn. The slate is still public; make it private in Share.' : 'The link is withdrawn. The slate is private again.' }
    case 'links.get':
    case 'links.share':
      return linkState(card, result)
    case 'links.list':
      return listState(card, result.links)
    case 'links.turnOff':
      return turnedOffState(card, result)
    case 'presentations.create': {
      session.talk = true
      const steps = Array.isArray(result?.steps) ? result.steps : []
      const guest = card.data?.guest === true
      const coaching = card.data?.byPage || guest ? [] : coachingOf(result) // their own pages, as they are: nothing to make over; and a guest's Keep of an idea needs an account
      return {
        ...card, error: null, autoRun: null,
        data: { ...card.data, presentationId: result.presentationId, link: result.link, steps: stepWords(steps), coaching, kept: [], discarded: [] },
        words: `${plural(steps.length, 'step')}, saved for you.${after(styleSaid(card.data?.asked, result?.style ?? null))} ${guest ? 'Present it here.' : 'Present it here or to everyone with this slate open.'}${coachingLine(coaching.length)}`,
        buttons: [
          // with ideas to keep or discard on the card, the card's own close is Done (Keep is each idea's)
          { id: 'keep', label: coaching.length ? 'Done' : 'Keep' },
          { id: 'here', label: 'Present here', primary: true, client: { step: 'presentHere', args: { shareId } } },
          ...(guest ? [] : [{ id: 'everyone', label: 'Present to everyone', run: { actionId: 'presentations.live.start', input: { shareId } } }]),
        ],
      }
    }
    case 'presentations.setLift':
      session.talk = true
      return {
        ...card, error: null, autoRun: null,
        data: { ...card.data, presentationId: result.presentationId, link: result.link, in3d: result.in3d },
        words: `${result.words}${leftWords(card.data.left)}`,
        buttons: [
          { id: 'keep', label: 'Done' },
          ...(result.back?.length ? [{ id: 'undo', label: 'Undo', run: { actionId: 'presentations.setLift', input: { shareId, want: 'undo', back: result.back } } }] : []),
          { id: 'here', label: 'Present here', primary: true, client: { step: 'presentHere', args: { shareId } } },
        ],
      }
    case 'presentations.getSound': {
      const { wish, mood, say, check, ask } = card.data.music, make = (describe) => ({ actionId: 'presentations.setSound', input: { shareId, describe } })
      // asked from the card of a free piece: "Not now" is that card again, for the piece is on the slate
      const no = { id: 'cancel', label: 'Not now', ...(card.data.mood ? { back: { words: card.words, buttons: card.buttons } } : {}) }
      if (!result.canDescribe) {
        return { ...card, error: null, autoRun: null, words: result.why || 'Music can not be made from a description here.', buttons: [{ id: 'own', label: 'Use Slatebox music', primary: true, run: { actionId: 'presentations.setSound', input: { shareId, on: true, music: 'own' } } }, no] }
      }
      // it is not clear what they want left out: nothing is made before they say
      if (ask) return { ...card, error: null, autoRun: null, words: `${say ? `${say} ` : ''}${ask.text}${ask.ways.length ? ` ${MUSIC_GOES}` : ''}`, buttons: [...ask.ways.map((way, k) => ({ id: `way-${k}`, label: way.name, run: make(way.wish) })), no] }
      if (!wish) {
        return {
          ...card, error: null, autoRun: null, words: `${say ? `${say} ` : ''}${MUSIC_ASK} ${MUSIC_GOES}`,
          buttons: [...VIBES.slice(0, 3).map(({ id, name }, k) => ({ id: `vibe-${id}`, label: name, primary: !k, run: { actionId: 'presentations.setSound', input: { shareId, vibe: id } } })), { id: 'another', label: 'Another free one', run: { actionId: 'presentations.setSound', input: { shareId, on: true, piece: 'another' } } }, no],
        }
      }
      return {
        ...card, error: null, autoRun: null, words: `${say ? `${say} ` : ''}New music for this presentation: ${wish}. ${MUSIC_GOES}`,
        buttons: [{ id: 'make', label: 'Make it', primary: true, run: make(check ? wish : mood) }, no],
      }
    }
    case 'presentations.setSound':
      return {
        ...card, error: null, autoRun: null, done: false,
        // a new piece counts for something: its button opens the question that says so, and makes nothing itself
        data: { ...card.data, ...(card.data.mood ? { music: musicOf({ ...readWish(card.data.mood), mood: card.data.mood }) } : {}) },
        words: [result.say, result.words, result.on ? 'You start muted: turn the sound on while you present.' : ''].filter(Boolean).join(' '),
        buttons: [{ id: 'keep', label: 'Done' }, ...(result.on && result.piece ? [{ id: 'another', label: 'Another one', run: { actionId: 'presentations.setSound', input: { shareId, on: true, piece: 'another' } } }] : []), ...(result.canDescribe && card.data.mood && result.music !== 'made' ? [{ id: 'new', label: 'Have one made', run: { actionId: 'presentations.getSound', input: { shareId } } }] : []), { id: 'here', label: 'Present here', primary: true, client: { step: 'presentHere', args: { shareId } } }],
      }
    case 'presentations.live.start':
    case 'presentations.live.move': {
      const prior = session.live || card.data?.live || {}
      const live = { sessionId: result.sessionId, controlKey: result.controlKey || prior.controlKey, revision: result.revision, step: result.step, steps: result.steps ?? prior.steps ?? 0, opening: result.opening ?? prior.opening ?? -1 }
      session.live = live
      session.talk = true
      return liveCard(card, live)
    }
    case 'presentations.live.end':
      session.live = null
      return { ...card, done: true, buttons: [], autoRun: null, words: 'The presentation ended. Everyone is back on the slate.' }
    case 'rooms.open':
      session.room = { roomId: result.room.roomId, status: result.room.status, seatCount: result.room.seatCount || 0 }
      return roomCard(card, result.room, { code: result.code, link: result.link })
    case 'rooms.lock':
    case 'rooms.unlock':
    case 'rooms.showJoinCard':
      if (result?.room?.roomId || result?.roomId) {
        const room = result.room || result
        session.room = { ...session.room, ...room }
        return { ...roomCard(card, { ...card.data.room, ...room }), words: actionId === 'rooms.showJoinCard' ? 'The join card is on the slate.' : roomCard(card, { ...card.data.room, ...room }).words }
      }
      return card
    case 'rooms.rotateCode': {
      const room = result?.room || card.data.room
      if (room?.roomId) session.room = { ...session.room, roomId: room.roomId, status: room.status, seatCount: room.seatCount || 0 }
      const next = roomCard({ ...card, data: { ...card.data, code: result.code, link: result.link } }, room)
      return { ...next, words: `New code ${result.code}. The old one stopped working. ${next.words}` }
    }
    case 'rooms.end':
      session.room = null
      return { ...card, done: true, buttons: [], autoRun: null, words: 'The room ended. Phones show that it is over.' }
    case 'rooms.ask':
      return {
        ...card, error: null, data: { ...card.data, askId: result.askId },
        words: card.data.room ? 'Asked. Phones are answering; reveal when you are ready.' : 'The question is on the slate. Let people join by phone to open it on their phones.',
        buttons: card.data.room ? [{ id: 'reveal', label: 'Reveal', primary: true, run: { actionId: 'rooms.reveal', input: { roomId: card.data.room.roomId } } }] : [],
        done: !card.data.room,
      }
    case 'rooms.openActivity':
      return card
    case 'rooms.results':
      return {
        ...card, error: null, autoRun: null, words: resultsWords(result?.results ?? result),
        buttons: [{ id: 'reveal', label: 'Reveal on the slate', primary: true, run: { actionId: 'rooms.reveal', input: { roomId: card.data.room.roomId } } }],
      }
    case 'rooms.reveal':
      return { ...card, done: true, buttons: [], words: result?.drawn === false ? 'Already on the slate.' : `Revealed. ${resultsWords(result?.results)}` }
    case 'huddle.link': {
      if (result?.available === false) return { ...card, done: true, autoRun: null, words: result.message || 'Calls are unavailable here.' }
      const words = result.open
        ? `A ${result.mode || 'voice'} call is on: ${plural(result.people || 0, 'person', 'people')} in it.`
        : 'No call on this slate yet. Joining starts one for everyone here.'
      return {
        ...card, autoRun: null, error: null, data: { ...card.data, url: result.url, open: Boolean(result.open) }, words,
        buttons: [{ id: 'join', label: 'Join call', primary: true, client: { step: 'huddleJoin', args: { shareId, mode: card.data.mode } } }],
      }
    }
    default:
      return card
  }
}

/**
 * Keep or discard one coaching suggestion on a presentation card (`verdict`: 'keep' | 'discard'). Keep runs
 * presentations.coach.keep (the deck composed again with the change) and offers what the new checklist still suggests;
 * Discard only takes it off the card. The deck is made and saved either way: coaching is never a refusal.
 */
export async function pressCoaching(card, coachId, verdict, { run } = {}) {
  const data = card.data || {}
  const open = Array.isArray(data.coaching) ? data.coaching : []
  const entry = open.find((item) => item.id === coachId)
  if (!entry) return card
  const discarded = [...(data.discarded || [])]
  if (verdict !== 'keep') {
    discarded.push(coachId)
    const coaching = open.filter((item) => item.id !== coachId)
    return { ...card, error: null, data: { ...data, coaching, discarded }, words: coaching.length ? `Left as it was.${coachingLine(coaching.length)}` : 'Left as it was. The presentation is saved for you.' }
  }
  try {
    const result = await run('presentations.coach.keep', { shareId: data.shareId, coachId })
    const kept = [...(data.kept || []), entry.ask]
    // a suggestion made again after a change keeps the id it had: one discarded stays discarded
    const coaching = coachingOf(result, discarded)
    const steps = Array.isArray(result?.steps) ? result.steps : []
    return {
      ...card, error: null,
      data: { ...data, steps: steps.length ? stepWords(steps) : data.steps, coaching, kept, discarded },
      words: `Kept: ${entry.ask.replace(/\?$/, '').replace(/^(\w)/, (c) => c.toLowerCase())}.${coachingLine(coaching.length)}`,
    }
  } catch (error) {
    return { ...card, error: errorWords(error) }
  }
}

/** What a card says while the press on this button is under way, where that takes longer than a moment. → the words, or '' */
export function waitWords(card, buttonId) {
  const { actionId, input } = card?.buttons?.find(({ id }) => id === buttonId)?.run ?? {}
  return actionId === 'presentations.setSound' && (input.describe !== undefined || input.vibe !== undefined) ? MAKING_MUSIC : ''
}

/** Press a button: confirm first where it asks, run its action or client step, and answer the next state. */
export async function press(card, buttonId, { run, client, values = {}, session = createCardSession() } = {}) {
  const coach = /^coach:(keep|discard):(.+)$/.exec(String(buttonId))
  if (coach) return pressCoaching(card, coach[2], coach[1], { run })
  if (card.confirming) {
    if (buttonId === 'no') return { ...card, confirming: null }
    if (buttonId !== 'yes') return card
    const button = card.confirming
    return act({ ...card, confirming: null }, { ...button, confirm: null }, { run, client, values, session })
  }
  const button = card.buttons.find((b) => b.id === buttonId)
  if (!button) return card
  if (button.confirm) {
    return { ...card, confirming: { ...button }, words: button.confirm, buttons: [{ id: 'yes', label: 'Confirm', danger: true }, { id: 'no', label: 'Cancel' }], before: card }
  }
  return act(card, button, { run, client, values, session })
}

async function act(card, button, { run, client, values, session }) {
  const base = card.before ? { ...card.before, confirming: null } : card
  if (button.back) return { ...base, error: null, ...button.back }
  if (!button.run && !button.client) return { ...base, done: true, buttons: [], words: button.id === 'keep' ? 'Kept.' : 'Okay, nothing changed.' }
  try {
    if (button.client) {
      await client(button.client.step, button.client.args)
      if (button.said) return { ...base, words: button.said }
      if (button.client.step === 'copy') return { ...base, words: `Copied. ${base.data.link || ''}`.trim() }
      if (button.client.step === 'makePublic') return { ...base, done: true, buttons: [], words: 'The slate is public. Anyone on the web can open it.' }
      return base
    }
    const input = withValues(base, button.run, values)
    if (button.run.actionId === 'rooms.ask') return askTheRoom(base, input, { run, session })
    if (button.run.actionId === 'rooms.rotateCode' && !input.roomId) return await newCodeForSlate(base, input, { run, session })
    if (button.run.actionId === 'presentations.setLift') return settle(base, 'presentations.setLift', await liftDeck(base, input, run), session)
    if (button.run.actionId === 'presentations.setSound') return settle(base, 'presentations.setSound', await setSound(base, input, run), session)
    const result = await run(button.run.actionId, input)
    // "change the music", and no more, where none can be made: the next one that is there
    if (button.run.actionId === 'presentations.getSound' && !result.canDescribe && plainlyOther(base.data.music)) return settle(base, 'presentations.setSound', await run('presentations.setSound', { shareId: input.shareId, on: true, piece: 'another' }), session)
    return settle(base, button.run.actionId, result, session)
  } catch (error) {
    return { ...base, error: errorWords(error) }
  }
}

// "Softer" is softer than the slate's sounds or its music are now: they are read first, and the words with them.
async function setSound(card, input, run) {
  if ((!input.effects && input.level === undefined) || !card.data.soundWords) return run('presentations.setSound', input)
  const now = await run('presentations.getSound', { shareId: input.shareId }), ask = soundAsk(plainWords(card.data.soundWords), now)
  return run('presentations.setSound', { ...input, ...(ask?.effects ? { effects: ask.effects } : {}), ...(ask?.level === undefined ? {} : { level: ask.level }) })
}

// 3D for a slate's presentation: a slate that has none yet gets one first, from the same words.
async function liftDeck(card, input, run) {
  try {
    return await run('presentations.setLift', input)
  } catch (error) {
    if ((error?.code ?? error?.error) !== 'not_found' || input.want === 'off') throw error
    await run('presentations.create', { shareId: input.shareId, ...(card.data.brief && { brief: card.data.brief }) })
    return run('presentations.setLift', input)
  }
}

// The card's fields as the person left them, into the run's input.
function withValues(card, runSpec, values) {
  const fields = { ...card.fields, ...values }
  const input = { ...runSpec.input }
  if (runSpec.actionId === 'slates.issueInvite' && fields.role) input.role = fields.role
  if (runSpec.actionId === 'invites.email') Object.assign(input, { email: fields.email, role: fields.role })
  if (runSpec.actionId === 'invites.protect') {
    if (fields.password) input.password = String(fields.password)
    if (fields.expiresAt) input.expiresAt = new Date(fields.expiresAt).toISOString()
  }
  return input
}

// Ask: the question kept with the slate (rooms.ask), then opened on the phones when this chat has a room.
async function askTheRoom(card, _input, { run, session }) {
  const fields = card.fields
  const question = String(fields.question || '').trim()
  if (!question) return { ...card, error: 'Write the question first.' }
  const publicPart = fields.kind === 'poll' ? { question, options: (fields.options || DEFAULT_POLL).filter(Boolean) } : { question }
  const asked = await run('rooms.ask', { shareId: card.data.shareId, kind: fields.kind, publicPart })
  const room = session.room || card.data.room
  if (room) await run('rooms.openActivity', { roomId: room.roomId, askId: asked.askId })
  return settle({ ...card, data: { ...card.data, room } }, 'rooms.ask', asked, session)
}

// A new code when this chat did not open the room: the slate's room is taken up from rooms.open's 409 room_open
// (as the Present mode badge does), then rooms.rotateCode. A slate with no room gets one opened, with its code.
export const roomIdOfOpenError = (error) =>
  (error?.error === 'room_open' || error?.code === 'room_open') ? (error?.details?.details?.roomId || error?.details?.roomId || null) : null

async function newCodeForSlate(card, input, { run, session }) {
  let roomId
  try {
    const opened = await run('rooms.open', { shareId: input.shareId })
    const next = settle(card, 'rooms.open', opened, session)
    return { ...next, words: `No room was open on this slate, so this opened one with code ${opened.code}. ${next.words}` }
  } catch (error) {
    roomId = roomIdOfOpenError(error)
    if (!roomId) throw error
  }
  const taken = { ...card, data: { ...card.data, room: card.data.room || { roomId, status: 'open', seatCount: 0 } } }
  return settle(taken, 'rooms.rotateCode', await run('rooms.rotateCode', { roomId }), session)
}

/** Every action a card here may run (for the parity test and the runner's allow list). */
export const CARD_ACTIONS = Object.freeze([
  'invites.email', 'invites.approveEmail', 'invites.declineEmail', 'slates.issueInvite', 'slates.revokeInvite', 'invites.protect',
  'presentations.create', 'presentations.setLift', 'presentations.getSound', 'presentations.setSound', 'presentations.coach.keep', 'presentations.live.start', 'presentations.live.move', 'presentations.live.end',
  'rooms.open', 'rooms.showJoinCard', 'rooms.rotateCode', 'rooms.lock', 'rooms.unlock', 'rooms.end',
  'rooms.ask', 'rooms.openActivity', 'rooms.results', 'rooms.reveal', 'huddle.link',
  'links.get', 'links.share', 'links.turnOff', 'links.list',
])

/** The card as it opens: its autoRun made (if it has one), as the chat and the transcripts both show it. */
export async function runOpening(card, { run, client, session = createCardSession() } = {}) {
  if (!card?.autoRun) return card
  const next = await press({ ...card, buttons: [{ id: 'auto', run: card.autoRun }] }, 'auto', { run, client, values: card.fields || {}, session })
  return { ...next, autoRun: null, buttons: (next.buttons || []).filter((button) => button.id !== 'auto') }
}
