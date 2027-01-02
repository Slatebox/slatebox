// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Recipes: agents that keep a project's slates up to date for a person, on a schedule, on their
// integrations' events, by hand or from a webhook. registerRecipes(api, context) is called once from
// enterprise/server/index.js. Nothing is added while settings.recipes.off is set (no actions, no
// routes, no workers). On a self-hosted install the code is here but stays off until an admin turns
// it on in Admin › Recipes (the install switch, store.mjs settings).
//
// Built-in recipes and vendors: each adds one line to RECIPE_MODULES or VENDOR_FACTORIES (and its
// manifest to enterprise/common/recipes/catalog.mjs).
//   recipe module   { manifest: defineRecipe({...}), run: async (ctx) => ({ desired, writes?, retire?, summary }) }
//                   (retire: write keys whose waiting approval cards are no longer current)
//   vendor factory  (deps) => { name, session(instance, { signal, budget }), routes(), matchInstances(event),
//                               perform(write, { instance, grant, signal }), checkHardLimits(write) }
/* eslint-disable no-console */
import { recipeActions } from './actions.mjs'
import { installActions } from './install-actions.mjs'
import { setRecipeHooks } from '/server/recipes-hooks.mjs'
import { createPublicView } from './public-view.mjs'
import { createKeptSlates } from './kept-slates.mjs'
import { createRecipeLog } from './team-log.mjs'
import slackDecisionLog from '../../recipes/slack-decision-log/index.mjs'
import slackTimeline from '../../recipes/slack-timeline/index.mjs'
import slackConcepts from '../../recipes/slack-concepts/index.mjs'
import slackDigest from '../../recipes/slack-digest/index.mjs'
import googleSheetBoard from '../../recipes/google-sheet-board/index.mjs'
import googleDesignDoc from '../../recipes/google-design-doc/index.mjs'
import sharepointDiagram from '../../recipes/sharepoint-diagram/index.mjs'
import webhookRender from '../../recipes/webhook-render/index.mjs'
import projectIndex from '../../recipes/project-index/index.mjs'
import githubArchitecture from '../../recipes/github-architecture/index.mjs'
import githubInfrastructure from '../../recipes/github-infrastructure/index.mjs'
import githubPrImpact from '../../recipes/github-pr-impact/index.mjs'
import githubMermaidSync from '../../recipes/github-mermaid-sync/index.mjs'
import linearRoadmap from '../../recipes/linear-roadmap/index.mjs'
import linearCycleBoard from '../../recipes/linear-cycle-board/index.mjs'
import linearReleaseMap from '../../recipes/linear-release-map/index.mjs'
import custom from '../../recipes/custom/index.mjs'
import { createRecipeFor } from './recipe-for.mjs'
import { slackVendorFactory } from './vendors/slack/factory.mjs'
import { googleVendorFactory } from './vendors/google/factory.mjs'
import { githubVendorFactory } from './vendors/github/factory.mjs'
import { githubAppActions } from './vendors/github/actions.mjs'
import { linearVendorFactory } from './vendors/linear/factory.mjs'
import { cloudsVendorFactory } from './vendors/clouds/factory.mjs'
import { microsoftVendorFactory } from './vendors/microsoft/factory.mjs'
import { recipesWithSwitch } from '../microsoft/switch.mjs'
import { microsoftImportOn } from '/imports/api/common/microsoft-import/flag.mjs'

export const RECIPE_MODULES = Object.freeze([
  githubArchitecture, githubInfrastructure, githubPrImpact, githubMermaidSync, // GitHub (the Slatebox GitHub App; infrastructure reads the clouds a person connects too)
  linearRoadmap, linearCycleBoard, linearReleaseMap, // Linear (its API, as the person; the release map reads GitHub too)
  slackDecisionLog, slackTimeline, slackConcepts, slackDigest, // Slack (one channel ledger)
  googleSheetBoard, googleDesignDoc, // Google (drive.file)
  sharepointDiagram, // Microsoft (SharePoint and OneDrive, Graph read only)
  webhookRender, projectIndex, // any system; the project itself
  custom, // built from words: each instance runs its own spec (recipe-for.mjs), never listed in the catalog
])

export const VENDOR_FACTORIES = Object.freeze([
  githubVendorFactory,
  slackVendorFactory,
  googleVendorFactory,
  linearVendorFactory,
  cloudsVendorFactory,
  microsoftVendorFactory,
])

// Which recipe an instance runs: a built-in by id, or its own spec compiled (recipeId custom).
export const recipeFor = createRecipeFor(RECIPE_MODULES)
// The catalog lists the built-ins people add as they are; a recipe built from words starts from words (recipes.draft).
export const CATALOG = Object.freeze(RECIPE_MODULES.filter((m) => m !== custom))
export const catalog = () => CATALOG.map((m) => m.manifest)

const readRaw = (req, limit) => new Promise((resolve, reject) => {
  if (Buffer.isBuffer(req.body)) return resolve(req.body)
  const chunks = []
  let size = 0
  req.on('data', (chunk) => {
    size += chunk.length
    if (size > limit) {
      reject(Object.assign(new Error('too large'), { status: 413 }))
      req.destroy?.()
      return
    }
    chunks.push(chunk)
  })
  req.on('end', () => resolve(Buffer.concat(chunks)))
  req.on('error', reject)
})

const send = (res, status, body, headers = {}) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(JSON.stringify(body))
}

