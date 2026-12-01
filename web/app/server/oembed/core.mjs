// oEmbed (https://oembed.com, version 1.0): a slate or presentation link pasted into Notion,
// Confluence, Jira, Teams, an Iframely or Embedly reader, or any page that reads oEmbed, turns
// into the live slate in a frame.
//
//   GET /api/v1/oembed?url=<link>&format=json   the embeds.get action (server/actions/embeds-get.mjs):
//                                                type "rich", an <iframe> of the live, read-only view
//   <link rel="alternate" type="application/json+oembed">
//                                                on the page of a slate or presentation that embeds
//                                                (server/startup.js), so readers find the endpoint
//
// What embeds is what anyone with the link already opens signed out, view only: the slate's own
// open rule (server/common/slate-open-role.mjs) asked for nobody, answering READ. A public slate,
// an unlisted slate's view-only link, and a published presentation (the /present page's rule).
// A link that lets anyone comment or edit does not embed: the frame is read-only only in the
// browser, so a reader could drop /-/embed and edit. A drive link (?p=<key>) does not embed as a
// drive link (the canvas does not pass the key on): it embeds as the slate's own address when that
// opens. A private slate never embeds and its link answers as if nothing were there. The frame
// shows the same address the link names, so an embed never reaches further than the link pasted.
//
// Pure: the Meteor side (server/oembed/meteor.js) passes the stores in.
import { resolveSlateRole, slateVisibility } from '../methods/slate-role.mjs'

export const OEMBED_PATH = '/api/v1/oembed'
export const OEMBED_VERSION = '1.0'
export const PROVIDER_NAME = 'Slatebox'
/** How long a reader may keep an answer (seconds), as long as a shared cache keeps it (embeds.get publicCache). */
export const CACHE_AGE = 60
export const SLATE_SIZE = Object.freeze({ width: 800, height: 500 })
export const PRESENTATION_SIZE = Object.freeze({ width: 960, height: 540 })
// The keys an address may carry: a share id, a url name or an invitation's access key; a drive link's key.
const KEY = /^[A-Za-z0-9_-]{1,80}$/
const PROJECT_KEY = /^[A-Za-z0-9_-]{1,128}$/
// The canvas route is /canvas/:id/:nodeId?/:asEmbed? (imports/ui/SBRoutes.jsx); the frame names no
// note (-) and the embed view, which draws the slate read-only, fitted, without the app's bars.
const CANVAS_PATH = /^\/canvas\/([^/]+)(?:\/[^/]*){0,2}\/?$/
const PRESENT_PATH = /^\/present\/([^/]+)\/?$/

const html = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const plain = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** This server's origin (scheme, host, port) from its configured address, or null. */
export function originOf(address) {
  try {
    const url = new URL(String(address))
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : null
  } catch {
    return null
  }
}

/**
 * What a pasted link names on this server: { kind: 'slate', key, projectKey } or
 * { kind: 'presentation', shareId }, or null (another site, another page, a malformed key).
 */
export function embedTarget(link, origin) {
  if (typeof link !== 'string' || !origin) return null
  let url
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.origin !== origin || url.username || url.password) return null
  const canvas = CANVAS_PATH.exec(url.pathname)
  if (canvas) {
    if (!KEY.test(canvas[1])) return null
    const p = url.searchParams.get('p')
    return { kind: 'slate', key: canvas[1], projectKey: p && PROJECT_KEY.test(p) ? p : null }
  }
  const present = PRESENT_PATH.exec(url.pathname)
  if (present && KEY.test(present[1])) return { kind: 'presentation', shareId: present[1] }
  return null
}

/** The page a target's link opens (what oEmbed's url names), as this server writes it. */
export function pageUrl(origin, target) {
  if (target.kind === 'presentation') return `${origin}/present/${encodeURIComponent(target.shareId)}`
  return `${origin}/canvas/${encodeURIComponent(target.key)}${target.projectKey ? `?p=${encodeURIComponent(target.projectKey)}` : ''}`
}

/** The address the frame loads: the slate's embed view, or the presentation's own player. */
export function frameUrl(origin, target) {
  if (target.kind === 'presentation') return pageUrl(origin, target)
  return `${origin}/canvas/${encodeURIComponent(target.key)}/-/embed${target.projectKey ? `?p=${encodeURIComponent(target.projectKey)}` : ''}`
}

/** The oEmbed endpoint's address for a page. */
export const oembedUrl = (origin, page) => `${origin}${OEMBED_PATH}?url=${encodeURIComponent(page)}&format=json`

