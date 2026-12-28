// Ask Slatebox: share, present, rooms, Slatebox Live and huddle by plain words (conversational parity, unit 4).
// One row per thing a person can do from Share, Present, Join by phone, Listen to a call and the huddle button.
// The rows are data: the chat router (chat-intents/index.mjs) reads them before the drawing fallback, and
// scripts/conversational-parity.test.mjs reads them to check every UI action has words and an agent path.
//
// A row: { intent, patterns, actionId, card, confirm?, personOnly?, personOnlyReason?, mcpTool, needs?, read? }
//   patterns          the phrasings, tried against the message with its polite opening taken off
//   actionId          the registry action the card's main button runs (the same one MCP, exec and the API call),
//                     or a client step ('client.presentHere', 'client.huddleJoin') that only the person's own
//                     screen can take
//   card              which chat card answers it (chat-cards/share-present.jsx)
//   confirm           the card asks once more before it runs (making a slate public, withdrawing its link,
//                     ending a room)
//   personOnly        only the person's click runs it: no token may (an outward send, a microphone, consent)
//   personOnlyReason  why, in words the parity test prints
//   mcpTool           the typed tool an outside agent uses for the same thing (or the link handoff tool that
//                     brings the person to the click)
//   reader            after a pattern matches, decides: (text) → what the words ask for, or null (params.ask)
//   needs             'solids': only where 3D is on here; 'sound': only where a presentation can have sound; 'links': only where shared links are on (their rows are links-card.mjs); 'rooms': only where Join by phone is on here; 'live': only where Slatebox Live runs here
//   named             the words name what they are about, so a "diagram" in them is this slate, never one to draw
//   read(words, text) the details the words carry (an email address and a role, the question for the room)
//
// Nothing here calls anything: a match is only words → { intent, row, params }. Pure.

import { liftAsk } from '../lift-ask.mjs'
import { pointedAt } from '../step-words.mjs'
import { saysHow } from '../step-words.mjs'
import { NEW_PRESENTATION, styleAsked } from '../presentation-style-words.mjs'
import { soundAsk } from '../slate-sound.mjs'
import { withPictures } from '../with-pictures.mjs'
import { LINK_ROWS } from './links-card.mjs'

