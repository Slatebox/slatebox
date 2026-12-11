// The public course catalog on this server (server/learn/public-catalog.mjs) over the app's collections, and its share
// pictures (server/learn/course-og.mjs): deps.publicCatalog for the courses.* reads (server/actions/mount.js) and the
// routes /library/<slug>/og.png and /c/<slug>.
//
// courseRatings is read through the driver (the publish and rating unit owns the collection); a server that keeps no
// ratings yet reads an empty collection, so ratings simply add nothing to Trending.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { LibraryItems, LibraryVersions } from '../../imports/api/common/models'
import { SCENES } from '../../imports/api/common/infographics/kit/index.mjs'
import { LearnCertificates, LearnEnrollments, LearnProgress, learn, linkedInOrganizationId } from './meteor'
import { createPublicCatalog } from './public-catalog.mjs'
import { cachedPublished, createCourseOg, mountCourseRoutes } from './course-og.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { createBudget } from '../attestations/routes.mjs'
import { clientAddress } from '../actions/http.mjs'
import { createInfographicOg } from '../library/infographic-og.mjs'
import { libraryInfographicsHere } from '../../imports/api/common/infographics/flag.mjs'
import { createPresentationOg } from '../library/presentation-og.mjs'
import { countSharePicture } from '../library/demand-meteor'
import { createStills } from '../library/presentation-stills.mjs'

const appOrigin = () => (Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
// the marketing site holds a course's canonical page on Slatebox Cloud; a self-hosted server has none
const siteOrigin = () => (Meteor.settings.public?.env === 'selfhost' ? null : (Meteor.settings.public?.marketingOrigin || 'https://slatebox.com'))

export const publicCatalog = createPublicCatalog({
  items: LibraryItems.rawCollection(),
  versions: LibraryVersions.rawCollection(),
  enrollments: LearnEnrollments.rawCollection(),
  progress: LearnProgress.rawCollection(),
  certificates: LearnCertificates.rawCollection(),
  ratings: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('courseRatings'),
  scenes: SCENES,
  // the quick recalls due (courses.recall, server/learn/enrollments.mjs), when this server has them: the one source of
  // a recall's day, so Continue learning and the course page never disagree
  recalls: (principal) => (typeof learn.enrollments?.recall === 'function' ? learn.enrollments.recall(principal, {}) : null),
  // how far the learner is and the stop they left, as the course slate's player keeps it (learn.mine)
  places: (principal) => (typeof learn.enrollments?.mine === 'function' ? learn.enrollments.mine(principal) : null),
  appOrigin,
  siteOrigin,
  linkedInOrganizationId,
})

const courseOg = createCourseOg({
  catalog: publicCatalog,
  render: async (svg) => (await renderSvgToPng(svg, { density: 72, timeoutMs: 15000, maxInputBytes: 2 * 1024 * 1024, limitInputPixels: 4e6, waitMs: 8000 })).png,
})

// A published infographic's share picture (library/infographic-og.mjs): the route answers a course's first, then this.
const infographicOg = createInfographicOg({
  items: LibraryItems.rawCollection(),
  versions: LibraryVersions.rawCollection(),
  render: async (svg) => (await renderSvgToPng(svg, { density: 72, timeoutMs: 15000, maxInputBytes: 4 * 1024 * 1024, limitInputPixels: 4e6, waitMs: 8000 })).png,
  on: libraryInfographicsHere,
})
// A published presentation's share picture (library/presentation-og.mjs): Slatebox's own decks use the captured still
// of their first step (private/library-og, read as a private asset), any other deck a cover drawn from it.
const presentationOg = createPresentationOg({
  items: LibraryItems.rawCollection(),
  versions: LibraryVersions.rawCollection(),
  render: async (svg) => (await renderSvgToPng(svg, { density: 72, timeoutMs: 15000, maxInputBytes: 4 * 1024 * 1024, limitInputPixels: 4e6, waitMs: 8000 })).png,
  still: createStills({ readFile: async (path) => { try { return Buffer.from(await Assets.getBinaryAsync(path)) } catch { return null } } }), // eslint-disable-line no-undef
})
const libraryOg = { picture: async (slug) => (await courseOg.picture(slug)) || (await infographicOg.picture(slug)) || presentationOg.picture(slug) }

/** GET /library/<slug>/og.png, GET /c/<slug> and GET /i/<slug> on the app's express app. */
export function mountPublicCourseRoutes(app) {
  // the caller's own address behind the proxies in front of the app (as /api/v1 counts it)
  const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0
  // /c/<slug> redirects only a published library item; anything else (a class code) is the app's ClassJoin
  const published = cachedPublished((slug) => LibraryItems.rawCollection().findOne({ slug, status: 'published' }, { projection: { _id: 1 } }))
  mountCourseRoutes(app, { og: libraryOg, published, addressOf: (req) => clientAddress(req, forwardedCount), allowed: createBudget(), onShared: countSharePicture })
}
