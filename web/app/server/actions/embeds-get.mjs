// embeds.get: the oEmbed endpoint (server/oembed/core.mjs). Notion, Confluence, Jira, Teams and
// any Iframely or Embedly reader ask it about a pasted link, signed out; an agent asks it for the
// code to paste a slate into a page. Both get the same answer: what anyone with the link opens,
// signed out. A link that does not embed answers 404 to a visitor, so it says nothing about a
// private slate; to a token that may open the slate it says why (403 not_embeddable).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { tokenLike } from './principal.mjs'
import { embedTarget } from '../oembed/core.mjs'

const text = { type: 'string' }
const size = { type: 'integer', minimum: 1, maximum: 10000 }

export const notFound = () => problem(404, 'not_found', 'There is no slate or presentation to embed at this link.')

export default defineAction({
  id: 'embeds.get',
  title: 'Embed code for a link',
  description:
    'oEmbed for a Slatebox link (a slate at /canvas/... or a published presentation at /present/...): an <iframe> (html) of the live, read-only slate, with its title and size. It embeds what anyone with the link opens signed out: a public slate, an unlisted slate\'s link or a published presentation. A private slate does not embed: turn on its unlisted link first (slates.issueInvite) and embed that link, or publish a presentation. Paste html into a page, or paste the link into Notion, Confluence or Jira and they ask this themselves. Answers without a token.',
  // Tool-only (client-render.mjs TOOL_ONLY_TOOLSETS): one call an agent makes on its own, not part of a canvas script.
  toolset: 'embeds',
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent', 'visitor'],
  mounts: { http: { method: 'GET', path: '/oembed', operationId: 'getOembed' } },
  // A slate made private again leaves shared caches within a minute, as a library item taken out does.
  publicCache: { maxAge: 60 },
  input: {
    type: 'object',
    properties: {
      url: { type: 'string', minLength: 1, maxLength: 2000, description: 'The slate or presentation link, as copied from Share or Present.' },
      maxwidth: { ...size, description: 'The widest the frame may be, in pixels.' },
      maxheight: { ...size, description: 'The tallest the frame may be, in pixels.' },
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
    description: 'The embed code (an iframe of the live, read-only slate) for a public or unlisted slate link or a published presentation link, as oEmbed: for pasting a slate into a web page, wiki or doc.',
  },
  async handler(principal, input, { deps }) {
    if (input.format === 'xml') throw problem(501, 'format_unsupported', 'Only format=json is offered.')
    const { oembed } = deps
    const target = embedTarget(input.url, oembed.origin())
    if (!target) throw notFound()
    const { embed, shareId } = await oembed.resolve(target)
    if (embed) return oembed.answer(embed, input)
    // Someone who may open the slate learns why it does not embed; anyone else learns nothing.
    if (principal.kind === 'agent' && shareId) {
      const { authorized } = await deps.authorizeTokenForSlate(tokenLike(principal), shareId, false)
      if (authorized) {
        throw problem(403, 'not_embeddable', target.kind === 'presentation'
          ? 'This slate has no published presentation. Publish one from Present, then embed its link.'
          : 'This slate is private, so it does not embed. Turn on its unlisted link (slates.issueInvite) and embed that link, or make it public in Share.',
        { details: { shareId, kind: target.kind } })
      }
    }
    throw notFound()
  },
})
