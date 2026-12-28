// The links to a slate, for a person and their agent: every one that works now and who can open it (links.get), one
// address anyone can open without an account (links.share), all of a person's (links.list), and turning one off
// (links.turnOff). links.copy is the visitor's own copy of what a shared link shows. The record, its rules and its files
// are server/shared-links; the shape of the answer is shared-links/handover.mjs.
//
// Private stays private: links.share waits for the person's yes on every agent door (confirm, exec/gate.mjs), with the
// words of what they agree to, and the yes names the slate's revision, its presentation and every choice (peek.edit): a
// slate that changed in between asks again. Who may share, and the class and school rules, are the core's, asked before
// anything is held. The person's own click in Slatebox is their yes.
import { defineAction, holdsScope } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlateForCaller } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { playedDeckOf } from './presentations.mjs'
import { copyDocument } from './slate-copy.mjs'
import { FORMS, LINK_WORDS, MAX_LISTED, UNPUBLISHED_WORDS, unpublishWords } from '../shared-links/core.mjs'
import { ALWAYS, ANYONE, PEOPLE, UNTIL_OFF, linkSummary, linksFor, sharedUrl } from '../shared-links/handover.mjs'
import { deckKeyOf, shownRevision } from '../shared-links/versions.mjs'

const toolset = 'safety'
const DECK = /^p_[A-Za-z0-9]{1,64}$/

const summaryOutput = {
  type: ['object', 'null'],
  description: 'The link anyone can open, for whoever may share the slate; null when there is none.',
  properties: {
    linkId: { type: 'string' },
    version: { type: 'integer', minimum: 1, description: 'Which time it was shared: one more each time it is brought up to date.' },
    forms: { type: 'array', items: { type: 'string', enum: [...FORMS] } },
    copy: { type: 'boolean', description: 'Whether people may make their own copy.' },
    in3d: { type: 'boolean' },
    endsAt: { type: ['string', 'null'], description: 'When it ends by itself, or null.' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
    madeBy: { type: 'object', properties: { kind: { type: 'string', enum: ['person', 'agent'] }, name: { type: ['string', 'null'] } } },
    opens: { type: 'integer', minimum: 0, description: 'How many times people opened it: a total, never who.' },
    outdated: { type: 'boolean', description: 'The slate or its presentation changed since; share it again to bring the link up to date.' },
    leftOut: { type: 'array', items: { type: 'string' }, description: 'What the files drawn on the server leave out, when they leave something out.' },
    paused: { type: 'boolean', description: 'It opens for nobody now: a board on the slate hides a note that it shows, or asks about cards that it shows. Sharing again opens it, without the note or the answers.' },
  },
  required: ['linkId', 'forms', 'copy', 'endsAt', 'opens', 'outdated'],
}

const linksOutput = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    name: { type: 'string' },
    links: {
      type: 'array',
      description: 'Every link that works, in the order to hand them over.',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['view', 'file', 'present', 'edit', 'invite'] },
          format: { type: 'string', enum: ['png', 'svg', 'pdf', 'pptx'], description: 'file: its format.' },
          label: { type: 'string' },
          url: { type: 'string', format: 'uri' },
          src: { type: 'string', format: 'uri', description: 'file: the address that shows the picture, to put in a page or a chat.' },
          access: { type: 'string', enum: [ANYONE, PEOPLE], description: 'Who it opens for: anyone with the link, or the people on the slate, signed in.' },
          lasts: { type: 'string', enum: [UNTIL_OFF, ALWAYS] },
          endsAt: { type: 'string' },
          outdated: { type: 'boolean' },
        },
        required: ['kind', 'label', 'url', 'access', 'lasts'],
      },
    },
    say: { type: 'string', description: 'The links as one ready sentence, in Markdown.' },
    canShare: { type: 'boolean', description: 'Whether this person may make a link that anyone can open.' },
    link: summaryOutput,
  },
  required: ['shareId', 'name', 'links', 'say', 'canShare', 'link'],
}

const nameOf = (slate) => String(slate?.options?.name || '').trim() || 'Untitled slate'
const hasForm = (row, forms) => forms.some((form) => row.forms.includes(form))

/** The presentation this person would play and share with the slate, or null when there is none. */
export async function deckToShare(deps, shareId, principal, slate) {
  try {
    return await playedDeckOf(deps, shareId, principal, slate, { withSteps: true })
  } catch (error) {
    if (error?.status === 404) return null
    throw error
  }
}