/** What an entry the runtime records becomes in the activity log (server/audit). */
export function auditEntry({ action, instance = null, project = null, orgId = null, server = false, details = {} }) {
  if (server) return { scope: 'server', action, target: { type: 'recipe', id: 'install', name: 'Recipes' }, details }
  return {
    action,
    ...(instance && { target: { type: 'recipe', id: instance._id, name: instance.name } }),
    ...(!instance && project && { target: { type: 'recipe', id: String(project), name: 'Project webhooks' } }),
    ...(instance?.orgId && { orgId: instance.orgId }),
    ...(!instance && orgId && { orgId }),
    details: Object.fromEntries(Object.entries(details).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 120) : v])),
  }
}

export function registerRecipes(api, context) {
  if (context?.settings?.recipes?.off) return
  let started = null
  // SharePoint and OneDrive's switch (settings.connectors.microsoftImport.enabled, off by default): off, its recipe and
  // its vendor are left out (microsoft/switch.mjs).
  const builtins = recipesWithSwitch({ recipeFor, catalog, vendorFactories: VENDOR_FACTORIES }, () => microsoftImportOn(context?.settings))
  const starting = () => Object.assign(new Error('Recipes are starting. Try again in a moment.'), { status: 409, code: 'starting' })
  const running = () => {
    if (!started) throw starting()
    return started.service
  }
  api.addActions(recipeActions(running))
  // The install wizard (/recipes/install/:key): people in the app only.
  api.addActions(installActions(() => {
    if (!started) throw starting()
    return started.install
  }))
  // Admin › AI control › Integration apps › GitHub App, and the installations a person may pick for a recipe.
  api.addActions(githubAppActions(() => started?.vendors.get('github') || null))
  // A recipe's inbound webhook: its signed body, read raw (server/raw-body-paths.mjs).
  api.addRoute({
    method: 'POST',
    path: '/hooks/recipes/:hookId',
    async handler(req, res) {
      if (!started) return send(res, 503, { error: { code: 'starting', message: 'Recipes are starting. Try again in a moment.' } }, { 'Retry-After': '10' })
      try {
        const rawBody = await readRaw(req, 256 * 1024 + 1)
        const out = await started.inbound.handle({ hookId: req.params?.hookId, headers: req.headers, rawBody })
        return send(res, out.status, out.body, out.headers)
      } catch (error) {
        if (error?.status === 413) return send(res, 413, { error: { code: 'too_large', message: 'The body is over 256 KB.' } })
        console.warn('[recipes] inbound failed', error?.message)
        return send(res, 500, { error: { code: 'internal_error', message: 'The request could not be completed.' } })
      }
    },
  })
  // The vendors' own routes (GitHub App events, Drive pings), each checking its vendor's signature.
  // (every vendor's routes stay mounted: one not started, such as Microsoft's while its switch is off, answers 404)
  for (const factory of VENDOR_FACTORIES) {
    for (const route of factory.routes?.() || []) {
      api.addRoute({
        method: route.method,
        path: route.path,
        async handler(req, res) {
          if (!started) return send(res, 503, { error: { code: 'starting', message: 'Recipes are starting.' } }, { 'Retry-After': '10' })
          const vendor = started.vendors.get(route.vendor)
          const handler = vendor?.routes?.().find((r) => r.path === route.path && r.method === route.method)?.handler
          if (!handler) return send(res, 404, { error: { code: 'not_found', message: 'Not found.' } })
          const rawBody = route.raw ? await readRaw(req, 1024 * 1024) : undefined
          if (rawBody) req.rawBody = rawBody
          // A vendor's event names what it is about ({ installationId, repo, ... }); the vendor says
          // which instances that matches (matchInstances), and the runtime triggers or pauses them.
          const selectorOf = (match) => (vendor.matchInstances ? vendor.matchInstances(match) : match)
          return handler(req, res, {
            rawBody,
            trigger: (match, event) => started.trigger(selectorOf(match), event),
            pause: (match, state) => started.pause(selectorOf(match), state),
          })
        },
      })
    }
  }
  api.onStartup(async () => {
    if (!context.projects) {
      console.warn('[recipes] this server has no projects (context.projects): recipes stay off')
      return
    }
    const { startRecipes } = await import('./meteor.js')
    started = startRecipes({
      via: context.via, isUnlocked: context.isUnlocked || (() => true), projects: context.projects, recipeFor: builtins.recipeFor, catalog: builtins.catalog, vendorFactories: builtins.vendorFactories,
      // a member's own recipe never names its repository in the team's log (team-log.mjs)
      audit: createRecipeLog({
        entryOf: auditEntry, openToTeam: (projectId) => context.projects.openToTeam(projectId), labelOf: (instance) => builtins.recipeFor(instance)?.manifest?.label || null,
        write: async (entry, options) => api.audit(entry, options).catch?.(() => {}),
      }),
    })
    // The app tells recipes when a person loses access (removed from a team, unshared, account deleted).
    // and of every slate save (a recipe's sync map: slate_saved runs, slate-saves.mjs)
    // and whether a Living architecture slate opens for anyone with its link (public-view.mjs)
    setRecipeHooks({ ownerLostAccess: (userId, projectId = null) => started.service.ownerLostAccess(userId, projectId), slateSaved: (save) => started.slateSaves.slateSaved(save), publicView: createPublicView({ instances: started.store.instances }), keptSlates: createKeptSlates({ instances: started.store.instances }) })
  })
}
