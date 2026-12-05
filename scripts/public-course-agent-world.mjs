// The world the public course agent tests run in (public courses u11, owner 2026-12-04: MCP, the CLI and the API
// build a full course end to end; nothing is web-only). An MCP client on the directory profile (/mcp/apps, typed tools
// only) and on /mcp drives the real actions, the real exec gate (publishing and taking down are held for the person),
// the real course builder (public-builder.mjs) with a stand-in model and a stand-in web of confirmable pages
// (public-builder-fixture.mjs), the real publish path (public-publish.mjs: the quality gate, the policy, the course
// compiled by compileCourse() into real slates by course-publish.mjs) and the library's own take-down. The course is
// always slates: the preview and the published course are compileCourse() slates with a smart component board for
// every poll, prediction and question.
import express from 'express'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { mountMcp } from '../web/app/server/mcp/endpoint.mjs'
import { DIRECTORY_PATH } from '../web/app/server/mcp/directory.mjs'
import { DIRECTORY_SCOPES } from '../web/app/server/oauth/core.mjs'
import { createSlateViews, viewParentActive } from '../web/app/server/mcp/slate-view.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { createPublicCoursePublisher, publishedCourseView } from '../web/app/server/learn/public-publish.mjs'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { memoryMongo } from './memory-mongo.mjs'
import { courseSlateWorld } from './public-course-fixture.mjs'
import { DRAFT, NOW, varied, world as builderWorld } from './public-builder-fixture.mjs'

// The stand-in model's draft with a second exhibit in the Apollo section (two moments of one section are two rooms on
// its slate), so the course clears the quality gate for 10 minutes (3 exhibits, 12 steps, 2 sections): the gate is real.
export const GATE_DRAFT = (() => {
  const draft = structuredClone(DRAFT)
  draft.sections[1].steps.splice(2, 0, { kind: 'exhibit', title: 'The Apollo program begins', when: '1961', artifactIds: ['a2'], whatChanged: 'The United States set out to land people on the Moon.', whyItMattered: 'It turned the race into a plan with a date.', scene: 'growth-summit', alt: 'Mountains under a clear sky' })
  // and no video, so it plays in about 12 minutes
  draft.sections[1].steps = draft.sections[1].steps.filter((step) => step.kind !== 'video')
  // its interactions picked for what they teach (varied), as the draft tool writes them
  return varied(draft)
})()

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
}
const ORIGIN = 'https://app.slatebox.test'
// Only what a /mcp/apps grant can hold (oauth/core.mjs refuses any other scope for the directory resource): the whole
// course is built with these, on the directory profile, on /mcp and from the CLI.
const SCOPES = [...DIRECTORY_SCOPES]

/** The app's actions over in-memory stores, with the course builder, the publish path and the library wired as mount.js wires them. */
export async function courseAgentWorld(t, { builder: builderOptions = {} } = {}) {
  const drafts = memoryMongo()
  const slateWorld = courseSlateWorld({ now: () => NOW.getTime() })
  // the library's course hook as server/learn/meteor.js sets it: a course taken down has its slates made private
  const courses = () => ({ preview: async () => null, start: async () => null, setReadable: (itemId, readable) => slateWorld.publisher.setReadable(itemId, readable) })
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 3000, wallMs: 15000 }, library: { courses } })
  t.after(() => world.close())
  await world.libraryReady
  const { builderDeps: extraDeps = {}, ...restOptions } = builderOptions
  const built = builderWorld({ drafts, builderDeps: { slatePreview: slateWorld.publisher, appOrigin: () => ORIGIN, ...extraDeps }, ...restOptions })
  const lib = world.library
  let n = 0
  const publisher = createPublicCoursePublisher({
    items: lib.items, versions: lib.versions, events: lib.events, secrets: libraryCollection(), drafts,
    newId: () => `course${++n}`, now: () => NOW.getTime(), appOrigin: () => ORIGIN,
    loadUser: async (userId) => ({ _id: userId, name: userId === 'owner' ? 'Ada Lovelace' : '', isAnonymous: false }),
    caps: { takePublish: async () => {} }, verifier: null, slates: slateWorld.publisher,
    prepare: (principal, draftId, options = {}) => built.builder.forPublish(principal, { draftId, ...options }),
  })
  world.deps.appOrigin = () => ORIGIN
  world.deps.publicCourseBuilder = built.builder
  world.deps.publicCourses = {
    publish: (p, i) => publisher.publish(p, i), setVisibility: (p, i) => publisher.setVisibility(p, i),
    check: (p, i) => publisher.check(p, i), mine: (p, i) => publisher.mine(p, i), ownCourse: (p, id) => publisher.ownCourse(p, id),
    // show_course on a published course, wired as server/learn/public-courses-meteor.js wires it
    view: publishedCourseView({ viewSource: (p, i) => publisher.viewSource(p, i), slates: slateWorld.slates, presentations: slateWorld.presentations }),
  }
  world.deps.slateViews = createSlateViews({ collection: memoryCollection(), parentActive: viewParentActive({ apiTokens: world.tokens, users: world.users }) })
  const app = express()
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: world.authenticate, appOrigin: ORIGIN, version: '1.0',
    views: { views: world.deps.slateViews, readSlate: async () => null, draw: () => null, minIntervalMs: 0 },
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
  })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const { token } = await world.mint(SCOPES, 'owner')
  const connect = async (path = DIRECTORY_PATH) => {
    const client = new Client({ name: 'course-agent', version: '1.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    t.after(() => client.close())
    return client
  }
  return { world, drafts, slateWorld, built, publisher, lib, connect, token }
}

/** One MCP tool call: a completed call's result, or the whole structured answer when it was held or refused. */
export async function call(client, name, args) {
  const answer = await client.callTool({ name, arguments: args })
  const out = answer.structuredContent
  return out?.status === 'completed' ? out.result : out
}