/** Everything links.get says of a slate the caller may read; links.share answers with it too. */
export async function linksOf(principal, slate, { deps }) {
  const core = deps.sharedLinks
  const { shareId } = slate
  const canShare = core.on() && !(await core.refusal(principal, slate))
  // the link and the invite are for whoever may hand them on
  const row = (await core.mayShare(principal, slate)) ? await core.linkOf(slate._id) : null
  const { state } = row ? await core.open(row._id) : {}
  const paused = state === 'paused', link = paused || state === 'on' ? row : null
  const own = (await deps.latestPresentation?.(shareId, principal.userId, { withSteps: true })) || null
  const published = (await deps.publishedPresentation?.(shareId, { withSteps: true })) || null
  let outdated = false
  if (paused) outdated = true
  else if (link) {
    const deck = hasForm(link, ['present', 'pptx']) ? await deckToShare(deps, shareId, principal, slate) : null
    outdated = (link.revision ?? 0) !== shownRevision(slate) || (link.deckKey !== null && link.deckKey !== deckKeyOf(deck))
  }
  const invite = canShare && (principal.kind === 'person' || holdsScope(principal, 'slates:share')) ? await deps.inviteOf?.(slate) : null
  const made = link ? await core.notMade(link) : {}
  const answer = linksFor({
    origin: deps.appOrigin(),
    slate: { shareId, name: nameOf(slate), isPublic: slate.options?.isPublic === true },
    link, ...made, outdated, paused, hasDeck: Boolean(own), published: Boolean(published), canShare,
    invite: invite && !invite.protected ? { url: invite.url } : null,
  })
  return { ...answer, canShare, link: link ? linkSummary(link, { outdated, paused, leftOut: made.leftOut }) : null }
}

const loadOwn = loadSlateForCaller(false)
const chosen = ({ forms, copy, in3d, endsAt }) => ({ forms, copy, in3d, endsAt })

const get = defineAction({
  id: 'links.get',
  title: "A slate's links",
  description:
    "Every link to a slate that still works: the page, picture files, PowerPoint and presentation anyone can open when its owner shared it, and the ones for the people on it (edit, present, download). Each says who can open it and how long it lasts, and say is the same as one ready sentence to hand over. It changes nothing; links.share makes the link anyone can open.",
  toolset,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  heldTool: true,
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/links', operationId: 'getSlateLinks' } },
  tool: { name: 'get_slate_links', title: "Get a slate's links", description: 'Every link to a slate that still works, who can open each one, and one ready sentence to give the person.' },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: linksOutput,
  load: loadOwn,
  handler: (principal, _input, { deps, resource }) => linksOf(principal, resource, { deps }),
})

