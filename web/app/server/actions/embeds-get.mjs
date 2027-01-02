// embeds.get: the oEmbed endpoint (server/oembed/core.mjs). Notion, Confluence, Jira, Teams and
// any Iframely or Embedly reader ask it about a pasted link, signed out; an agent asks it for the
// code to paste a slate into a page. Both get the same answer: what anyone with the link opens,
// signed out. A link that does not embed answers 404 to a visitor, so it says nothing about a
// private slate; to a token that may open the slate it says why (403 not_embeddable).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { sameTime } from './same-time.mjs'
import { tokenLike } from './principal.mjs'
import { embedTarget } from '../oembed/core.mjs'

const text = { type: 'string' }
// 0, a negative or (over HTTP) a value that is not a whole number: no limit, as oEmbed readers expect.
const size = { type: 'integer' }

export const notFound = () => problem(404, 'not_found', 'There is no slate or presentation to embed at this link.')

export default defineAction({
  id: 'embeds.get',
  title: 'Embed code for a link',
  description:
    'oEmbed for a Slatebox link (a slate at /canvas/... or a published presentation at /present/...): an <iframe> (html) of the live, read-only slate, with its title and size. It embeds what anyone with the link opens signed out, view only: a public slate, an unlisted slate\'s view-only link or a published presentation. A private slate, or a link that lets people comment or edit, does not embed: turn on a view-only unlisted link first (slates.issueInvite with role read) and embed that link, or publish a presentation. Paste html into a page, or paste the link into Notion, Confluence or Jira and they ask this themselves. Answers without a token.',
  // Tool-only (client-render.mjs TOOL_ONLY_TOOLSETS): one call an agent makes on its own, not part of a canvas script.
  toolset: 'embeds',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent', 'visitor'],
  // oEmbed readers add their own parameters (WordPress dnt, JSONP callback, Iframely lang, theme...):
  // the spec says a provider ignores what it does not know (http.mjs readHttpInput).
  mounts: { ddp: true, http: { method: 'GET', path: '/oembed', operationId: 'getOembed', ignoreUnknownQuery: true } },
  // A slate made private again leaves shared caches within a minute, as a library item taken out does.
  publicCache: { maxAge: 60 },
  input: {
    type: 'object',
    properties: {
      url: { type: 'string', minLength: 1, maxLength: 2000, description: 'The slate or presentation link, as copied from Share or Present.' },
      maxwidth: { ...size, description: 'The widest the frame may be, in pixels (0 or less: no limit).' },
      maxheight: { ...size, description: 'The tallest the frame may be, in pixels (0 or less: no limit).' },
      format: { type: 'string', enum: ['json', 'xml'], description: 'json (the default). xml is not offered: 501.' },
    },
    required: ['url'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    description: 'An oEmbed 1.0 answer of type rich.',
    properties: {
      version: { type: 'string', const: '1.0' },
      type: { type: 'string', const: 'rich' },
      provider_name: text,
      provider_url: { type: 'string', format: 'uri' },
      title: text,
      html: { type: 'string', description: 'An <iframe> of the live, read-only slate or presentation.' },
      width: { type: 'integer', minimum: 1 },
      height: { type: 'integer', minimum: 1 },
      cache_age: { type: 'integer', minimum: 0 },
      url: { type: 'string', format: 'uri', description: 'The link asked about, as this server writes it.' },
      embed_url: { type: 'string', format: 'uri', description: 'The address the frame loads.' },
      kind: { type: 'string', enum: ['slate', 'presentation'] },
      author_name: text,
      thumbnail_url: { type: 'string', format: 'uri' },
      thumbnail_width: { type: 'integer', minimum: 1 },
      thumbnail_height: { type: 'integer', minimum: 1 },
    },
    required: ['version', 'type', 'provider_name', 'provider_url', 'title', 'html', 'width', 'height', 'url', 'embed_url', 'kind'],
  },
  tool: {
    name: 'get_embed',
    title: 'Embed a slate',
    description: 'The embed code (an iframe of the live, read-only slate) for a public slate, an unlisted slate\'s view-only link or a published presentation link, as oEmbed: for pasting a slate into a web page, wiki or doc.',
  },
  async handler(principal, input, { deps }) {
    if (input.format === 'xml') throw problem(501, 'format_unsupported', 'Only format=json is offered.')
    const { oembed } = deps
    const target = embedTarget(input.url, oembed.origin())
    if (!target) throw notFound()
    const began = performance.now()
    const { embed, shareId, reason, accessLevel, link } = await oembed.resolve(target)
    if (embed) return oembed.answer(embed, input)
    // The link opens for anyone who has it, so why it does not embed tells nothing new.
    if (reason === 'editable' || reason === 'drive_link') throw notEmbeddable(reason, { shareId, kind: target.kind, accessLevel })
    // Someone who may open the slate learns why it does not embed; anyone else learns nothing.
    if (principal.kind === 'agent' && shareId && reason) {
      const { authorized } = await deps.authorizeTokenForSlate(tokenLike(principal), shareId, false)
      if (authorized) throw notEmbeddable(reason, { shareId, kind: target.kind, link })
    }
    await sameTime(began)
    throw notFound()
  },
})

const WHY = {
  editable: (d) => `This link lets anyone who has it ${d.accessLevel === 'COMMENT' ? 'comment' : 'edit'}, so it does not embed. Make a view-only link (slates.issueInvite with role read) and embed that.`,
  drive_link: () => 'Drive links do not embed. Embed the slate\'s own link instead: make it public in Share, or turn on a view-only unlisted link (slates.issueInvite with role read).',
  private: () => 'This slate is private, so it does not embed. Turn on a view-only unlisted link (slates.issueInvite with role read) and embed that link, or make it public in Share.',
  unlisted: (d) => d.link
    ? `This address does not open on its own. Embed the slate's view-only link instead: ${d.link}`
    : 'This address does not open on its own. Turn on a view-only unlisted link (slates.issueInvite with role read) and embed that link.',
  no_deck: () => 'This slate has no published presentation. Publish one from Present, then embed its link.',
}

function notEmbeddable(reason, { shareId, kind, accessLevel = null, link = null }) {
  const details = { shareId, kind, reason }
  if (link) details.link = link
  return problem(403, 'not_embeddable', WHY[reason]({ accessLevel, link }), { details })
}
