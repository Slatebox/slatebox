/* eslint-disable no-underscore-dangle */
/* eslint-disable no-undef */
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { WebApp, WebAppInternals } from 'meteor/webapp'
import { MongoInternals } from 'meteor/mongo'
import { onPageLoad } from 'meteor/server-render'
import { ServiceConfiguration } from 'meteor/service-configuration'
import app from './expressApp'
import { withoutTrailingSlashes } from '../imports/api/common/trailing-slashes.mjs'
import { presentationMeta } from './common/presentationMeta.mjs'
import { SHARE_IMAGE_FIELDS, slateShareText } from './common/share-image.mjs'
import { pictureLook } from './common/picture-look-meteor.js'
import { PHOTO_NOTE, SHARED_PICTURE_FIELDS, sharedPictureUrl } from './common/shared-picture.mjs'
import { checkCopies } from './learn/check-copy-meteor.js'
import { fetcherOf } from './library/demand.mjs'
import { DOC_TITLE as COURSES_DOC_TITLE } from '../imports/ui/components/learn/catalog/catalogCopy.mjs'
import { coursesAppHead, infographicsIndexHead, libraryItemHead, libraryItemTitle, libraryPlayHead, librarySlugOf, withPageTitle } from './library/item-meta.mjs'
import { publicSources } from '../imports/api/common/infographics/public-sources.mjs'
import { libraryInfographicsHere } from '../imports/api/common/infographics/flag.mjs'
import { publicCatalog } from './learn/public-catalog-meteor'
import { courseCanonical, isIndexable } from '../imports/api/common/learn/public-catalog.mjs'
import { libraryRecipes } from './library/recipe-hooks.mjs'
import { READER_FIELDS, contentForReader } from './library/content-for-reader.mjs'
import { marketingCanonicalHead } from './seo/marketing-redirects.mjs'
import { SSR_SCRIPT, coursesMainHtml, deckStepTitles, itemMainHtml, libraryIndexMainHtml, ssrHead } from './seo/library-crawl.mjs'
import { deckPageHead, deckPageTitle, deckWordsHtml, namedSlateHead, namedSlateTitle, publicPageHead, publicPageOf, publicPageTitle, schoolsWordsHtml, slatePageHead, slatePageTitle, withOneDescription } from './seo/page-heads.mjs'
import { bareCanvasRedirectHandler, homeRedirectHandler, newShellHead, newShellHtml, ownVisit, servesHomeShell, servesNewShell } from './first-load/new-shell.mjs'
import { DRAW_TITLE, drawShellHead, drawShellHtml, servesDrawShell } from './first-load/draw-shell.mjs'
import { signInHead, signInWays } from './first-load/sign-in-head.mjs'
import { authFormHandler, authShellHead, authShellHtml, authShellPage } from './first-load/auth-shell.mjs'
import { signupMode } from './self-host-setup/guard.mjs'
import { setupAppliesHere } from './self-host-setup/state.js'
import { ssoSettings } from './sso/policy.mjs'
import { canvasShellHead, canvasShellHtml, canvasShellId, canvasShellTitle, plainShellTitle, shellHeaderOf } from './first-load/canvas-shell.mjs'
import { ownNameHtml } from './first-load/own-name-shell.mjs'
import { archBarShellHtml } from './first-load/arch-bar-shell.mjs'
import { SHELL_BOARD_FIELDS, canvasShellBoard } from './first-load/canvas-shell-board.mjs'
import { createLinkOnlySlate } from './first-load/link-only-slate.mjs'
import { courseShellHead, courseShellHtml, courseShellSlug } from './first-load/course-shell.mjs'
import { withPageLead } from './first-load/page-lead.mjs'
import { createCourseShellReader } from './first-load/course-shell-read.mjs'
import { libraryCrawlEntries, libraryItemOutline, libraryItemPhrases, libraryRelated, siteGallery } from './seo/meteor'
import { quickFirst } from '../imports/api/common/learn/course-quick.mjs'
import { withShownAuthor } from './common/outside-names-meteor'
import { deckSlateFields, oembed } from './oembed/meteor'
import { slateOpenStores } from './methods/slates'
import { presentHead } from './shared-links/meteor'
import { deckGivenOut, publishedDeckOf } from './methods/presentations'
import { LibraryItems, LibraryVersions } from '../imports/api/common/models'
import setup from './email/setup'
import { installOutbox } from './email/outbox-meteor'
import { storedFileBase } from './common/fileStore'
import { onCreateUser } from './common/accounts'
import { ensureLibraryIndexes, migrateCommunitySlates, retireLibraryReplaced, seedLibraryBuiltins, seedLibraryCatalogDecks, seedLibraryInfographics, seedLibrarySecurity, seedLibraryShowcase, seedLibrarySlatePack } from './library/meteor'
import { SlateEvents, slateSaveCore } from './slate-save'
import { projectAccess } from './projects/access-meteor'
import { SLATE_CREATED_001, normalizeSlateCreated } from './migrations/slate-created-001.mjs'
import { INFOGRAPHIC_NATIVE, migrateInfographicSlates } from './migrations/infographic-native.mjs'
import { LIBRARY_MIGRATION, reportCounts, runStartupMigrations } from './startup-migrations.mjs'
import { FILE_KEYS_001, backfillFileKeys } from './migrations/file-keys-001.mjs'
import { fileKeyReferences } from './upload-removal'
import { contentHash as libraryContentHash } from './library/snapshot.mjs'
import { ensureDeclaredIndexes } from './indexes/meteor'
import { isStopping } from './shutdown.mjs'
import { createHeartbeat, createMongoWatch, mountReadiness, readinessAnswer } from './readiness.mjs'
import { bundleBuild, createStartupLease, goneHere, seedBuild, seedOnce } from './startup-lease.mjs'
import { seedingOf } from '../imports/api/common/library-talks/index.mjs'
import { designStartersOn } from '../imports/api/common/library-designs/flag.mjs'
import { statSync } from 'fs'
import { mountPhonePage, roomsRouter } from './rooms/meteor'
import { ROOMS_PATH } from './rooms/http.mjs'
import { mountPhotoLinks } from './photos/meteor'
import './bootstrap/all'
import {
  IconPacks,
  Slates,
  SlatePresentations,
  SystemSettings,
} from '../imports/api/common/models'