const share = defineAction({
  id: 'links.share',
  title: 'Share with a link',
  description:
    "Make one lasting link to a slate that anyone can open without an account, or bring the link it has up to date: a page, PNG, SVG, PDF, and with a presentation, Present and PowerPoint. It shows the slate as it is at that moment; share again after a change. Leave forms out for all of them (or to keep an existing link's). copy lets people make their own copy; endsAt ends it by itself. For the slate's owner, or an owner or manager of its project. Always held for the person to agree, and asked again if the slate changed since. It works until it is turned off (links.turnOff). Speaker notes are never in it. A link an agent makes or updates has none of people's own photos; one the person makes or updates in Slatebox can show them in its picture.",
  toolset,
  kind: 'write',
  scope: 'slates:share',
  principals: ['person', 'agent'],
  heldTool: true,
  confirm: true,
  destructive: true,
  openWorld: true,
  idempotency: 'required',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/shared-link', operationId: 'shareSlateLink' } },
  tool: { name: 'share_slate_link', title: 'Share a slate with a link', description: 'Use this when the person asks for a link that anyone can open. It is held for the person to agree first. Works until it is turned off.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      forms: { type: 'array', items: { type: 'string', enum: [...FORMS] }, minItems: 1, maxItems: FORMS.length, description: 'What the link opens: view (always there), png, svg, pdf, present and pptx (both need a presentation). Left out: all of them, or what the link has now.' },
      copy: { type: 'boolean', description: 'Let people make their own copy of what the link shows. Never against the owner\'s own setting. Left out: off, unless the slate is public with copying on.' },
      in3d: { type: 'boolean', description: 'Open in 3D, where this server has it.' },
      endsAt: { type: ['string', 'null'], maxLength: 40, description: 'When the link ends by itself (ISO date and time), or null for no end.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: linksOutput,
  failure: { code: 'link_failed', message: 'The link could not be made. Try again.' },
  // refused at once, never after the person agreed: a class or school rule, somebody else's slate, no presentation
  async precheck(principal, input, { deps }) {
    if (typeof input.shareId !== 'string') return
    const slate = await loadOwn(principal, input, { deps })
    await deps.sharedLinks.ask(principal, slate, chosen(input))
  },
  load: loadOwn,
  async peek(principal, input, { deps, resource }) {
    return { ...(await deps.sharedLinks.ask(principal, resource, chosen(input))), removes: 0 }
  },
  async handler(principal, input, { deps, resource }) {
    await deps.sharedLinks.share(principal, resource, chosen(input))
    return linksOf(principal, resource, { deps })
  },
})

/** What turning this off would do: { edit, say }, or the refusal (one that is not there, or not theirs, reads the same). */
async function wouldEnd(principal, linkId, deps) {
  if (DECK.test(linkId)) {
    const id = linkId.slice(2)
    return { edit: linkId, say: unpublishWords(await deps.publishedDeck(principal, id)) }
  }
  const { linkId: edit, say } = await deps.sharedLinks.planOff(principal, await deps.sharedLinks.idFor(linkId))
  return { edit, say }
}

const turnOff = defineAction({
  id: 'links.turnOff',
  title: 'Turn off a link',
  description:
    "End a shared link in every form at once: the page, its files and the presentation, for everyone who has it. linkId is the link's id (links.list, links.get), the slate's shareId, or a published presentation's id from links.list, which is taken down. The slate itself stays. Sharing again makes a new address.",
  toolset,
  kind: 'write',
  scope: 'slates:share',
  principals: ['person', 'agent'],
  heldTool: true,
  destructive: true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/shared-links/{linkId}', operationId: 'turnOffSharedLink' } },
  successStatus: 200,
  tool: { name: 'turn_off_slate_link', title: 'Turn off a shared link', description: 'End a shared link in every form at once, for everyone who has it. The slate stays. It is held for the person to agree first.' },
  input: {
    type: 'object',
    properties: { linkId: { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_-]+$', description: "The link's id (links.get says it), the slate's shareId, or the id a published presentation is listed with (p_…)." } },
    required: ['linkId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { off: { type: 'boolean' }, linkId: { type: 'string' }, shareId: { type: 'string' }, say: { type: 'string', description: 'What the person is told: the link is off.' } }, required: ['off', 'linkId', 'say'] },
  failure: { code: 'link_failed', message: 'The link could not be turned off. Try again.' },
  // a link that is not theirs, or not on, is refused at once: the person is never asked to agree to it
  async precheck(principal, { linkId }, { deps }) {
    if (typeof linkId === 'string') await wouldEnd(principal, linkId, deps)
  },
  // the yes names the link and says what stops; it covers that link alone (a slate's share id may name a newer one by then)
  peek: async (principal, { linkId }, { deps }) => ({ ...(await wouldEnd(principal, linkId, deps)), removes: 1 }),
  async handler(principal, { linkId }, { deps }) {
    if (DECK.test(linkId)) {
      const { shareId } = await deps.unpublishDeck(principal, linkId.slice(2))
      return { off: true, linkId, shareId, say: UNPUBLISHED_WORDS }
    }
    const byId = await deps.sharedLinks.idFor(linkId)
    const done = await deps.sharedLinks.turnOff(principal, byId)
    return { off: true, ...done }
  },
})

const list = defineAction({
  id: 'links.list',
  title: 'Your shared links',
  description:
    'Every link anyone can open to your slates, and your published presentations: the slate, what it opens, who made it, when, and how many times it was opened. Turn one off with links.turnOff.',
  toolset,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  heldTool: true,
  mounts: { ddp: true, http: { method: 'GET', path: '/shared-links', operationId: 'listSharedLinks' } },
  tool: { name: 'list_shared_links', title: 'List shared links', description: 'Every link anyone can open to the person\'s slates, and their published presentations, with what each opens and how to turn it off.' },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      links: {
        type: 'array',
        maxItems: MAX_LISTED * 2,
        items: {
          type: 'object',
          properties: {
            linkId: { type: 'string', description: 'What links.turnOff takes.' },
            kind: { type: 'string', enum: ['link', 'presentation'], description: 'link: a shared link. presentation: a published presentation.' },
            shareId: { type: 'string' },
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            forms: { type: 'array', items: { type: 'string', enum: [...FORMS] } },
            copy: { type: 'boolean' },
            endsAt: { type: ['string', 'null'] },
            updatedAt: { type: ['string', 'null'] },
            madeBy: summaryOutput.properties.madeBy,
            opens: { type: ['integer', 'null'], minimum: 0 },
            outdated: { type: 'boolean' },
          },
          required: ['linkId', 'kind', 'shareId', 'name', 'url', 'forms'],
        },
      },
    },
    required: ['links'],
  },
  async handler(principal, _input, { deps }) {
    const origin = deps.appOrigin()
    const links = (await deps.sharedLinks.mine(principal)).map(({ row, slate }) => {
      const { createdAt: _made, in3d: _flat, version: _nth, ...summary } = linkSummary(row, { outdated: (row.revision ?? 0) !== shownRevision(slate) })
      return { ...summary, kind: 'link', shareId: slate.shareId, name: nameOf(slate), url: sharedUrl(origin, row._id) }
    })
    for (const deck of (await deps.publishedBy?.(principal.userId, { limit: MAX_LISTED })) || [])
      links.push({
        linkId: `p_${deck._id}`, kind: 'presentation', shareId: deck.slateShareId, name: deck.name || 'Presentation',
        url: new URL(`/present/${encodeURIComponent(deck.slateShareId)}`, origin).href, forms: ['present'],
        updatedAt: deck.updated ? new Date(deck.updated).toISOString() : null, opens: null,
      })
    return { links }
  },
})

const copy = defineAction({
  id: 'links.copy',
  title: 'Copy from a link',
  description: "Make your own private copy of what a shared link shows, where its owner allowed copies: the slate as the link shows it, never the slate as it is now.",
  toolset,
  kind: 'write',
  scope: null,
  principals: ['person', 'guest'],
  idempotency: 'optional',
  mounts: { ddp: true },
  input: { type: 'object', properties: { linkId: { type: 'string', minLength: 1, maxLength: 80 } }, required: ['linkId'], additionalProperties: false },
  output: { type: 'object', properties: { shareId: { type: 'string' }, revision: { type: 'integer', minimum: 1 } }, required: ['shareId', 'revision'] },
  async load(_principal, { linkId }, { deps }) {
    const opened = await deps.sharedLinks.open(linkId)
    if (opened.state !== 'on') throw problem(opened.state === 'off' || opened.state === 'ended' ? 410 : 404, `link_${opened.state}`, LINK_WORDS[opened.state])
    if (!deps.sharedLinks.copyOf(opened)) throw problem(403, 'copy_off', 'The owner of this slate turned off copying.')
    const version = await deps.sharedLinks.versionOf(opened.link, { name: 1, slate: 1, deck: 1 })
    if (!version) throw problem(503, 'unavailable', 'This link is being updated. Try again in a moment.')
    return { link: opened.link, version }
  },
  async handler(principal, _input, { deps, now, resource: { link, version } }) {
    const user = await deps.loadUser(principal.userId)
    if (!user) throw problem(404, 'not_found', LINK_WORDS.unavailable)
    const shareId = await deps.generateShareId()
    const source = JSON.parse(version.slate)
    delete source.options?.pieces // (which pages are one piece is said for whoever plays the link: the copy's own notes say it)
    const row = copyDocument(source, { id: deps.newId(), shareId, user, now: now(), name: version.name })
    // a copy of a class slate says so, however it was come by (slate-copy.mjs)
    Object.assign(row, await deps.classCopyMark?.({ slateId: link.slateId }))
    const made = await deps.saveCore.create({ row, actor: principal, source: 'copy', classChecked: true })
    // (a quiz's presentation shows boards made for it, which are no notes of the copy: Present plans one from what is there)
    if (version.deck && !version.deck.slate && link.forms.includes('present'))
      await deps.copyPresentation({ name: version.deck.name, viewpoints: version.deck.deck.steps, style: version.deck.style, deck: version.deck.deck, showNarrative: version.deck.showNarrative }, { shareId, user, now: now() })
    return { shareId, revision: made.revision }
  },
})

export default [get, share, turnOff, list, copy]
