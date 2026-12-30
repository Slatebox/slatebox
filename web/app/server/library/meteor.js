// The Meteor side of the shared library: real collections in, the core out (deps.library in
// server/actions/mount.js), plus its indexes and the built-in seed at startup. Everything it wires
// runs without Meteor in the tests (server/library/*.mjs).
import { staffReach } from '../roster/staff-reach-meteor'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Email } from 'meteor/email'
import {
  LibraryEvents, LibraryItems, LibraryVersions, Messages, Permissions, SlatePresentations, Slates,
} from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { createLibraryCore } from './core.mjs'
import { goesWithEndedClass } from '../sharing/ended-class-meteor'
import { seedBuiltins, seedRecipeBuiltins } from './builtins.mjs'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { seedOnce } from '../startup-lease.mjs'
import { syncBriefs } from './briefs.mjs'
import { seedShowcase } from './showcase.mjs'
import { seedCatalogDecks } from './catalog-decks.mjs'
import { readyDecks } from './ready-decks.mjs'
import { pinLatestHere, seedInfographicShowcase } from './infographic-showcase.mjs'
import { seedSecurityTemplates } from './security-pack.mjs'
import { librarySlatesFor, seedLibrarySlates } from './slate-pack.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LibraryCounters } from './counters'
import { countLibraryCopy } from './demand-meteor'
import { migrateCommunity, retireReplacedTemplates } from './migrate.mjs'
import { createRefineAI } from './refine-ai.mjs'
import { infographicsHiddenHere, libraryInfographicsHere, libraryInfographicsOn } from '../../imports/api/common/infographics/flag.mjs'
import { createLibraryNotifier } from './notify.mjs'
import { libraryIntegrations } from './integration-hooks.mjs'
import { libraryRecipes } from './recipe-hooks.mjs'
import { libraryCourses } from './course-hooks.mjs'
import { libraryPackageHooks } from './package-hooks.mjs'
import { librarySync } from './package-meteor'
import req from '../methods/ai/req'
import { runAIAction } from '../metering/context.mjs'
import { aiRefusal, canStartAI } from '../metering/meteor'
import { emailLogoUrl } from '../email/setup'
import { firstNameOf } from '../email/templates.mjs'
import { nudgingEvents } from '../seo/meteor'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { ownTeam } from '../teams/own-team-meteor.js'
import { departedHolds } from '../roster/departed-meteor.js'
import { shownName } from '../../imports/api/common/person-name.mjs'

const raw = (collection) => collection.rawCollection()

// The library's infographics switch (flag.mjs libraryInfographicsOn), published so the page and the server agree.
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.libraryInfographics = { on: libraryInfographicsOn(process.env, Meteor.settings) }

/** A server administrator (the uberMensch claim): who reviews library submissions. */
export const isLibraryReviewer = async (userId) =>
  Boolean(userId && (await Permissions.findOneAsync({ userId, claimId: CONSTANTS.claims.uberMensch._id }, { fields: { _id: 1 } })))

// The name shown as an item's author: the account's own name, never its email address.
async function loadUser(userId) {
  const user = userId && ownTeam.acting(await Meteor.users.findOneAsync(userId, { fields: { _id: 1, teams: 1, orgId: 1, isAnonymous: 1, classroom: 1, 'profile.firstName': 1, 'profile.lastName': 1, 'firstTouch.probe': 1, 'emails.address': 1, 'emails.verified': 1, 'services.google.id': 1, 'services.github.id': 1, 'services.microsoft.id': 1 } }))
  if (!user) return null
  const name = user.isAnonymous ? '' : shownName(user)
  // probe: one of our own test accounts (growth.mjs: marked at first touch, or a made-up .invalid address), whose items
  // never reach a library catalog or package (package-import.mjs)
  const probe = user.firstTouch?.probe === true || (user.emails || []).some((entry) => /\.invalid$/i.test(String(entry?.address || '')))
  // classroom: whether it is a student account (the one sharing rule reads it)
  // unverified: an email address none of whose addresses is verified, and no social sign-in that vouches for it; a
  // presentation or infographic they publish waits in review for the library (open-publish.mjs)
  const emails = user.emails || []
  const social = Boolean(user.services?.google?.id || user.services?.github?.id || user.services?.microsoft?.id)
  const unverified = !user.isAnonymous && emails.length > 0 && !emails.some((entry) => entry?.verified) && !social
  return { _id: user._id, orgId: user.orgId, isAnonymous: Boolean(user.isAnonymous), name, ...(probe && { probe: true }), ...(unverified && { unverified: true }), ...(user.classroom && { classroom: user.classroom }) }
}

// The refine chat of the review panel: the library part's model in Admin → AI control (it follows
// Conversation and edits while nothing is set), counted like any chat turn. One per server: its memory lets Keep apply the proposal it previewed.
const refineWithAI = createRefineAI({
  request: (opts) => req(opts),
  meter: (opts, fn) => runAIAction(opts, fn),
  canUseAI: async (userId) => canStartAI(userId && (await Meteor.users.findOneAsync(userId)), 'library'),
  // The meter's own reason (Pro, balance, today's amount used), said instead of "not set up".
  refusal: async (userId) => aiRefusal(userId && (await Meteor.users.findOneAsync(userId)), 'library'),
})