function appendDefaults(sink) {
  const defaultHead = `
    <style>
    .active-font,
    .dropdown-button,
    .font-list {
      color: #112c44 !important;
      z-index: 9 !important;
    }
    .font-button:hover {
      color: #112c44 !important;
    }
    div[id^='font-picker'].expanded ul {
      max-height: 150px !important;
    }
    body,
    html {
      overscroll-behavior-x: none;
    }
    .resp-sharing-button__icon,
    .resp-sharing-button__link {
      display: inline-block;
    }
    .resp-sharing-button__link {
      text-decoration: none;
      color: #fff;
      margin: 0.5em;
    }
    .resp-sharing-button {
      border-radius: 5px;
      transition: 25ms ease-out;
      padding: 4px;
      font-family: Helvetica Neue, Helvetica, Arial, sans-serif;
    }
    .resp-sharing-button__icon svg {
      width: 1em;
      height: 1em;
      margin-right: 0.4em;
      vertical-align: top;
    }
    .resp-sharing-button--small svg {
      margin: 0;
      vertical-align: middle;
    }
    .resp-sharing-button__icon {
      stroke: #fff;
      fill: none;
    }
    .resp-sharing-button__icon--solid,
    .resp-sharing-button__icon--solidcircle {
      fill: #fff;
      stroke: none;
    }
    .resp-sharing-button--pinterest {
      background-color: #bd081c;
    }
    .resp-sharing-button--pinterest:hover {
      background-color: #8c0615;
    }
    .resp-sharing-button--tumblr {
      background-color: #35465c;
    }
    .resp-sharing-button--tumblr:hover {
      background-color: #222d3c;
    }
    .resp-sharing-button--reddit {
      background-color: #5f99cf;
    }
    .resp-sharing-button--reddit:hover {
      background-color: #3a80c1;
    }
    .resp-sharing-button--google {
      background-color: #dd4b39;
    }
    .resp-sharing-button--google:hover {
      background-color: #c23321;
    }
    .resp-sharing-button--xing {
      background-color: #1a7576;
    }
    .resp-sharing-button--xing:hover {
      background-color: #114c4c;
    }
    .resp-sharing-button--whatsapp {
      background-color: #25d366;
    }
    .resp-sharing-button--whatsapp:hover {
      background-color: #1da851;
    }
    .resp-sharing-button--hackernews {
      background-color: #f60;
    }
    .resp-sharing-button--hackernews:focus,
    .resp-sharing-button--hackernews:hover {
      background-color: #fb6200;
    }
    .resp-sharing-button--vk {
      background-color: #507299;
    }
    .resp-sharing-button--vk:hover {
      background-color: #43648c;
    }
    .resp-sharing-button--facebook {
      background-color: #3b5998;
      border-color: #3b5998;
    }
    .resp-sharing-button--facebook:active,
    .resp-sharing-button--facebook:hover {
      background-color: #2d4373;
      border-color: #2d4373;
    }
    .resp-sharing-button--twitter {
      background-color: #55acee;
      border-color: #55acee;
    }
    .resp-sharing-button--twitter:active,
    .resp-sharing-button--twitter:hover {
      background-color: #2795e9;
      border-color: #2795e9;
    }
    .resp-sharing-button--email {
      background-color: #777;
      border-color: #777;
    }
    .resp-sharing-button--email:active,
    .resp-sharing-button--email:hover {
      background-color: #5e5e5e;
      border-color: #5e5e5e;
    }
    .resp-sharing-button--linkedin {
      background-color: #0077b5;
      border-color: #0077b5;
    }
    .resp-sharing-button--linkedin:active,
    .resp-sharing-button--linkedin:hover {
      background-color: #046293;
      border-color: #046293;
    }
  </style>
  `
  sink.appendToHead(defaultHead)
  // The upload area's stylesheet loads with the uploader (Confirm.jsx), never in the page head: a third-party
  // stylesheet here held every page blank until it answered (2026-12-06 first-load fix).
  if (Meteor.settings.public.env === 'selfhost') return

  // chatwoot load — per-env kill switch: set "public":{"chatWoot":{"enabled":false}}
  // in METEOR_SETTINGS and the widget SDK is never served (test config-off,
  // ledger iter30). Absent key = ENABLED, so prod behavior is unchanged by
  // this code until a settings edit opts out.
  // The widget's website token is public by design (every page carries it) but it is
  // per-installation, so it lives in settings: public.chatWoot.websiteToken. Without one
  // the widget is not served.
  const chatWootWebsiteToken = Meteor.settings?.public?.chatWoot?.websiteToken
  if (Meteor.settings?.public?.chatWoot?.enabled !== false && typeof chatWootWebsiteToken === 'string' && /^[A-Za-z0-9_-]+$/.test(chatWootWebsiteToken)) {
  sink.appendToBody(`
    <script>
      window.chatwootSettings = {
        hideMessageBubble: true,
      }
      ;(function (d, t) {
        var BASE_URL = 'https://app.chatwoot.com'
        var g = d.createElement(t),
          s = d.getElementsByTagName(t)[0]
        g.src = BASE_URL + '/packs/js/sdk.js'
        g.defer = true
        g.async = true
        s.parentNode.insertBefore(g, s)
        g.onload = function () {
          window.chatwootSDK.run({
            websiteToken: ${JSON.stringify(chatWootWebsiteToken)},
            baseUrl: BASE_URL,
          })
        }
      })(document, 'script')
    </script>
  `)
  }
}

// A page's own <title> (a library item's: libraryItemTitle), set by onPageLoad below for its request. server-render can
// only append to the head, and the first <title> is the one that counts, so the static head's generic <title>
// (client/main.html) is rewritten here, after server-render's own callback (a package's, registered first) has run.
const pageTitles = new WeakMap()
WebAppInternals.registerBoilerplateDataCallback('slatebox/page-title', (request, data) => {
  const title = pageTitles.get(request)
  if (!title) return false
  const head = withPageTitle(data.head, title)
  if (head === data.head) return false
  data.head = head
  return true
})

// A page with a description of its own (what the callbacks below appended, in data.dynamicHead by now) goes without the
// static head's generic one: a search engine read both (seo/page-heads.mjs withOneDescription).
WebAppInternals.registerBoilerplateDataCallback('slatebox/page-description', (_request, data) => {
  const head = withOneDescription(data.head, data.dynamicHead)
  if (head === data.head) return false
  data.head = head
  return true
})

// The server's own page (#sb-ssr: the library's pages, /courses) at the start of the body, before the boot splash, so the
// first frame painted is its words (first-load/page-lead.mjs says why). server-render only appends to the body.
const pageLeads = new WeakMap()
WebAppInternals.registerBoilerplateDataCallback('slatebox/page-lead', (request, data) => withPageLead(data, pageLeads.get(request)))
// Its face is asked for from the head with it, so its words paint once (seo/library-crawl.mjs SSR_FONT).
const leadBody = (sink, html) => {
  sink.appendToHead(ssrHead())
  if (sink.request) pageLeads.set(sink.request, html)
  else sink.appendToBody(html)
}