/** A size within maxwidth and maxheight, keeping its shape. */
export function fitSize({ width, height }, maxwidth, maxheight) {
  let w = width
  let h = height
  if (Number.isInteger(maxwidth) && maxwidth > 0 && w > maxwidth) {
    h = Math.max(1, Math.round((h * maxwidth) / w))
    w = maxwidth
  }
  if (Number.isInteger(maxheight) && maxheight > 0 && h > maxheight) {
    w = Math.max(1, Math.round((w * maxheight) / h))
    h = maxheight
  }
  return { width: w, height: h }
}

export function iframeHtml(src, title, { width, height }) {
  return `<iframe src="${html(src)}" title="${html(title)}" width="${width}" height="${height}" style="border:0;max-width:100%" loading="lazy" allow="fullscreen" allowfullscreen></iframe>`
}

/**
 * The key a slate embeds by, from its own row and its grants of its current visibility (the same
 * rows the open rule reads), or null: the address itself when it opens view-only for nobody signed
 * in, else an unlisted slate's general view-only link. The open rule's own function decides, with
 * no further reads.
 */
export function embedKeyOf(slate, grants = []) {
  if (!slate?.shareId || !KEY.test(slate.shareId)) return null
  const visibility = slateVisibility(slate)
  if (visibility === 'private') return null
  const rows = grants.filter((row) => row.slateId === slate._id && row.type === visibility)
  if (resolveSlateRole(slate, null, false, rows, undefined) === 'READ') return slate.shareId
  if (visibility !== 'unlisted') return null
  const link = rows.find((row) => !row.userId && typeof row.accessKey === 'string' && KEY.test(row.accessKey) &&
    resolveSlateRole(slate, null, false, rows, row.accessKey) === 'READ')
  return link ? link.accessKey : null
}

/**
 * stores:
 *   origin() -> this server's address
 *   openSlate(key, projectKey) -> what the slate open rule answers for nobody signed in:
 *     { slate, accessLevel } when it opens, null or { found: false } otherwise
 *   explainSlate(key) -> { shareId, visibility, linkKey } of the slate a key names, whoever may
 *     open it (linkKey: its general view-only link, embedKeyOf), or null. Only for telling a
 *     caller who may read it why it does not embed.
 *   publishedPresentation(shareId) -> the deck /present/<shareId> plays, or null
 *   listGrants({ slateId, type }) -> the slate's grants of that visibility (get_slate's embedUrl)
 *   slateImage(slate) -> { url, width, height } of the slate's share picture, or null
 *
 * Why a link does not embed (resolve's reason), and who may be told:
 *   anyone (the link opens for anyone who has it, so saying so tells nothing new):
 *     'editable'   the link lets anyone who has it comment or edit
 *     'drive_link' a drive link; the slate's own address does not open signed out
 *   only a caller who may open the slate (embeds.get checks):
 *     'private'    the slate is private
 *     'unlisted'   an unlisted slate's address that needs its link (linkKey, when it has a view-only one)
 *     'no_deck'    a /present link of a slate with no published presentation
 */