// The author hears about every decision: in the bell's list, and by email when the server sends mail.
const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)
const notifyAuthor = (appOrigin) => createLibraryNotifier({
  insertMessage: (row) => Messages.insertAsync(row),
  sendEmail: (mail) => (mailAvailable() ? Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', ...mail }) : null),
  loadAuthor: async (userId) => {
    const user = await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1, 'profile.firstName': 1 } })
    return user && { email: user.emails?.[0]?.address, isAnonymous: Boolean(user.isAnonymous), firstName: firstNameOf(user) }
  },
  appOrigin,
  logoUrl: emailLogoUrl,
})

const isTeamAdmin = async (userId, orgId) =>
  Boolean(userId && orgId && (await Permissions.findOneAsync({ userId, orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })) && !(await departedHolds.heldTeam(userId, orgId)))

/** The library core over the app's collections. `shared` is mount.js's deps (save core, slate access, presentations). */
export function createAppLibrary(shared) {
  return createLibraryCore({
    items: raw(LibraryItems),
    versions: raw(LibraryVersions),
    // every publish, unpublish and index decision writes an event: the sitemap's cache is dropped and IndexNow told soon
    events: nudgingEvents(raw(LibraryEvents)),
    counters: raw(LibraryCounters),
    slates: raw(Slates),
    saveCore: shared.saveCore,
    isLibraryReviewer,
    countReviewers: async () => (await Permissions.rawCollection().distinct('userId', { claimId: CONSTANTS.claims.uberMensch._id })).length,
    loadUser,
    isTeamAdmin,
    // a school student's slate: a team admin's right only for present staff on their roster (roster/staff-reach.mjs)
    adminReaches: (userId, slate) => staffReach.slateRight(userId, slate),
    resolveSlateForUser: shared.resolveSlateForUser,
    latestPresentation: shared.latestPresentation,
    publishedPresentation: shared.publishedPresentation,
    copyPresentation: shared.copyPresentation,
    classCopyMark,
    goesWithEndedClass: async (shareId) => {
      const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })
      return Boolean(slate) && goesWithEndedClass(slate._id)
    },
    applyWorkshopOperations: shared.applyWorkshopOperations,
    refineWithAI,
    notify: notifyAuthor(shared.appOrigin || (() => Meteor.settings.public?.baseUrl || '')),
    generateShareId: shared.generateShareId,
    newId: () => Random.id(),
    now: Date.now,
    appOrigin: shared.appOrigin,
    samples: catalogSamples,
    // (slateSound is set after the library is made: mount.js)
    keepSound: (slate, userId, sound) => shared.slateSound?.keep(slate, userId, sound),
    // deps.suggestions is set once the agents' suggestion store starts (server/agents/suggestions-meteor.js).
    // Suggested integrations: filled by enterprise code where it runs (integration-hooks.mjs), else none.
    integrations: libraryIntegrations,
    // Banked recipes: filled by enterprise code where recipes run (recipe-hooks.mjs), else none.
    recipes: libraryRecipes,
    // Courses: filled by the learn code at start (course-hooks.mjs).
    courses: libraryCourses,
    // Infographics: listed, published, opened, copied and brought in everywhere, Cloud and self-host alike, unless the
    // operator turns the library's side off (SLATEBOX_LIBRARY_INFOGRAPHICS=0); making one still needs SLATEBOX_INFOGRAPHICS.
    infographics: libraryInfographicsHere,
    infographicsHidden: infographicsHiddenHere,
    // Library packages: signing, course sources, pictures and the Slatebox library (package-meteor.js, learn/meteor.js).
    packages: libraryPackageHooks,
    // each copy, add and branch counted for Admin › Library review › Demand (demand-meteor.js)
    countCopy: countLibraryCopy,
    agentsPaused: async (slateId) => Boolean(shared.suggestions && (await shared.suggestions.controlsOf(slateId))?.paused),
  })
}

export { librarySync }

/** The library's indexes (spec §2.1-2.3). */
export async function ensureLibraryIndexes() {
  const items = raw(LibraryItems)
  await items.createIndex({ status: 1, kind: 1, category: 1, publishedAt: -1 })
  await items.createIndex({ authorId: 1, status: 1, updatedAt: -1 })
  await items.createIndex({ reviewStatus: 1, submittedAt: 1 }, { partialFilterExpression: { reviewStatus: { $type: 'string' } } })
  await items.createIndex({ slug: 1 }, { unique: true })
  await items.createIndex({ builtinId: 1 }, { unique: true, sparse: true })
  await items.createIndex({ migratedFrom: 1 }, { unique: true, sparse: true })
  await items.createIndex({ kind: 1, sourceShareId: 1, authorId: 1 })
  // an item brought in from a library package, found again by where it came from (package-import.mjs)
  await items.createIndex({ 'provenance.upstream.itemId': 1, origin: 1 }, { partialFilterExpression: { origin: 'imported' } })
  await raw(LibraryVersions).createIndex({ itemId: 1, n: 1 }, { unique: true })
  await raw(LibraryEvents).createIndex({ itemId: 1, at: 1 })
  await raw(LibraryEvents).createIndex({ type: 1, 'actor.userId': 1, at: -1 })
  // A day's allowance is gone two days later; a "used by" mark stays.
  await raw(LibraryCounters).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { kind: 'limit' } })
}