// The ways to sign in this server has, for the sign-in page's first drawing (first-load/sign-in-head.mjs). Read as the page
// is asked for: these modules load after this one (main.js).
// Under "SSO only" the page shows none of them, so it is told of none.
const ssoOnly = () => Boolean(ssoSettings(Meteor.settings)?.only)
const waysToSignIn = {
  passkeys: async () => (await import('./passkeys/meteor')).passkeys.available(),
  social: async () => (ssoOnly() ? [] : await ServiceConfiguration.configurations.find({}, { fields: { service: 1, clientId: 1 } }).fetchAsync())
    .filter((doc) => doc.clientId).map((doc) => doc.service),
  school: async () => (ssoOnly() ? [] : (await import('./roster/meteor')).schoolSignIn.available()),
}

// The unlisted slate an address opens for anyone who holds it (first-load/link-only-slate.mjs), by the canvas's own rule.
const linkOnlyShellSlate = createLinkOnlySlate({ ...slateOpenStores, findSlate: (query, fields) => Slates.findOneAsync(query, { fields }) })

// This server's address, and the marketing site whose copies are some items' canonical pages (none on a self-hosted one).
const pageOrigins = () => ({
  appOrigin: Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, ''),
  siteOrigin: Meteor.settings.public.env === 'selfhost' ? null : (Meteor.settings.public.marketingOrigin || 'https://slatebox.com'),
})