// Words that name pictures: the server alone says whether they ask for any (server/methods/deck-pictures-asked.mjs)
const NAMES_PICTURES = /\b(?:pictures?|photos?|photographs?|images?|pics|illustrations?|imagery|fotos?|imágenes|imagen|bilder|bild|immagini)(?=$|[\s.,;:!?)'"])/iu

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/
// "draw a sharing diagram", "map our presentation flow": a drawing about sharing, not a share
const DRAWING = /\b(?:draw|diagram|flow ?chart|map|sketch|chart|mind ?map|timeline|swim ?lanes?|notes? (?:about|on))\b/i
// "take notes on my Zoom call", "make notes during our meeting": the call agent (Slatebox Live), not a drawing (growth tick 46)
const CALL_NOTES = /^(?:take|make)\s+notes\s+(?:on|of|from|during|in)\s+(?:this|my|our|the)\s+(?:next\s+)?(?:zoom|(?:(?:google\s+)?meet|teams|video)\s+(?:call|meeting)|call|meeting)\b/i
const ZOOM_NOTES = /^(?:take|make)\s+notes\s+(?:on|of|from|during|in)\s+(?:this|my|our|the)\s+(?:next\s+)?zoom\b/i
const OPENING = /^(?:(?:hey|ok|okay|so|now|and|then)[,\s]+)*(?:(?:please|pls|kindly)\s+)?(?:(?:can|could|would|will)\s+(?:you|we|i)\s+(?:please\s+)?|i(?:'|’)?d\s+like\s+(?:you\s+)?to\s+|i\s+(?:want|need)\s+(?:you\s+)?to\s+|let(?:'|’)?s\s+|go\s+ahead\s+and\s+|help\s+me\s+)?(?:please\s+)?/i

const ROLE_WORDS = Object.freeze({ edit: 'edit', editor: 'edit', edits: 'edit', editing: 'edit', comment: 'comment', commenter: 'comment', comments: 'comment', commenting: 'comment', view: 'view', viewer: 'view', read: 'view', 'read-only': 'view', readonly: 'view', viewing: 'view' })
/** "as editor", "who can comment", "view only" → edit | comment | view, or null when the words name none. */
export function roleOf(text) {
  const words = String(text ?? '').toLowerCase()
  const named = words.match(/\b(?:as\s+(?:an?\s+)?|to\s+|can\s+|with\s+|for\s+)(editor|edit|commenter|comment|viewer|view|read-only|readonly|read)\b/)
    || words.match(/\b(edit|comment|view|read-only|read)(?:\s+(?:only|access|rights|link))\b/)
    || words.match(/\b(editor|commenter|viewer)s?\b/)
  return named ? ROLE_WORDS[named[1]] || null : null
}

/** The message as the rows read it: one line, its polite opening and closing taken off. */
export function plainWords(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(OPENING, '')
    .replace(/\s*(?:please|thanks|thank you|now|for me)?[.!?\s]*$/i, '')
    .trim()
}

const ROOM_KINDS = Object.freeze([
  ['pulse', /\b(?:pace|pulse|too (?:fast|slow)|speed)\b/i],
  ['rating', /\b(?:rate|rating|1 ?(?:to|-) ?5|out of (?:5|five)|scale)\b/i],
])
/** "ask the room: are we ready?" → { question, kind }: a poll unless the words say a rating or a pace check. */
export function roomQuestionOf(text) {
  const words = String(text ?? '')
  const after = words.match(/\b(?:ask|poll|survey)\s+(?:the\s+)?(?:room|audience|everyone|people|class)\b\s*(?:[:,-]|whether|if|to)?\s*(.*)$/i)
  const said = (after?.[1] || '').trim().replace(/^["“']|["”']$/g, '').slice(0, 280)
  const question = said ? said[0].toUpperCase() + said.slice(1) : ''
  const kind = (ROOM_KINDS.find(([, re]) => re.test(words)) || ['poll'])[0]
  return { question, kind }
}

// The step a request names, as the presenter's bar counts it (0 is the opening), or null.
const step = (text) => {
  const named = String(text ?? '').match(/\b(?:slide|step)\s+(\d{1,3})\b/i)
  return named ? Number(named[1]) : null
}

// The style a request names, as a card's params carry it (presentation-style-words.mjs).
const styleParams = (asked) => ({ ...(asked?.style && { style: asked.style }), ...(asked?.near && { near: asked.near }), ...(asked?.unknown && { unknown: asked.unknown }) })

export const SHARE_PRESENT_ROWS = Object.freeze([
  // ── Share ───────────────────────────────────────────────────────────────────────────────────────────────
  {
    intent: 'share.email',
    patterns: [/^(?:share|invite|send|email|e-mail|mail)\b.*@/i, /^(?:add|give|grant)\s+\S+@\S+/i],
    actionId: 'invites.email',
    card: 'share',
    personOnly: false,
    mcpTool: 'invite_by_email',
    read: (text) => ({ email: (String(text).match(EMAIL) || [''])[0].toLowerCase(), role: roleOf(text) || 'view' }),
  },
  // the link for anyone, before the invitation link's words ("turn off the link" shows both)
  ...LINK_ROWS,
  {
    intent: 'share.viewLink',
    patterns: [/^(?:make|create|get|give me|turn on|set up)\s+(?:an?|the)?\s*(?:view(?:-only)?|read(?:-only)?|edit(?:ing)?|comment(?:ing)?|share|sharing|invite|invitation)\s+link\b/i,
      /^(?:make|create|get)\s+(?:an?|the)?\s*link\s+(?:people|anyone|they)\s+can\s+(?:view|edit|comment)/i,
      /^(?:i\s+(?:want|need)|(?:get|give|send)\s+me)\s+(?:an?|the)\s*(?:view(?:-only)?|read(?:-only)?|edit(?:ing)?|comment(?:ing)?|share|sharing|invite|invitation)\s+link\b/i],
    actionId: 'slates.issueInvite',
    card: 'share',
    mcpTool: 'create_slate_invite',
    read: (text) => ({ role: roleOf(text) || (/\bedit/i.test(text) ? 'edit' : /\bcomment/i.test(text) ? 'comment' : 'view') }),
  },
  {
    intent: 'share.copyLink',
    patterns: [/^(?:copy|grab|get|give me)\s+(?:the|a|this)?\s*(?:slate(?:'s)?\s+)?(?:link|url|address)\b/i, /^(?:what(?:'s| is)\s+the\s+link)\b/i],
    actionId: 'slates.issueInvite',
    card: 'share',
    mcpTool: 'create_slate_invite',
    read: (text) => ({ role: roleOf(text) || 'view', copy: true }),
  },
  {
    intent: 'share.invite',
    patterns: [/^(?:invite|add)\s+(?:people|someone|others|teammates|my team|collaborators|a collaborator)\b/i,
      /^invite\s+(?:(?:the|our|my)\s+(?:whole\s+|entire\s+|rest of the\s+)?(?:team|group|others|class|colleagues|co-?workers|teammates|family)|everyone|everybody|a\s+(?:teammate|colleague|friend))(?:\s+(?:to|on|onto|in)\s+(?:this|the|my|our)\s+(?:slate|board|canvas|page|design))?(?:\s+to\s+(?:view|see|look|edit|comment|help))?[.!\s]*$/i,
      /^share\s+(?:this|the|my)?\s*(?:slate|board|canvas|it)?$/i, /^share\s+(?:it\s+|this\s+)?with\s+(?:my\s+|the\s+|our\s+)?(?:team|everyone|everybody|people|others|colleagues|co-?workers)\b/i,
      /^open\s+(?:the\s+)?(?:share|sharing)\s*(?:settings|dialog|options|panel)?$/i, /^share\s+(?:this|the|my|it)\b(?!.*\bdiagram)/i, /^(?:open\s+)?(?:share|sharing)(?:\s+(?:settings|dialog|options))?$/i],
    actionId: 'slates.issueInvite',
    card: 'share',
    mcpTool: 'create_slate_invite',
    read: (text) => ({ role: roleOf(text) || 'view' }),
  },
  {
    intent: 'share.protect',
    patterns: [/^(?:add|put|set)\s+(?:an?\s+)?(?:password|passcode|end date|expiry|expiration)\s+(?:on|to|for)\s+(?:the|this|my)?\s*link\b/i, /^(?:password[- ]protect|protect)\s+(?:the|this|my)?\s*link\b/i, /^make\s+the\s+link\s+expire\b/i],
    actionId: 'invites.protect',
    card: 'share',
    mcpTool: 'protect_slate_invite',
    read: (text) => ({ expires: /\b(?:expire|expiry|expiration|end date)\b/i.test(text) }),
  },
  {
    intent: 'share.private',
    patterns: [/^(?:make|set|turn)\s+(?:it|this|the slate|this slate|the board)?\s*(?:back\s+)?(?:to\s+)?private\b/i, /^(?:stop sharing|unshare)\b/i],
    actionId: 'slates.revokeInvite',
    card: 'share',
    // anyone holding the link loses the slate: said first
    confirm: true,
    mcpTool: 'revoke_slate_invite',
  },
  {
    intent: 'share.public',
    patterns: [/^(?:make|set|turn)\s+(?:it|this|the slate|this slate|the board)?\s*(?:to\s+)?public\b/i, /^publish\s+(?:it|this|the slate)\s+(?:to everyone|publicly|on the web)\b/i],
    actionId: 'client.makePublic',
    card: 'share',
    confirm: true,
    personOnly: true,
    personOnlyReason: 'A public slate is open to anyone on the web. Only the owner makes one, with a click in Share (or this card); no token may, so an agent hands the person the Share link.',
    mcpTool: 'get_slate',
  },
  {
    intent: 'share.revoke',
    patterns: [/^(?:revoke|withdraw|turn off|disable|kill|cancel|remove|delete)\s+(?:the|this|that|my|our)?\s*(?:share\s+|sharing\s+|invite\s+|invitation\s+|view\s+|edit\s+)?link\b/i],
    actionId: 'slates.revokeInvite',
    card: 'share',
    confirm: true,
    mcpTool: 'revoke_slate_invite',
  },
  // ── Present ─────────────────────────────────────────────────────────────────────────────────────────────
  {
    intent: 'present.gamma',
    patterns: [/^(?:make|create|build|turn (?:this|it) into|(?:export|send|save) (?:this |it )?(?:to|as))\s+(?:an?\s+)?gamma\b/i, /\bgamma\s+(?:deck|version|presentation)\b/i],
    actionId: 'places.run',
    card: 'place',
    mcpTool: 'run_place_action',
    needs: 'places',
    read: () => ({ place: 'present.menu', want: 'gamma' }),
  },
  {
    intent: 'present.slides',
    patterns: [/^(?:make|create|build|turn (?:this|it) into|(?:export|send|save) (?:this |it )?(?:to|as))\s+(?:a\s+)?(?:google\s+slides?|slides? in google)\b/i, /\bgoogle slides?\s+(?:deck|version)\b/i],
    actionId: 'places.run',
    card: 'place',
    mcpTool: 'run_place_action',
    needs: 'places',
    read: () => ({ place: 'present.menu', want: 'slides' }),
  },
  {
    // 3D (docs/3d.md): before every other present row, which would take "show step 3 in 3D" or "make a 3D presentation"
    intent: 'present.lift',
    patterns: [/\S/], // any words: the reader decides
    // what says something of the talk too goes on to the agent
    // (leading: this chat leads a presentation right now, so "closer" and "warmer" are about the step everyone sees; Undo is the chat's own)
    reader: (words, { leading = false, ...here }) => { const ask = liftAsk(words, { ...here, presenting: leading }); return !ask || ask.more || ask.want === 'undo' ? null : leading ? pointedAt(ask) : ask },
    actionId: 'presentations.setLift',
    card: 'present',
    mcpTool: 'lift_presentation_steps',
    needs: 'solids',
  },
  {
    // Music and transition sounds (docs/presentation-sound.md). The words about the mood go through readWish on the server too.
    intent: 'present.sound',
    patterns: [/\S/], // any words: the reader decides
    reader: (text, { afterSound }) => soundAsk(text, null, { after: afterSound }),
    actionId: 'presentations.setSound',
    card: 'present',
    mcpTool: 'set_presentation_sound',
    needs: 'sound',
  },
  {
    intent: 'present.create',
    // (an order to make a new one, which starts it at once — see NEW_PRESENTATION: never a change to the one there is, a
    // thing of one, a place or a time, and never "the/my/this …", a question or a "don't …")
    patterns: [NEW_PRESENTATION],
    actionId: 'presentations.create',
    card: 'present',
    mcpTool: 'create_presentation',
    // text: the words without the style they name (matchSharePresent), unless those may be the topic's own; the style
    // travels by itself
    read: (text, _original, asked) => {
      const about = String(text).match(/\b(?:about|on|focus(?:ing)? on|for)\s+(.{3,200})$/i)
      const brief = about ? about[1].trim() : asked?.unknown ? `in ${/^[aeiou]/i.test(asked.unknown) ? 'an' : 'a'} ${asked.unknown} style` : ''
      // ("make a presentation with photos about foxes": the wish goes along, as only a presentation asked to have pictures gets any.)
      // Other words that speak of pictures go along whole ("make a presentation, please fetch some photos"), never cut: the server
      // reads them by the whole rule (server/methods/deck-pictures-asked.mjs).
      const whole = String(text).trim(), pictured = NAMES_PICTURES.test(brief) ? '' : withPictures(whole)
      const said = pictured ? [brief, brief ? 'with pictures' : pictured].filter(Boolean).join(', ') : !NAMES_PICTURES.test(brief) && NAMES_PICTURES.test(whole) ? whole : brief
      return { ...(said && { brief: said }), ...styleParams(asked) }
    },
  },
  {
    intent: 'present.everyone',
    patterns: [/^(?:present|start presenting|share my screen)\s+(?:this\s+|it\s+)?(?:live\s+)?to\s+(?:everyone|everybody|all|the room|the team|people)(?:\s+here)?\b/i, /^present\s+live\b/i],
    actionId: 'presentations.live.start',
    card: 'present',
    mcpTool: 'start_live_presentation',
  },
  {
    intent: 'present.next',
    patterns: [/^(?:next|forward)(?:\s+(?:slide|step))?$/i, /^(?:go\s+to\s+(?:the\s+)?)?next\s+(?:slide|step)\b/i, /^(?:go\s+(?:to|back to)|jump to|show)\s+(?:slide|step)\s+\d{1,3}\b/i, /^(?:previous|back|prev)(?:\s+(?:slide|step))?$/i],
    actionId: 'presentations.live.move',
    card: 'present',
    mcpTool: 'move_live_presentation',
    read: (text) => ({ step: step(text), back: /^(?:previous|back|prev)\b/i.test(text) }),
  },
  {
    intent: 'present.end',
    patterns: [/^(?:end|stop|finish|close|exit)\s+(?:the\s+|my\s+|this\s+)?(?:live\s+)?(?:presentation|presenting|slide ?show|deck)\b/i, /^stop presenting\b/i],
    actionId: 'presentations.live.end',
    card: 'present',
    mcpTool: 'end_live_presentation',
  },
  {
    intent: 'present.here',
    patterns: [/^(?:present|start presenting|start the presentation|play the presentation|present (?:this|it|the slate)(?: here| on this screen)?)$/i, /^present\s+(?:it|this)\s+on\s+(?:this|my)\s+screen\b/i],
    actionId: 'client.presentHere',
    card: 'present',
    personOnly: true,
    personOnlyReason: 'Present on this screen is the person\'s own screen going full screen; an agent hands over the presentation\'s link (create_presentation answers it), which opens and plays it.',
    mcpTool: 'create_presentation',
  },
  // ── Join by phone (rooms) ───────────────────────────────────────────────────────────────────────────────
  {
    intent: 'rooms.ask',
    patterns: [/^(?:ask|poll|survey)\s+(?:the\s+)?(?:room|audience|everyone|class)\b/i, /^(?:run|start|do)\s+a\s+(?:quick\s+)?(?:poll|pulse check|pace check|rating)\b/i],
    actionId: 'rooms.ask',
    card: 'roomAsk',
    needs: 'rooms',
    mcpTool: 'ask_the_room',
    read: (_words, original) => roomQuestionOf(original),
  },
  {
    intent: 'rooms.results',
    patterns: [/^(?:show|reveal|see|read)\s+(?:me\s+)?(?:the\s+)?(?:room(?:'s)?\s+|poll\s+|audience\s+)?(?:results|answers|votes|responses)\b/i],
    actionId: 'rooms.results',
    card: 'roomAsk',
    needs: 'rooms',
    mcpTool: 'get_room_results',
  },
  {
    intent: 'rooms.end',
    patterns: [/^(?:end|close|stop|shut)\s+(?:the\s+)?(?:room|join by phone|phone room)\b/i],
    actionId: 'rooms.end',
    card: 'room',
    needs: 'rooms',
    confirm: true,
    mcpTool: 'end_room',
  },
  {
    // A new code for the room (the Present mode room badge's New code): the old code and QR stop working at once.
    intent: 'rooms.rotateCode',
    patterns: [/^(?:make|get|give me|create|generate)\s+(?:me\s+|us\s+)?(?:a\s+)?(?:new|fresh)\s+(?:room|join|phone)\s+code\b/i,
      /^(?:a\s+)?(?:new|fresh)\s+(?:room|join|phone)\s+code\b/i,
      /^(?:change|rotate|reset|refresh|replace|regenerate)\s+(?:the\s+)?(?:room(?:'s)?|join|phone)\s+code\b/i,
      /^(?:(?:make|get|give me)\s+)?(?:a\s+)?new\s+code\s+for\s+(?:the\s+)?(?:room|join by phone|phones)\b/i],
    actionId: 'rooms.rotateCode',
    card: 'room',
    needs: 'rooms',
    mcpTool: 'rotate_room_code',
  },
  {
    intent: 'rooms.open',
    patterns: [/\b(?:join|answer|vote)\s+(?:by|from|on|with)\s+(?:their\s+|your\s+|a\s+)?phones?\b/i, /^(?:open|start)\s+(?:a\s+)?(?:room|join by phone)\b/i, /^(?:show|put up)\s+(?:a|the)\s+(?:qr|join)\s*(?:code|card)?\b/i],
    actionId: 'rooms.open',
    card: 'room',
    needs: 'rooms',
    mcpTool: 'open_room',
  },
  // ── Slatebox Live (the call agent) ──────────────────────────────────────────────────────────────────────
  {
    intent: 'live.zoom',
    patterns: [/\b(?:invite|add|bring)\s+(?:slatebox|the agent|you)\s+(?:in)?to\s+(?:my|our|the|a)\s+zoom\b/i, /^(?:join|listen to|listen in on|sit in on)\s+(?:my|our|the)\s+(?:next\s+)?zoom\b/i, ZOOM_NOTES],
    actionId: 'live.zoom.prepare',
    card: 'live',
    needs: 'live',
    personOnly: true,
    personOnlyReason: 'Listening to a Zoom meeting starts inside Zoom on the person\'s click (Zoom shares the audio only then); an agent hands over the Live link (live_start_link).',
    mcpTool: 'live_start_link',
    read: () => ({ source: 'zoom' }),
  },
  {
    intent: 'live.start',
    patterns: [/^(?:start|turn on|open)\s+(?:slatebox\s+)?live\b/i, /^(?:start\s+)?listen(?:ing)?\s+(?:to|in on)\s+(?:this|my|our|the)\s+(?:(?:google\s+)?meet\s+|teams\s+|video\s+)?(?:call|meeting)\b/i, /^(?:take notes|build the slate)\s+(?:from|during)\s+(?:this|my|our|the)\s+(?:call|meeting)\b/i,
      // growth tick 46: more of the ways people ask for it ("join my meeting" names their own call: "join the call" stays the huddle)
      CALL_NOTES, /^(?:join|sit in on)\s+(?:my|our)\s+(?:next\s+)?(?:(?:google\s+)?meet\s+|teams\s+|video\s+)?(?:call|meeting)\b/i,
      /^transcribe\s+(?:this|my|our|the)\s+(?:call|meeting)\b/i, /^turn\s+(?:this|my|our|the)\s+(?:call|meeting)\s+into\s+(?:a|the|this)\s+slate\b/i],
    actionId: 'live.open',
    card: 'live',
    needs: 'live',
    personOnly: true,
    personOnlyReason: 'Listening uses the person\'s microphone or call audio and needs them to tell the room first; only their click starts it. An agent hands over the Live link (live_start_link).',
    mcpTool: 'live_start_link',
    read: () => ({ source: 'dock' }),
  },
  // ── Huddle (a Daily call on the slate) ──────────────────────────────────────────────────────────────────
  {
    intent: 'huddle.start',
    patterns: [/^(?:start|open|begin|join|hop on|jump on|have)\s+(?:a\s+|the\s+)?(?:quick\s+)?(?:huddle|call|video call|voice call|audio call|video chat)\b/i, /^(?:huddle|call)\s+(?:up|now)\b/i],
    actionId: 'huddle.link',
    card: 'huddle',
    mcpTool: 'get_huddle_link',
    read: (text) => ({ mode: /\bvideo\b/i.test(text) ? 'video' : 'voice' }),
  },
])

const LIFT_BRIEFS = Object.freeze({ on: 'Present it in 3D.', calm: 'Present it in calm 3D.' })
const DECK_IN_3D = /\b(?:3[- ]?d|three[- ]?d)\s+(?=(?:presentation|deck|slide ?show|slides)\b)|,?\s+in\s+3[- ]?d[.!?\s]*$/gi

// Rows with a reader of their own are read first: their words hold another row's.
const ORDERED = [...SHARE_PRESENT_ROWS].sort((a, b) => Boolean(b.reader) - Boolean(a.reader))

/**
 * Whether "step 3" is a note on this slate: "make step 3 warmer" is about the talk only once this conversation has been
 * about one (session.talk), and only if no note is called that. texts: the notes' (slateNoteTexts), or null: not known.
 * → (3) → boolean, or null
 */
export const stepNotes = (session, texts) => (session?.talk && texts ? (n) => texts.some((text) => new RegExp(String.raw`\b(?:step|slide)\s*#?${Number(n)}\b`, 'i').test(text)) : null)

/**
 * The share/present row these words ask for, or null (the message goes on to the next route, the drawing last).
 * here: { rooms, live, places, solids, sound, afterSound, links, stepIsNote, leading } — what this server and page have on; a row that needs one that is off is not
 * matched, so the words go on as before.
 * → { intent, row, params } | null
 */
export function matchSharePresent(text, here = {}) {
  const words = plainWords(text)
  if (!words || words.length > 400) return null
  // "make a presentation in the sketch style": the style's words are read first and taken out, so its name is never read
  // as a drawing to make, or left behind
  const asked = styleAsked(words)
  const plain = asked ? plainWords(asked.rest) : words
  const create = SHARE_PRESENT_ROWS.find((row) => row.intent === 'present.create')
  // "a neon presentation about tides in 3D": one to make, in that style and in 3D, which the brief says (lift-ask.mjs)
  const lift = asked && here.solids ? liftAsk(plain) : null
  const in3D = lift && !lift.which && LIFT_BRIEFS[lift.want]
  const toMake = in3D ? plain.replace(DECK_IN_3D, '') : plain
  if (asked && !DRAWING.test(toMake) && create.patterns.some((re) => re.test(toMake))) {
    const params = create.read(asked.whole ? words : toMake, words, asked)
    return { intent: create.intent, row: create, params: { ...params, ...(in3D && { brief: [params.brief, in3D].filter(Boolean).join('. ') }) } }
  }
  // "draw a sharing diagram", "map how we present": a drawing about these things
  const drawing = DRAWING.test(words) && !CALL_NOTES.test(words)
  for (const row of ORDERED) {
    if (drawing && !row.named) continue
    if (row.needs === 'solids' && !here.solids) continue
    if (row.needs === 'sound' && !here.sound) continue
    if (row.needs === 'links' && !here.links) continue
    if (row.needs === 'rooms' && !here.rooms) continue
    if (row.needs === 'live' && !here.live) continue
    if (row.needs === 'places' && here.places === false) continue
    if (!row.patterns.some((re) => re.test(words))) continue
    // "end the presentation in 3D", "show step 3 in calmer 3D": about how it is shown, never the end of a live talk or a move in it
    if (here.solids && ['present.end', 'present.next'].includes(row.intent) && saysHow(words)) continue
    if (row.reader) {
      const ask = row.reader(words, { afterSound: here.afterSound === true, stepIsNote: here.stepIsNote, leading: Boolean(here.leading) })
      if (ask) return { intent: row.intent, row, params: { ask, text: String(text).replace(/\s+/g, ' ').trim() } }
      continue
    }
    const params = row.read ? row.read(words, String(text).replace(/\s+/g, ' ').trim()) : {}
    // an email share with no address in it is the plain invite card
    if (row.intent === 'share.email' && !params.email) continue
    return { intent: row.intent, row, params }
  }
  return null
}

export default SHARE_PRESENT_ROWS