/** The built-in catalogue entries as library items, refreshed at every start. */
export function seedLibraryBuiltins() {
  return seedBuiltins({ items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), samples: catalogSamples, newId: () => Random.id() })
}

/** The recipes Slatebox puts in the library, where recipes run (enterprise/server/recipes/meteor.js calls it once its hooks are set). */
export function seedLibraryRecipes(check) {
  return seedRecipeBuiltins({ items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id(), check })
}

// The editorial list changes independently of an app release. One Cloud
// replica checks per minute, off the startup and player request paths.
export function startBriefPublisher(lease) {
  if (!isCloudEdition(Meteor.settings) || String(Meteor.settings.public.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '') !== 'https://app.slatebox.com') return
  const stores = { items: raw(LibraryItems), versions: raw(LibraryVersions), events: nudgingEvents(raw(LibraryEvents)), newId: () => Random.id() }
  const tick = async () => {
    try {
      await seedOnce({ lease, name: 'brief-presentations', build: String(Math.floor(Date.now() / 60000)),
        seed: () => syncBriefs(stores), giveUpMs: 0 }).settled
    } catch (error) {
      console.error('[library] brief presentations', error.message)
    } finally {
      Meteor.setTimeout(tick, 60000)
    }
  }
  void tick()
}

/** The presentations Slatebox built (the site's six) as published library items, refreshed at every start. */
export function seedLibraryShowcase() {
  return seedShowcase({ items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id() })
}

/**
 * The catalog decks (library-decks/: the Lapsus$ story, NIST CSF 2.0, passkeys; web app risks 2025, GOV.UK principles,
 * the Scrum Guide) as library presentations, refreshed at
 * every start. Held decks are seeded on previews (dev, test, stage) only; production and self-hosted servers unpublish them.
 */
export function seedLibraryCatalogDecks() {
  return seedCatalogDecks({ ready: readyDecks(), items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id(), apply: applyPlanToJSON, env: Meteor.settings.public?.env })
}

/**
 * The built-in infographics (library-infographics/) as library infographics, refreshed at every start, where the library
 * holds infographics. Held ones are seeded on previews (dev, test, stage) only; production and self-hosted servers unpublish them.
 */
export function seedLibraryInfographics() {
  // hidden by the one switch (flag.mjs infographicsVisible): leave every built-in as it is (nothing unpublished), so
  // turning them visible again needs no re-seed
  if (infographicsHiddenHere()) return Promise.resolve({ created: [], updated: [], unchanged: [], unpublished: [], skipped: [], hidden: true })
  // the credit on each built-in links to its page here; the pin holds what posters show until it is bumped
  const origin = Meteor.settings.public?.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
  return seedInfographicShowcase({ items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id(), apply: applyPlanToJSON, env: Meteor.settings.public?.env, on: libraryInfographicsHere, origin, pin: pinLatestHere() ? 'latest' : 'hold' })
}

/** The product-security templates (threat model, CRA Annex VII, FDA views) as published library slates, refreshed at every start. */
export function seedLibrarySecurity() {
  return seedSecurityTemplates({ items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id(), apply: applyPlanToJSON })
}

/** The templates a built-in component replaced (migrate.mjs REPLACED_TEMPLATES), taken out of the library at every start. */
export function retireLibraryReplaced() {
  return retireReplacedTemplates({ items: raw(LibraryItems), events: raw(LibraryEvents), newId: () => Random.id() })
}

/** The slates Slatebox built for each library category (library-slates/), as published library slates, refreshed at every start. */
export async function seedLibrarySlatePack() {
  const slates = await librarySlatesFor(process.env, Meteor.settings)
  return seedLibrarySlates({ slates, items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents), newId: () => Random.id(), apply: applyPlanToJSON })
}

/** Community slates, templates and featured presentations as library items (QUEUE runs it at startup). */
export async function migrateCommunitySlates({ dryRun = false } = {}) {
  const master = await Meteor.users.findOneAsync({ isMasterUser: true }, { fields: { _id: 1 } })
  return migrateCommunity({
    slates: raw(Slates), presentations: raw(SlatePresentations), items: raw(LibraryItems), versions: raw(LibraryVersions), events: raw(LibraryEvents),
    userName: async (userId) => (await loadUser(userId))?.name || 'A Slatebox user', masterUserId: master?._id ?? null,
    newId: () => Random.id(), dryRun,
  })
}