onPageLoad(async (sink) => {
  const { url } = sink.request

  // Meteor 3.5 (server-render 0.4.4) moved the request path to sink.request.path;
  // sink.request.url is now just { query }, so the old `url.path` was undefined and
  // .match() threw. Prefer sink.request.path, with string/pathname fallbacks.
  const urlPath =
    sink.request.path ||
    (typeof url === 'string' ? url : url?.path || url?.pathname || '')

  const pathname = withoutTrailingSlashes(urlPath.split('?')[0])

  // The course builder (/courses/new): a person's work in progress, never a page for search engines.
  if (pathname === '/courses/new') {
    appendDefaults(sink)
    sink.appendToHead('<meta name="robots" content="noindex">')
    return
  }

  // Sign in and sign up (and one-time sign-in links): pages for people, never for search results (GSC 2026-12-11: /login
  // ranked with 145 impressions in 28 days). The marketing site is the page to find; these stay reachable, just unlisted.
  if (pathname === '/login' || pathname === '/signup' || pathname.startsWith('/login-link/')) {
    appendDefaults(sink)
    sink.appendToHead('<meta name="robots" content="noindex">')
    const ways = await signInWays(waysToSignIn)
    sink.appendToHead(signInHead(ways))
    // The form itself, first in the body: read and typed in while the app downloads (first-load/auth-shell.mjs)
    const page = authShellPage(pathname, { ssoOnly: ssoOnly(), inviteOnly: setupAppliesHere && signupMode(Meteor.settings) === 'invite' })
    if (page && sink.request) {
      sink.appendToHead(authShellHead())
      pageLeads.set(sink.request, authShellHtml(page, { ways, sso: { ...Meteor.settings.public?.sso, only: ssoOnly() } }))
    }
    return
  }

  // /infographics: the library's Infographics tab (the page sends it there); its words for a share preview.
  if (pathname === '/infographics' && libraryInfographicsHere()) {
    appendDefaults(sink)
    sink.appendToHead(infographicsIndexHead({ appOrigin: Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '') }))
    return
  }

  // /library: the crawlable items as links, for a crawler or an agent that never runs the app, and what a person reads
  // while the app loads (hidden once it has drawn the page: seo/library-crawl.mjs SSR_STYLE)
  if (pathname === '/library') {
    appendDefaults(sink)
    const entries = await libraryCrawlEntries().catch(() => null)
    sink.appendToHead(publicPageHead(pathname, { appOrigin: pageOrigins().appOrigin, items: entries?.length }))
    if (sink.request) pageTitles.set(sink.request, publicPageTitle(pathname))
    if (entries) leadBody(sink, libraryIndexMainHtml(entries, { appOrigin: Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, ''), recipes: Boolean(libraryRecipes()) }) + SSR_SCRIPT)
    return
  }

  // /courses: the public courses as links, read while the catalog loads (not indexed: coursesAppHead's noindex stays)
  if (pathname === '/courses') {
    appendDefaults(sink)
    sink.appendToHead(coursesAppHead(pathname))
    // its own <title> (the page sets the same once it runs), never the app's generic one
    if (sink.request) pageTitles.set(sink.request, COURSES_DOC_TITLE)
    const entries = await libraryCrawlEntries().catch(() => null)
    const main = entries ? coursesMainHtml(entries) : ''
    if (main) leadBody(sink, main + SSR_SCRIPT)
    return
  }

  // A library course's player (/library/<slug>/play): its first stop in the HTML, framed where the player's camera will
  // frame it, so the largest paint is the server's (server/first-load/course-shell.mjs). Hidden once the course slate has
  // drawn that stop (CourseSlatePlayer marks the page drawn). Any other item's player (a deck, an infographic) names
  // its item for a share preview: the link people copy from the address bar while it plays (item-meta.mjs libraryPlayHead).
  const playSlug = courseShellSlug(pathname)
  if (playSlug) {
    appendDefaults(sink)
    const view = await courseShells.read(playSlug, requestSearch(sink.request, urlPath)).catch((error) => { console.error('[course-shell]', error?.message); return null })
    if (view) {
      sink.appendToHead(courseShellHead(view))
      // (the slug: the shell's Close goes back to the course's page, as the player's does)
      sink.appendToBody(courseShellHtml({ ...view, slug: playSlug }))
      // the player's own title (CoursePlayer sets the same once enrolled)
      if (sink.request) pageTitles.set(sink.request, `${view.title} · Slatebox Learn`)
      return
    }
    try {
      const item = await LibraryItems.findOneAsync({ slug: playSlug, status: 'published' },
        { fields: { slug: 1, status: 1, kind: 1, format: 1, origin: 1, title: 1, summary: 1, authorName: 1, publishedAt: 1, publishedVersion: 1, listing: 1 } })
      if (item && item.kind !== 'course') {
        const appOrigin = Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
        const siteOrigin = Meteor.settings.public.env === 'selfhost' ? null : (Meteor.settings.public.marketingOrigin || 'https://slatebox.com')
        const siteSlugs = siteOrigin ? await siteGallery.slugs().catch(() => null) : null
        sink.appendToHead(libraryPlayHead(item, { appOrigin, siteOrigin, siteSlugs }))
        const title = libraryItemTitle(item)
        if (title && sink.request) pageTitles.set(sink.request, title)
      } else {
        // nothing published here, or a course hidden while reports are checked: never a page to list
        sink.appendToHead('<meta name="robots" content="noindex">')
      }
    } catch {
      // the player still plays
      sink.appendToHead('<meta name="robots" content="noindex">')
    }
    return
  }

  // An item's slate over the whole window (/library/<slug>/slate): another view of the item, so its page's head as the
  // player has it (item-meta.mjs libraryPlayHead: the item's page is the one address to index).
  const [, viewSlug] = /^\/library\/([a-z0-9-]{1,120})\/slate$/.exec(pathname) || []
  if (viewSlug) {
    appendDefaults(sink)
    try {
      const item = await LibraryItems.findOneAsync({ slug: viewSlug, status: 'published' },
        { fields: { slug: 1, status: 1, kind: 1, format: 1, origin: 1, title: 1, summary: 1, authorName: 1, publishedAt: 1, publishedVersion: 1, listing: 1 } })
      const origins = pageOrigins()
      const siteSlugs = item && origins.siteOrigin ? await siteGallery.slugs().catch(() => null) : null
      sink.appendToHead(libraryPlayHead(item, { ...origins, siteSlugs }))
      const title = libraryItemTitle(item)
      if (title && sink.request) pageTitles.set(sink.request, title)
    } catch {
      sink.appendToHead('<meta name="robots" content="noindex">')
    }
    return
  }

  // A library item's page: its title, summary and author for share previews, and the marketing site's copy as the
  // canonical page (server/library/item-meta.mjs). Unpublished or unknown items are noindex.
  const librarySlug = librarySlugOf(pathname)
  if (librarySlug) {
    appendDefaults(sink)
    try {
      const item = await LibraryItems.findOneAsync({ slug: librarySlug, status: 'published' },
        { fields: { slug: 1, status: 1, kind: 1, format: 1, origin: 1, title: 1, summary: 1, description: 1, authorName: 1, publishedAt: 1, updatedAt: 1, publishedVersion: 1, pinnedVersion: 1, course: 1, listing: 1, license: 1, category: 1 } })
      const appOrigin = Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
      const siteOrigin = Meteor.settings.public.env === 'selfhost' ? null : (Meteor.settings.public.marketingOrigin || 'https://slatebox.com')
      // a course's page also carries its Course JSON-LD when indexable (courses.page, the same answer the site renders)
      const coursePage = item?.kind === 'course' ? await publicCatalog.page(null, { slug: librarySlug }).catch(() => null) : null
      // an infographic slate's page names the sources its facts cite (its CreativeWork citation), read from the version
      // it is served at (pinnedVersion, else the published one): the content's sources list, else its provenance
      const served = item?.pinnedVersion || item?.publishedVersion
      const sources = (item?.format === 'infographic' || item?.kind === 'infographic') && served
        ? await LibraryVersions.findOneAsync({ itemId: item._id, n: served }, { fields: { ...READER_FIELDS, 'content.sources': 1, 'content.slate.options.infographic': 1 } })
          .then((row) => (Array.isArray(row?.content?.sources) && row.content.sources.length ? row.content.sources : publicSources(contentForReader(row?.content)?.slate?.options?.infographic))).catch(() => [])
        : []
      // what it holds in plain words (a course's stops, a deck's steps, a slate's notes): its JSON-LD's parts and the page
      // a crawler or an agent reads without running the app (seo/library-crawl.mjs); hidden once the app draws
      const outline = item ? await libraryItemOutline(item).catch(() => null) : null
      // the site's gallery page is canonical only when the site has built it (seo/site-gallery.mjs; null: here)
      const siteSlugs = item && siteOrigin ? await siteGallery.slugs().catch(() => null) : null
      sink.appendToHead(libraryItemHead(item, { appOrigin, siteOrigin, siteSlugs, infographicsOn: libraryInfographicsHere(), coursePage, sources, outline }))
      // the same first action the app draws (a deck's Play, a course's quick run when quickFirst is on)
      // and what the app's page ends with: a component's phrases, and the items it leads to
      const [phrases, related] = item ? await Promise.all([libraryItemPhrases(item).catch(() => []), libraryRelated(item).catch(() => [])]) : [[], []]
      const main = item ? itemMainHtml(item, { appOrigin, outline, quickFirst: quickFirst(Meteor.settings), phrases, related }) : ''
      if (main) leadBody(sink, main + SSR_SCRIPT)
      // the document's <title> names the item too (search results, an agent's citation), the same words as its og:title
      const title = libraryItemTitle(item)
      if (title && sink.request) pageTitles.set(sink.request, title)
    } catch {
      sink.appendToHead('<meta name="robots" content="noindex">')
    }
    return
  }

  // The presentation of a shared link (/s/<id>/present): its name and small picture where the link is pasted.
  const shown = await presentHead(pathname).catch(() => null)
  if (shown) {
    appendDefaults(sink)
    sink.appendToHead(shown.head)
    if (sink.request) pageTitles.set(sink.request, shown.title)
    return
  }

  // Extract path type and ID using regex
  const match = urlPath.match(/\/(canvas|present)\/([^/?]+)/)

  if (match) {
    const [, pathType, slateId] = match

    // The deck /present/<id> plays: the slate's published presentation made by someone who may edit it
    // (publishedDeckOf, the player's own rule), so the page's meta and its oEmbed name the same deck.
    const presentation =
      pathType === 'present' && /^[A-Za-z0-9_-]{1,80}$/.test(slateId)
        ? await Slates.findOneAsync({ shareId: slateId }, deckSlateFields)
          .then(async (row) => (row ? withShownAuthor(await deckGivenOut(await publishedDeckOf(row)), row) : null))
          .catch(() => null)
        : null

    // A public slate's link shows a picture of it, with its name (common/shared-picture.mjs); any other, our mark alone.
    const shared =
      pathType === 'canvas' && /^[A-Za-z0-9_-]{1,80}$/.test(slateId)
        ? await Slates.findOneAsync(
            { shareId: slateId, 'options.isPublic': true, 'options.isPrivate': { $ne: true }, 'options.isUnlisted': { $ne: true } },
            { fields: { 'options.id': 1, 'options.name': 1, 'options.description': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1, 'options.staticImage': 1, ...SHARED_PICTURE_FIELDS, ...SHARE_IMAGE_FIELDS } }
          ).catch(() => null)
        : null
    const appOrigin = Meteor.settings.public.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
    // (one that shows somebody's own photo keeps the picture its editor's page took: the server's drawing has no photos)
    const photo = shared && await Slates.rawCollection().findOne({ _id: shared._id, ...PHOTO_NOTE }, { projection: { _id: 1 } }).catch(() => null)
    // (a chat app's look waits a moment for a picture that is drawn anew, a person's page never; until it is there, the page is not kept long)
    const { url: taken = null, soon = false } = photo ? await pictureLook(shared, { wait: Boolean(fetcherOf(sink.request?.headers?.['user-agent'])) }) : {}
    if (soon) sink.setHeader?.('Cache-Control', 'private, max-age=60')
    const boardImage = taken || (shared && sharedPictureUrl(shared, appOrigin))
    const sharedText = shared && slateShareText(shared)

    // (one without a picture names our mark and nothing of the slate: a PNG, as chats show no SVG, and this server's own)
    const imageUrl =
      presentation?.imageUrl ||
      boardImage ||
      `${appOrigin}/brand/link-card.png`

    const ogUrl =
      pathType === 'present'
        ? `${appOrigin}/present/${slateId}`
        : `${appOrigin}/canvas/${slateId}`

    sink.appendToHead(presentationMeta({
      'og:title': presentation?.name || sharedText?.title || 'Slatebox | The free, open-source team canvas with agents',
      'og:description': presentation?.description || sharedText?.description || 'Slatebox is a free, open-source team canvas. Map, plan and present together, and bring any agent in over MCP.',
      'og:image': imageUrl,
      'og:url': ogUrl,
      'og:type': 'website',
      'fb:app_id': Meteor.settings.public.facebookAppId ?? '',
      // The size of a picture its editor's page took is its own (the crawler reads it).
      ...(!taken || presentation?.imageUrl ? {
        'og:image:width': presentation?.imageUrl ? presentation.imageWidth || '800' : '1200',
        'og:image:height': presentation?.imageUrl ? presentation.imageHeight || '600' : '630',
      } : {}),
      'og:locale': 'en_US',
      'og:image:alt': boardImage && !presentation?.imageUrl ? (sharedText?.title ? sharedText.title + ', a board on Slatebox' : 'A board on Slatebox') : 'Slatebox',
      'article:published_time': presentation?.created ? new Date(presentation.created).toISOString() : '',
      'og:updated_time': presentation?.updated ? new Date(presentation.updated).toISOString() : '',
    }))
    sink.appendToHead(presentationMeta({ author: presentation?.author || 'Slatebox', ...(boardImage && !presentation?.imageUrl && { 'twitter:card': 'summary_large_image' }) }, 'name'))
    // oEmbed discovery (server/oembed): Notion, Confluence and other readers find the live embed of a slate or
    // presentation anyone with this link opens. Nothing on a private slate's page.
    // A page search engines may list (seo/noindex-meteor.js asks the same two rules) names itself: its title, its words
    // and its one address. Nothing here for a private, unlisted or unnamed slate, or a deck published to its link only.
    if (pathType === 'present' && presentation) {
      const slate = await Slates.findOneAsync({ shareId: slateId }, deckSlateFields).catch(() => null)
      const title = deckPageTitle(slate, presentation)
      if (title) {
        sink.appendToHead(deckPageHead(slate, presentation, { appOrigin, shareId: slateId }))
        sink.appendToBody(deckWordsHtml(slate, presentation, deckStepTitles(presentation, [], { narrative: presentation.showNarrative === true })))
        if (sink.request) pageTitles.set(sink.request, title)
      }
    }
    const discovery = await oembed.discoveryHead(urlPath, pathType === 'present' ? { deck: presentation } : {}).catch(() => '')
    if (discovery) sink.appendToHead(discovery)
    // A Living architecture slate anyone with its link opens (a public repository's): search engines are
    // asked not to list it unless its owner allowed it (the recipe's publicIndex setting).
    // Its /present/<id> page too, unless a published deck plays there. On /canvas/<id> the shell (below) carries its
    // viewer bar too, public slate or not (app-drawn LCP, 2026-12-14).
    const archView = (pathType === 'canvas' || (pathType === 'present' && !presentation)) && /^[A-Za-z0-9_-]{1,80}$/.test(slateId)
      ? await architectureViewOf(slateId).catch(() => null)
      : null
    if (archView && !archView.indexable && ((pathType === 'canvas' && !shared) || pathType === 'present')) {
      sink.appendToHead('<meta name="robots" content="noindex">')
    }
    if (!presentation) {
      appendDefaults(sink)
    }
    // The slate's own title and head for search engines: a public slate somebody named, or a Living architecture slate its
    // owner let them list, whatever the slate's own sharing (page-heads.mjs). Its notes' words are added with the shell.
    if (pathType === 'canvas') {
      const title = slatePageTitle(shared) || (archView?.indexable && namedSlateTitle(archView.name))
      if (title && sink.request) pageTitles.set(sink.request, title)
      if (!slatePageTitle(shared) && title) sink.appendToHead(namedSlateHead({ title: plainShellTitle(archView.name) }, { appOrigin, shareId: slateId }))
      // (an embed, /canvas/<id>/<note>/<embed>, has no shell: it names the slate's own address all the same)
      if (canvasShellId(pathname) !== slateId) sink.appendToHead(slatePageHead(shared, { appOrigin, shareId: slateId }))
    }
    // A public slate's name over a quiet board, painted from the HTML while the app and the canvas download (hidden once
    // the app has drawn the slate): server/first-load/canvas-shell.mjs. Never a private slate's name.
    // Its first view too (server/first-load/canvas-shell-board.mjs): the notes where the engine will draw them, so the
    // largest paint is in the first HTML even on a slate with a large note. Read with the same public-slate rule.
    // A public slate nobody named ('Untitled slate') has it too, under a plain title (canvasShellTitle).
    // An unlisted slate anyone with its link opens has its name only (canvas phone LCP, 2026-12-14): no notes, and its
    // share card stays the plain one (linkOnlyShellSlate); what search engines are told of it is unchanged (above).
    // A Living architecture slate its recipe opens to anyone with the link has its name too, whatever its own sharing
    // (anyone with the link reads it in the app's header), and the viewer bar its visitors see, painted from the HTML:
    // drawn by the app, that bar was the largest paint, 9.5-11 s on a phone (server/first-load/arch-bar-shell.mjs).
    const onCanvas = pathType === 'canvas' && canvasShellId(pathname) === slateId
    const linkOnly = onCanvas && !shared
      ? await linkOnlyShellSlate(slateId).catch((error) => { console.error('[canvas-shell] unlisted', error?.message); return null })
      : null
    const shellTitle = onCanvas
      && (canvasShellTitle(shared) || canvasShellTitle(linkOnly, { openLink: true }) || (archView && plainShellTitle(archView.name)))
    if (shellTitle) {
      sink.appendToHead(canvasShellHead())
      const board = shared ? await shellBoardOf(slateId).catch((error) => { console.error('[canvas-shell] first view', error?.message); return null }) : null
      // the app's header names the slate from its first frame (canvas-shell.mjs shellHeaderOf)
      const headerSlate = shared || linkOnly || await Slates.findOneAsync({ shareId: slateId },
        { fields: { 'options.name': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1 } }).catch(() => null)
      const header = headerSlate ? { share: slateId, ...shellHeaderOf(headerSlate) } : null
      sink.appendToBody(canvasShellHtml(shellTitle, { board, settings: Meteor.settings, header }) + (archView ? archBarShellHtml({ shareId: slateId, repo: archView.repo }) : ''))
      sink.appendToHead(slatePageHead(shared, { appOrigin, shareId: slateId, words: (board?.notes || []).map((note) => note.text) }))
    } else if (onCanvas) {
      // Nothing may be named here, whatever the reason: the same words for every such address. The browser of the person
      // a private slate belongs to finds its name on its own device (first-load/own-name-shell.mjs).
      sink.appendToBody(ownNameHtml(Meteor.settings))
    }
  } else {
    appendDefaults(sink)
    // the start page, its other addresses and views of the library: one title, one description, one canonical address
    if (publicPageOf(pathname)) sink.appendToHead(publicPageHead(pathname, pageOrigins()))
    if (publicPageTitle(pathname) && sink.request) pageTitles.set(sink.request, publicPageTitle(pathname))
    if (pathname === '/schools') sink.appendToBody(schoolsWordsHtml({ origin: pageOrigins().appOrigin, wsUrl: Meteor.settings.public?.wsUrl, videoUrl: Meteor.settings.public?.dailyBaseUrl }))
    // /new: the start page's question in the HTML itself, for a first-time visitor (shown before any script runs;
    // hidden the moment the app draws), and its face asked for from the head: server/first-load/new-shell.mjs. Words sent on
    // our own home page start at once (ownVisit)
    if (servesNewShell(pathname)) {
      sink.appendToHead(newShellHead())
      sink.appendToBody(newShellHtml({ own: ownVisit(sink.request), query: sink.request?.url?.query }))
    }
    // /draw: the page itself in the HTML, and the diagram from its link painted before (and mostly without) the app:
    // server/first-load/draw-shell.mjs. The tab's title names no diagram: the server never sees one.
    if (servesDrawShell(pathname)) {
      if (sink.request) pageTitles.set(sink.request, DRAW_TITLE)
      sink.appendToHead(drawShellHead())
      sink.appendToBody(drawShellHtml())
    }
    // /: the same question for a first visit, which the app would send on to /new anyway (the site's "Open app");
    // shown, the app goes straight to /new before it draws. Someone signed in keeps the splash, then My slates.
    if (servesHomeShell(pathname)) {
      sink.appendToHead(newShellHead())
      sink.appendToBody(newShellHtml({ home: true, query: sink.request?.url?.query }))
    }
    // /plans: the app's page, kept for the app's own flows, is not indexed; the pricing page is slatebox.com/plans/.
    const marketingHead = marketingCanonicalHead(pathname, Meteor.settings)
    if (marketingHead) sink.appendToHead(marketingHead)
    // /courses (the app's catalog and builder): the site's slatebox.com/courses/ is the page search engines list
    const coursesHead = coursesAppHead(pathname)
    if (coursesHead) sink.appendToHead(coursesHead)
  }
})

