// Ask Slatebox's Links card: the slate's link for anyone (server/actions/links.mjs) asked for in words, one card for all
// of it: "give me a picture link", "turn that link off", "what have I shared". share-present.mjs has its rows,
// share-present-cards.mjs opens it and presses its buttons, chat-cards/share-present.jsx draws it. Nothing is shared or
// turned off as the card opens: it reads, says what a press would do, and the person's press is their yes. Pure.
//
// A card's rows: data.rows [{ id, name, url, note? }], each with the buttons whose `row` is its id.
import { LINK_CARD_WORDS as WORDS, aboutLink, addressesOf, hasDeck, opensWords, partName } from '../shared-links/link-view.mjs'

const AGAIN = String.raw`(?:\s+(?:of|for|to)\s+(?:this|it|that|(?:this|the|my|our)\s+(?:slate|board|diagram|drawing|canvas|whiteboard|map|flow ?chart|timeline|mind ?map)))?(?:\s+(?:(?:that|which)\s+)?(?:for\s+)?(?:anyone|anybody|everyone|people|my|our|the|i|we)\b.{0,60}|\s+without\s+an?\s+account)?$`
const ASK = String.raw`^(?:(?:give|get|send|show|make|create)\s+(?:me|us)\s+|(?:get|make|create|copy|share|generate)\s+|i(?:'|’)?d\s+like\s+|i\s+(?:need|want)\s+|(?:what|where)(?:'|’)?s\s+|(?:what|where)\s+is\s+)?(?:an?\s+|the\s+|this\s+|my\s+|its\s+)?`
const PLAIN = String.raw`(?:(?:direct|hosted|public|shared|shareable|lasting|slate(?:'s)?|3-?d)\s+)*`
const FORM = String.raw`(?:picture|image|png|svg|pdf|power\s*point|pptx|presentation|slide ?show|deck)`
const LINK = String.raw`(?:link|url|address)`
const re = (body) => new RegExp(body, 'i')

/** The part of a link the words name: png, svg, pdf, pptx, present, or null for the page or none. */
export function partOf(text) {
  const words = String(text ?? '').toLowerCase()
  if (/\bsvg\b/.test(words)) return 'svg'
  if (/\bpdf\b/.test(words)) return 'pdf'
  if (/\bpower\s*point\b|\bpptx\b/.test(words)) return 'pptx'
  if (/\b(?:presentation|slide ?show|deck)\b/.test(words)) return 'present'
  return /\b(?:picture|image|png)\b/.test(words) ? 'png' : null
}
const wants = (text) => ({ ...(partOf(text) && { want: partOf(text) }), ...(/\b3-?d\b/i.test(text) && { in3d: true }) })