export function createOembed({ origin: originSetting, openSlate, explainSlate = async () => null, publishedPresentation, listGrants = async () => [], slateImage = () => null }) {
  const origin = () => originOf(originSetting())

  // { embed, shareId, reason, linkKey }: embed is what any signed-out reader gets (null when
  // nothing); shareId the slate the link names (when one does) and reason why it does not embed.
  // explain: false skips the reads only an explanation needs (the pages' discovery, get_slate).
  // deck: the /present page's published deck when the caller already read it (null: none).
  async function resolve(target, { explain = true, deck: knownDeck } = {}) {
    const here = origin()
    if (!here || !target) return { embed: null, shareId: null, reason: null }
    if (target.kind === 'presentation') {
      const deck = knownDeck !== undefined ? knownDeck : await publishedPresentation(target.shareId)
      if (!deck) return { embed: null, shareId: target.shareId, reason: 'no_deck' }
      const thumbnail = typeof deck.imageUrl === 'string' && Number.isInteger(deck.imageWidth) && Number.isInteger(deck.imageHeight)
        ? { url: deck.imageUrl, width: deck.imageWidth, height: deck.imageHeight } : null
      return {
        shareId: target.shareId,
        embed: {
          kind: 'presentation',
          title: plain(deck.name, 120) || 'Slatebox presentation',
          author: plain(deck.author, 120) || null,
          page: pageUrl(here, target),
          frame: frameUrl(here, target),
          size: PRESENTATION_SIZE,
          thumbnail,
        },
      }
    }
    // The slate's own address (a drive link's key is never passed on: the canvas does not read it).
    const own = { kind: 'slate', key: target.key, projectKey: null }
    const opened = await openSlate(target.key, null)
    if (opened?.slate && opened.accessLevel === 'READ') return { shareId: opened.slate.shareId, reason: null, embed: slateEmbed(here, own, opened.slate) }
    // Opens for anyone, but not view-only.
    if (opened?.slate && opened.accessLevel) return { embed: null, shareId: opened.slate.shareId, reason: 'editable', accessLevel: opened.accessLevel }
    if (!explain) return { embed: null, shareId: null, reason: null }
    if (target.projectKey) {
      const viaDrive = await openSlate(target.key, target.projectKey)
      if (viaDrive?.slate && viaDrive.accessLevel) return { embed: null, shareId: viaDrive.slate.shareId, reason: 'drive_link' }
    }
    const known = await explainSlate(target.key)
    if (!known?.shareId) return { embed: null, shareId: null, reason: null }
    return {
      embed: null,
      shareId: known.shareId,
      reason: known.visibility === 'unlisted' ? 'unlisted' : 'private',
      link: known.visibility === 'unlisted' && known.linkKey ? pageUrl(here, { kind: 'slate', key: known.linkKey, projectKey: null }) : null,
    }
  }

  function slateEmbed(here, target, slate) {
    return {
      kind: 'slate',
      title: plain(slate.options?.name, 120) || 'Untitled slate',
      author: null,
      page: pageUrl(here, target),
      frame: frameUrl(here, target),
      size: SLATE_SIZE,
      thumbnail: slateImage(slate) || null,
    }
  }

  /** The oEmbed answer for an embed, sized within maxwidth and maxheight. */
  function answer(embed, { maxwidth, maxheight } = {}) {
    const size = fitSize(embed.size, maxwidth, maxheight)
    const body = {
      version: OEMBED_VERSION,
      type: 'rich',
      provider_name: PROVIDER_NAME,
      provider_url: origin(),
      title: embed.title,
      html: iframeHtml(embed.frame, embed.kind === 'presentation' ? `${embed.title} (Slatebox presentation)` : `${embed.title} (Slatebox slate)`, size),
      width: size.width,
      height: size.height,
      cache_age: CACHE_AGE,
      // Not in oEmbed 1.0 (which allows more keys): what the frame loads and what was asked about.
      url: embed.page,
      embed_url: embed.frame,
      kind: embed.kind,
    }
    if (embed.author) body.author_name = embed.author
    // oEmbed: a thumbnail comes with its size or not at all.
    if (embed.thumbnail) {
      body.thumbnail_url = embed.thumbnail.url
      body.thumbnail_width = embed.thumbnail.width
      body.thumbnail_height = embed.thumbnail.height
    }
    return body
  }

  /**
   * The discovery <link> for a page this server answers (its path), or '' when it does not embed.
   * deck: for a /present page, the published deck the page already read (null: none), so it is not read twice.
   */
  async function discoveryHead(path, { deck } = {}) {
    const here = origin()
    if (!here || typeof path !== 'string') return ''
    const target = embedTarget(`${here}${path.split('?')[0]}`, here)
    if (!target) return ''
    const { embed } = await resolve(target, { explain: false, deck })
    if (!embed) return ''
    return `<link rel="alternate" type="application/json+oembed" href="${html(oembedUrl(here, embed.page))}" title="${html(embed.title)}">`
  }

  /**
   * get_slate's embedUrl and oembedUrl, from the slate row it already has: the slate's own address
   * when it opens view-only for anyone, else an unlisted slate's general view-only link, else nulls.
   */
  async function forSlate(slate) {
    const here = origin()
    if (!here || !slate?.shareId) return { embedUrl: null, oembedUrl: null }
    const visibility = slateVisibility(slate)
    if (visibility === 'private') return { embedUrl: null, oembedUrl: null }
    const grants = visibility === 'public' ? [] : await listGrants({ slateId: slate._id, type: visibility })
    const key = embedKeyOf(slate, grants)
    if (!key) return { embedUrl: null, oembedUrl: null }
    const target = { kind: 'slate', key, projectKey: null }
    return { embedUrl: frameUrl(here, target), oembedUrl: oembedUrl(here, pageUrl(here, target)) }
  }

  return { origin, resolve, answer, discoveryHead, forSlate }
}