// The course shell's reads (server/first-load/course-shell-read.mjs): the published course item by slug, its version, its
// tour (the course slate's presentation) and the course slate, each by an indexed field.
const courseShells = createCourseShellReader({
  findItem: (slug, fields) => LibraryItems.findOneAsync({ slug, status: 'published', kind: 'course' }, { fields }),
  findVersion: (itemId, n) => LibraryVersions.findOneAsync({ itemId, n }, { fields: { 'content.kind': 1, 'content.script': 1, 'content.course': 1, 'content.steps': 1, 'content.eras': 1, compiled: 1 } }),
  findDeck: (id) => SlatePresentations.findOneAsync({ _id: id }, { fields: { deck: 1 } }),
  findSlate: (shareId, fields) => Slates.findOneAsync({ shareId }, { fields }),
  canonicalOf: (item) => (isIndexable(item) ? courseCanonical(item.slug, { ...pageOrigins(), ...(item.origin === 'user' && { siteOrigin: null }) }) : null),
})

// The request's query as a search string ('?run=quick&step=…'): server-render 0.4.4 gives it as sink.request.url.query.
function requestSearch(request, urlPath = '') {
  const query = request?.query || request?.url?.query
  if (query && typeof query === 'object') {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) if (typeof value === 'string') params.set(key, value)
    return `?${params}`
  }
  const raw = typeof request?.url === 'string' ? request.url : urlPath
  const at = String(raw || '').indexOf('?')
  return at >= 0 ? String(raw).slice(at) : ''
}