// needs 'links': only where shared links are on. named: the words name a link, so a "diagram" in them is the slate, not one to draw.
export const LINK_ROWS = Object.freeze([
  {
    intent: 'links.turnOff',
    patterns: [/^(?:turn|switch|shut)\s+(?:the|this|that|my|our)\s+(?:[a-z]+\s+){0,2}links?\s+off$/i,
      /^(?:turn|switch|shut)\s+off\s+(?:the|this|that|my|our)?\s*(?:shared?\s+|sharing\s+)?links?(?:\s+(?:to|of|for)\s+(?:this|the|my)\s+(?:slate|board))?$/i,
      re(String.raw`^(?:(?:turn|switch|shut)\s+off|revoke|withdraw|disable|kill|cancel|remove|delete|stop|end)\s+(?:the|this|that|my|our)?\s*(?:public|shared|hosted|${FORM})\s+links?$`),
      /^(?:make|let)\s+(?:the|this|that)\s+link\s+stop(?:\s+working)?$/i, /^stop\s+(?:the|this|that)\s+link(?:\s+(?:from\s+)?working)?$/i],
    actionId: 'links.turnOff',
    card: 'links',
    needs: 'links',
    named: true,
    confirm: true,
    mcpTool: 'turn_off_slate_link',
  },
  {
    intent: 'links.list',
    patterns: [/^(?:what|which)(?:\s+(?:slates?|links?|things?|boards?|presentations?))?\s+(?:have|did|do)\s+i\s+(?:shared?|publish(?:ed)?)(?:\s+(?:so far|publicly|with (?:anyone|everyone|links?|a link)|by link))?$/i,
      /^(?:show|list|see|open)\s+(?:me\s+)?(?:all\s+)?(?:(?:of\s+)?(?:my|the|our)\s+)?(?:shared|public)\s+(?:links?|slates?|things)$/i,
      /^(?:what|which)\s+(?:of\s+my\s+)?(?:slates?|links?)\s+(?:are|is)\s+(?:shared|public|on)$/i, /^(?:what(?:'|’)?s|what\s+is)\s+shared$/i, /^(?:my\s+)?shared\s+links$/i],
    actionId: 'links.list',
    card: 'links',
    needs: 'links',
    named: true,
    mcpTool: 'list_shared_links',
  },
  {
    intent: 'links.get',
    patterns: [
      // every link there is: "give me the links", "what links does this slate have"
      /^(?:give|show|send|get)\s+(?:me\s+)?(?:all\s+)?(?:of\s+)?(?:the|its|this\s+slate(?:'|’)?s|my)?\s*links(?:\s+(?:to|for|of)\s+(?:this|the|my)\s*(?:slate|board)?)?$/i,
      /^(?:what|which)\s+links\s+(?:does\s+(?:this|the|my)\s+(?:slate|board)\s+have|are\s+there)$/i],
    actionId: 'links.get',
    card: 'links',
    needs: 'links',
    named: true,
    mcpTool: 'get_slate_links',
  },
  {
    intent: 'links.share',
    patterns: [
      // "give me a picture link", "PNG link", "I need the 3D presentation link of this diagram"
      re(`${ASK}${PLAIN}${FORM}\\s+${LINK}${AGAIN}`),
      // "a link to the PNG", "a link to this slate as a picture"
      re(`${ASK}${PLAIN}${LINK}\\s+(?:to|for|of)\\s+(?:the|a|an|this|my|its)\\s+(?:3-?d\\s+)?${FORM}${AGAIN}`),
      re(`${ASK}${PLAIN}${LINK}\\s+(?:to|for|of)\\s+(?:this|it|(?:this|the|my|our)\\s+(?:slate|board|diagram|drawing))\\s+as\\s+(?:an?\\s+)?${FORM}$`),
      // "make a public link", "a link anyone can open", "a link that works without an account"
      re(String.raw`${ASK}(?:public|shareable|hosted|lasting)\s+${LINK}${AGAIN}`),
      re(String.raw`${ASK}${LINK}\s+(?:(?:that|which)\s+)?(?:(?:anyone|anybody|everyone|people)\s+can\s+(?:open|see|use)|(?:works|opens)\s+(?:for\s+(?:anyone|everyone)|without))\b.{0,40}$`),
      re(String.raw`${ASK}${LINK}\s+for\s+(?:anyone|everyone)$`),
      /^(?:update|refresh)\s+(?:the|this|that|my)\s+(?:shared\s+|public\s+)?link$/i, /^bring\s+(?:the|this|that|my)\s+link\s+up\s+to\s+date$/i],
    actionId: 'links.share',
    card: 'links',
    needs: 'links',
    named: true,
    mcpTool: 'share_slate_link',
    read: wants,
  },
])

const share = (shareId, choices = {}) => ({ actionId: 'links.share', input: { shareId, ...choices } })
const copyButton = (row, text, name, primary = false) => ({ id: `copy:${row}`, row, label: 'Copy', primary, client: { step: 'copy', args: { text } }, said: `${name} copied.` })
const offButton = (linkId, extra = {}) => ({ id: 'off', label: WORDS.turnOff, danger: true, confirm: WORDS.sure, run: { actionId: 'links.turnOff', input: { linkId } }, ...extra })

/** The card as it opens: it reads what is on, and nothing else. base: { intent, data: { shareId } }. */
export function openLinksCard(base, params = {}) {
  const { shareId } = base.data
  const listing = base.intent === 'links.list'
  return {
    ...base, kind: 'links', title: listing ? 'What you share' : WORDS.title,
    data: { shareId, ...(params.want && { want: params.want }), ...(params.in3d && { in3d: true }) },
    autoRun: listing ? { actionId: 'links.list', input: {} } : { actionId: 'links.get', input: { shareId } },
  }
}

/** The slate's link as links.get or links.share answers it, on the card. */
export function linkState(card, answer) {
  const { shareId, want = null, in3d = false } = card.data
  const { link, canShare } = answer
  const invited = answer.links.some((row) => row.kind === 'invite')
  const next = { ...card, autoRun: null, error: null, done: false, data: { ...card.data, rows: [] }, buttons: [] }
  const withdraw = { id: 'withdraw', label: 'Withdraw invitation link', danger: true, confirm: 'Withdraw the invitation link now? People you added by name keep their access.', run: { actionId: 'slates.revokeInvite', input: { shareId } } }
  const turningOff = card.intent === 'links.turnOff'
  if (!link) {
    if (turningOff) {
      return { ...next, words: invited ? 'The link for anyone is not on. The slate has an invitation link.' : 'The link for anyone is not on.', done: !invited, buttons: invited ? [withdraw, { id: 'cancel', label: WORDS.keep }] : [] }
    }
    if (!canShare) return { ...next, done: true, words: WORDS.mayNot }
    if ((want === 'present' || want === 'pptx') && !hasDeck(answer)) return { ...next, done: true, words: 'This slate has no presentation yet. Say "make a presentation", then ask again.' }
    const forms = want ? ['view', want] : null
    return {
      ...next,
      words: `${WORDS.off}${forms ? ` It opens ${opensWords(forms)}.` : ''}`,
      buttons: [{ id: 'create', label: WORDS.create, primary: true, run: share(shareId, { ...(forms && { forms }), ...(in3d && { in3d: true }) }) }, { id: 'cancel', label: 'Not now' }],
    }
  }
  const found = addressesOf(answer)
  const missing = want && !link.forms.includes(want)
  const first = found.find((row) => row.form === want) || found[0]
  const rows = turningOff ? found.slice(0, 1) : [first, ...found.filter((row) => row !== first)]
  const add = missing && canShare && (hasDeck(answer) || !['present', 'pptx'].includes(want))
  return {
    ...next,
    data: { ...next.data, linkId: link.linkId, rows: rows.map((row) => ({ id: row.form, name: row.name, url: row.url })) },
    words: [
      turningOff ? `It opens ${opensWords(link.forms)}, for anyone who has it.` : WORDS.on,
      turningOff && invited ? 'The slate has an invitation link too.' : '',
      missing ? `It has no ${partName(want)} yet.${add ? '' : ` ${WORDS.noDeck}`}` : '',
      (link.moved || link.outdated) && !turningOff ? (link.moved ? WORDS.moved : WORDS.outdated) : '',
      `${aboutLink(link)}.`,
      ...(turningOff ? [] : link.leftOut || []),
    ].filter(Boolean).join(' '),
    buttons: [
      ...rows.map((row) => copyButton(row.form, row.url, row.form === 'view' ? 'Link' : `${row.name} link`, !turningOff && !add && row === first)),
      ...(add ? [{ id: 'add', label: `Add ${partName(want)}`, primary: true, run: share(shareId, { forms: [...link.forms, want], ...(in3d && { in3d: true }) }) }] : []),
      ...(!add && (link.moved || link.outdated) && canShare && !turningOff ? [{ id: 'update', label: WORDS.update, run: share(shareId) }] : []),
      offButton(link.linkId),
      ...(turningOff && invited ? [withdraw] : []),
    ],
  }
}

/** The most links the card names; the Shared links page has them all. */
export const MAX_ROWS = 6
/** Everything the person shares with a link (links.list), each with Copy and Turn off. */
export function listState(card, links, words = '') {
  const shown = links.slice(0, MAX_ROWS)
  const all = { id: 'all', label: 'Open Shared links', href: '/shared-links' }
  if (!links.length) return { ...card, autoRun: null, error: null, done: true, data: { ...card.data, rows: [], links: [] }, words: words || 'Nothing. Say "make a public link" on a slate to share it with anyone.', buttons: [] }
  return {
    ...card, autoRun: null, error: null, done: false,
    data: { ...card.data, links, rows: shown.map((link) => ({ id: link.linkId, name: link.name, url: link.url, note: link.kind === 'presentation' ? 'Published presentation' : aboutLink(link) })) },
    words: words || `Anyone with one of these links can open it.${links.length > shown.length ? ` The newest ${shown.length} of ${links.length}.` : ''}`,
    buttons: [
      ...shown.flatMap((link) => [
        copyButton(link.linkId, link.url, 'Link'),
        offButton(link.linkId, { id: `off:${link.linkId}`, row: link.linkId, label: 'Turn off', confirm: `Turn off the link to ${link.name}? It stops working for everyone who has it.` }),
      ]),
      all,
    ],
  }
}

/** After links.turnOff: the list without it, or the card's last words. */
export function turnedOffState(card, { linkId }) {
  const links = card.data?.links
  if (!links) return { ...card, autoRun: null, error: null, done: true, buttons: [], data: { ...card.data, rows: [] }, words: 'The link is turned off. It and its files stopped working for everyone who had it.' }
  const gone = links.find((link) => link.linkId === linkId)
  return listState(card, links.filter((link) => link !== gone), `The link${gone ? ` to ${gone.name}` : ''} is turned off.`)
}

/**
 * After the invitation link was withdrawn while the link for anyone is still on (chat-actions/run.mjs says so): never
 * "private again", and the way to turn that one off too. revoked: false when there was no invitation link at all.
 */
export function stillSharedState(card, { sharedLink, revoked, public: isPublic }) {
  return {
    ...card, autoRun: null, error: null, done: false, data: { ...card.data, rows: [], links: null },
    words: `${revoked === false ? 'This slate has no invitation link.' : isPublic ? 'The invitation link is withdrawn. The slate is still public; make it private in Share.' : 'The invitation link is withdrawn.'} Its link for anyone is still on: people who have it can open the slate as it was shared.`,
    buttons: [offButton(sharedLink.linkId), { id: 'keep', label: 'Leave it on' }],
  }
}