// A public slate's first view for the canvas shell (canvas-shell-board.mjs), or null: only a slate anyone may find and
// open (public, never private, never unlisted), and only the fields the shell draws from (SHELL_BOARD_FIELDS: never a
// note's comments, artwork or history, so a very large slate does not hold up the first byte).
async function shellBoardOf(shareId) {
  const slate = await Slates.findOneAsync(
    { shareId, 'options.isPublic': true, 'options.isPrivate': { $ne: true }, 'options.isUnlisted': { $ne: true } },
    { fields: { ...SHELL_BOARD_FIELDS } }
  )
  return canvasShellBoard(await checkCopies.start(slate))
}

// A slate its Living architecture opens to anyone with the link: { repo, indexable (its owner let search engines list
// it), name }; null for every other slate.
async function architectureViewOf(shareId) {
  const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, projectId: 1, 'options.name': 1 } })
  if (!slate?.projectId) return null
  const found = await projectAccess.slatePublicView(slate)
  return found ? { repo: found.repo, indexable: Boolean(found.indexable), name: slate.options?.name ?? '' } : null
}

// The event loop's heartbeat and the database watch /readyz reads (readiness.mjs). An outage past 20 s is logged as
// "[alert] mongo unreachable" (launch-watch reads pod logs) and, when it ends, raised once to the administrators.
const heartbeat = createHeartbeat()
const mongoWatch = createMongoWatch({
  ping: () => Slates.rawCollection().findOne({}, { projection: { _id: 1 } }),
  log: (line) => console.error(line),
  alert: (input) => import('./metering/meteor').then((meter) => meter.alert(input)),
})

Meteor.startup(async () => {
  // setup mail
  await setup()
  installOutbox()

  // Readiness (readiness.mjs): the event loop alive and not stopping (a rollout's SIGTERM, shutdown.mjs). The database
  // is watched on its own and alerted on, never a reason to take every pod out of the Service at once (speed P1-5).
  heartbeat.start()
  mongoWatch.start()
  // /healthz answers the same JSON (never the app's page).
  mountReadiness(app, () => readinessAnswer({ stopping: isStopping(), now: Date.now(), lastTickAt: heartbeat.lastAt(), mongo: mongoWatch.state() }))

  // Join by phone: the phones' routes (server/rooms/http.mjs), 404 ROOMS_OFF while the switch is off.
  app.use(ROOMS_PATH, roomsRouter())
  // Join by phone: the phone page itself (/j, /j/<CODE>): plain HTML and one nonce script, not the app's bundle.
  mountPhonePage(app)
  // Photos through a link, without an account (server/photos): 404 while the switch is off, as it is by default.
  mountPhotoLinks(app)
  // app.slatebox.com/ for a browser with no session: a 302 to /new, so the first visit never waits on / (new-shell.mjs
  // homeRedirect); a known browser (the KNOWN_COOKIE flag the shell sets) keeps / and My slates.
  app.use(homeRedirectHandler())
  // bare /canvas (no slate named): a 302 to /new, never a blank page (new-shell.mjs bareCanvasRedirect)
  app.use(bareCanvasRedirectHandler())
  // a sign-in or sign-up form sent without the page's script: back to the page, its contents unread (auth-shell.mjs)
  app.use(authFormHandler())

  // Use WebApp to handle the requests through Express
  WebApp.connectHandlers.use(app)

  // swallow debug messages
  Meteor._debug = (function (superMeteorDebug) {
    return function (error, info) {
      if (error !== 'discarding unknown livedata message type') {
        superMeteorDebug(error, info)
      }
    }
  })(Meteor._debug)

  // Only the server chooses a new account's team and guest flag (common/accounts.js).
  Accounts.onCreateUser(onCreateUser)

  async function listIndexesOrEmpty(collection) {
    try {
      return await collection.listIndexes().toArray()
    } catch (error) {
      if (error.code === 26 || error.codeName === 'NamespaceNotFound') return []
      throw error
    }
  }

  async function ensureTextIndices() {
    const slates = Slates.rawCollection()
    const slatePresentations = SlatePresentations.rawCollection()
    const slateIndices = await listIndexesOrEmpty(slates)
    const slatePresentationIndices =
      await listIndexesOrEmpty(slatePresentations)
    /*
      {
        "v" : 2,
        "key" : {
          "_fts" : "text"
      */
    const anySlateTextIndices = slateIndices.some((s) => s.key._fts === 'text')
    if (!anySlateTextIndices) {
      await slates.createIndex({
        'options.searchName': 'text',
        'options.searchDescription': 'text',
        'options.searchText': 'text',
      })
    }

    // Featured presentations are library items now: the old gallery's index goes.
    await slatePresentations.dropIndex('public_presentation_gallery').catch(() => {})

    if (!slatePresentationIndices.some((s) => s.key._fts === 'text')) {
      await slatePresentations.createIndex({
        slateShareId: 'text',
        name: 'text',
        description: 'text',
      })
    }

    // any icon pack at all: one row read by _id, never a count of every pack
    if (await IconPacks.findOneAsync({}, { fields: { _id: 1 } })) {
      const iconPacks = IconPacks.rawCollection()
      const iconPackIndices = await listIndexesOrEmpty(iconPacks)
      const anyIconPackTextIndices = iconPackIndices.some(
        (s) => s.key._fts === 'text'
      )
      // console.log('iconPackIndices', iconPackIndices, anyIconPackTextIndices)
      if (!anyIconPackTextIndices) {
        await iconPacks.createIndex({
          name: 'text',
          'icons.name': 'text',
        })
      }
    }
  }
  await ensureTextIndices()

  // The shared library: its indexes, and the built-in catalogue entries as published items (a
  // version is added only when an entry's board changed). A failure is logged and never stops the start.
  // The seeding runs on one server at a time (startup-lease.mjs): a rollout starts many servers at once,
  // and seeding side by side they wrote the same versions twice (E11000) and left courses pointing at
  // slates another server had removed. A server that loses the lease starts without waiting; it looks
  // again beside the start and seeds only when this build has not seeded successfully yet.
  try {
    await ensureLibraryIndexes()
    const seedLibrary = async () => {
      let ok = true
      const step = (label, error) => { ok = false; console.error(label, error?.message) }
      const seeded = await seedLibraryBuiltins()
      if (seeded.created.length || seeded.updated.length || seeded.unpublished.length)
        console.log('[library] built-ins', JSON.stringify({ created: seeded.created.length, updated: seeded.updated.length, unpublished: seeded.unpublished.length }))
      // The presentations Slatebox built (the site's six), each with its slate and deck: "Make it yours" copies both.
      // Its own guard, so a failure here never stops the migration below.
      try {
        const shown = await seedLibraryShowcase()
        if (shown.created.length || shown.updated.length || shown.unpublished.length || shown.skipped.length)
          console.log('[library] showcase', JSON.stringify({ created: shown.created.length, updated: shown.updated.length, unpublished: shown.unpublished.length, skipped: shown.skipped }))
      } catch (error) {
        step('[library] showcase', error)
      }
      // The catalog decks (the Lapsus$ story, NIST CSF 2.0, passkeys): previews only until the owner says so. Its own guard too.
      try {
        const decks = await seedLibraryCatalogDecks()
        if (decks.created.length || decks.updated.length || decks.unpublished.length || decks.skipped.length)
          console.log('[library] catalog decks', JSON.stringify({ created: decks.created.length, updated: decks.updated.length, unpublished: decks.unpublished.length, skipped: decks.skipped }))
      } catch (error) {
        step('[library] catalog decks', error)
      }
      // The built-in infographics (library-infographics/): previews only until the owner says so. Its own guard too.
      try {
        const graphics = await seedLibraryInfographics()
        if (graphics.created.length || graphics.updated.length || graphics.unpublished.length || graphics.skipped.length)
          console.log('[library] infographics', JSON.stringify({ created: graphics.created.length, updated: graphics.updated.length, unpublished: graphics.unpublished.length, skipped: graphics.skipped }))
      } catch (error) {
        step('[library] infographics', error)
      }
      // The product-security templates, typed notes and all. Its own guard too.
      try {
        const secured = await seedLibrarySecurity()
        if (secured.created.length || secured.updated.length || secured.unpublished.length || secured.skipped.length)
          console.log('[library] security templates', JSON.stringify({ created: secured.created.length, updated: secured.updated.length, unpublished: secured.unpublished.length, skipped: secured.skipped }))
      } catch (error) {
        step('[library] security templates', error)
      }
      // A template a built-in component replaced (Pro/Con Analysis: the Pros and cons component) leaves the library.
      try {
        const { retired } = await retireLibraryReplaced()
        if (retired.length) console.log('[library] replaced templates retired', JSON.stringify(retired))
      } catch (error) {
        step('[library] replaced templates', error)
      }
      // The slates Slatebox built for each library category. Its own guard too.
      try {
        const packed = await seedLibrarySlatePack()
        if (packed.created.length || packed.updated.length || packed.unpublished.length || packed.skipped.length)
          console.log('[library] slates', JSON.stringify({ created: packed.created.length, updated: packed.updated.length, unpublished: packed.unpublished.length, skipped: packed.skipped }))
      } catch (error) {
        step('[library] slates', error)
      }
      // The courses Slatebox built (Slatebox Learn): each version's answers kept apart from the library. Its own guard too.
      try {
        const { seedLibraryCourses } = await import('./learn/meteor')
        const courses = await seedLibraryCourses()
        if (courses.created.length || courses.updated.length || courses.unpublished.length || courses.skipped.length)
          console.log('[library] courses', JSON.stringify({ created: courses.created.length, updated: courses.updated.length, unpublished: courses.unpublished.length, skipped: courses.skipped }))
        if (courses.repaired?.length) console.log('[library] courses repaired', JSON.stringify(courses.repaired))
        // the verdict the ship's seed check reads: every built-in course this build seeds resolves (slates and tour)
        if (courses.whole) {
          const { have, want, broken } = courses.whole
          console.log(`[library] courses whole ${have}/${want}${broken.length ? ' ' + JSON.stringify(broken) : ''}`)
        }
        if (courses.failed?.length) { ok = false; console.error('[library] courses not refreshed', JSON.stringify(courses.failed)) }
      } catch (error) {
        step('[library] courses', error)
      }
      return { ok }
    }
    const holder = `${process.env.HOSTNAME || 'server'}:${process.pid}`
    const lease = createStartupLease({ locks: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('startupLeases'), holder, gone: goneHere() })
    const build = bundleBuild({ env: process.env, serverDir: globalThis.__meteor_bootstrap__?.serverDir, statSync, commit: Meteor.gitCommitHash }) || holder
    const seeding = seedOnce({
      lease, name: 'library-seed', build: seedBuild(seedingOf(build), { starters: designStartersOn(process.env, Meteor.settings) }), seed: seedLibrary, // (the same build again when 3D or the starters go on or off)
      log: (what, error) => console.error('[library] seed lease', what, error?.message || ''),
    })
    // The ship's seed check (roscoe-k8s slatebox-seed-check.sh) fails on any "[library] seed <...>" line and reads
    // "[library] courses whole N/M": keep these lines' words apart from both.
    const why = await seeding.why
    if (why === 'seeding') await seeding.settled
    else {
      if (why === 'seeded') console.log('[library] seeding skipped: this build already seeded the library')
      else if (why === 'held') console.log('[library] seeding held by another server: this one starts now and skips seeding once that run is done (it seeds only if that run fails)')
      seeding.settled
        .then((out) => {
          if (out.ran) console.log('[library] seeded after waiting', JSON.stringify(out))
          else if (why === 'held' && out.skipped === 'seeded') console.log('[library] seeding skipped: another server seeded this build')
        })
        .catch((error) => console.error('[library] seed', error?.message))
    }
  } catch (error) {
    console.error('[library] startup', error?.message)
  }
  // The start-up migrations (startup-migrations.mjs): one server per build, under the start-up lease, beside the start
  // and never in its way. A finished one has a done flag in SystemSettings and costs one findOne after that; they used
  // to run on every server at every start, each a full scan of slates or slatePresentations (speed P1-1).
  const migrationHolder = `${process.env.HOSTNAME || 'server'}:${process.pid}`
  const migrationLease = createStartupLease({ locks: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('startupLeases'), holder: migrationHolder, gone: goneHere() })
  const migrationBuild = bundleBuild({ env: process.env, serverDir: globalThis.__meteor_bootstrap__?.serverDir, statSync, commit: Meteor.gitCommitHash }) || migrationHolder
  const migrationSettings = {
    done: (flag) => SystemSettings.findOneAsync({ _id: flag }, { fields: { _id: 1 } }),
    mark: (flag, report) => SystemSettings.upsertAsync({ _id: flag }, { $set: { finishedAt: new Date(), report: reportCounts(report) } }),
  }
  // No step here puts a look on a slate. A presentation keeps the style Slatebox suggests for it even when nobody
  // chose one, so a stored style never means that its slate should wear it: only the person's own press does that.
  const migrationSteps = [
    // Community slates, approved templates and featured presentations become library items once (keyed by
    // migratedFrom, so a second run adds nothing). Community slates wait in the review queue.
    {
      id: 'library',
      flag: LIBRARY_MIGRATION,
      run: async () => {
        const report = await migrateCommunitySlates()
        console.log('[library] moved', JSON.stringify({ ...report.created, skipped: report.skipped, failed: report.failed }))
        return report
      },
    },
    // slate-created-001: every slate's creation time as a number, so slates.list sorts the newest slate first (sort
    // "created"). New slates get a number from the save core, so once is enough.
    {
      id: 'slate-created-001',
      flag: SLATE_CREATED_001,
      run: () => normalizeSlateCreated({ slates: Slates.rawCollection(), events: SlateEvents.rawCollection() }),
    },
    // infographic-native (M3): slates made as infographics before native slates become ordinary slates (unlocked
    // page, cited facts, linked credit, v2 provenance); library infographics become slates in the infographic format.
    // Nothing makes a v1 infographic any more, so once is enough; a slate or version that failed runs again next build.
    {
      id: 'infographic-native',
      flag: INFOGRAPHIC_NATIVE,
      run: () => migrateInfographicSlates({ slates: Slates.rawCollection(), items: LibraryItems.rawCollection(), versions: LibraryVersions.rawCollection(), contentHashOf: libraryContentHash, saveCore: slateSaveCore, origin: Meteor.settings.public?.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '') }),
      finished: (report) => !report.failed.length,
    },
    // file-keys-001: every document that may name a stored file gets fileKeys, so the upload-removal check is one
    // indexed query per collection; until it is done the removal sweep waits. Done when no collection failed.
    {
      id: 'file-keys-001',
      flag: FILE_KEYS_001,
      run: () => backfillFileKeys({ references: fileKeyReferences }),
      finished: (report) => !report.failed.length,
    },
  ]
  seedOnce({
    lease: migrationLease, name: 'startup-migrations', build: migrationBuild,
    seed: () => runStartupMigrations({ steps: migrationSteps, settings: migrationSettings }),
    log: (what, error) => console.error('[migrations] lease', what, error?.message || ''),
  }).settled
    .then((out) => { if (out.ran) console.log('[migrations] start-up', JSON.stringify(out)) })
    .catch((error) => console.error('[migrations] start-up', error?.message))
  // Every declared index (server/indexes: launch-indexes-001, the publications', projects, slate API, the sweeps'),
  // made by one server per build under the start-up lease; the others skip once it is done. Beside the start.
  ensureDeclaredIndexes()

  // Initialize kafka consumer
  // runConsumer().catch((error) => {
  //   console.error('Kafka Error:', error);
  // });
})
