// The MCP tool lists stay as they are while the directories review them (2026-12-21): what
// /mcp lists with its instructions, /mcp?tools=all, and the directory profile (/mcp/apps), on the open source
// registry and on the full Cloud one, with 3D (SLATEBOX_3D, solids/flag.mjs) off and on. The hashes below were
// recorded on v2.70.9 (a class's sign-in cards ask whether they printed), which has no line of 3D.
//
// A red test here means an agent, or a directory's reviewer, would be shown another list. If 3D work caused it, undo
// that: 3D reaches agents through the plan's own type (which the lists point to describe for) and exec, never
// through a list. If a list changed on purpose for another reason, and the reviewers may see it, record it again:
//   node scripts/mcp-lists-frozen.test.mjs --record
import './enterprise-resolve.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { enterpriseActions } from './advertised-surface.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { buildClientManifest, instructionsFor, listedManifest, listedTools, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { DIRECTORY_INSTRUCTIONS, directoryTools } = await import('../web/app/server/mcp/directory.mjs')

// Recorded on v2.70.9. "every feature on" also turns on what ships behind another switch (infographics, Join by
// phone, SharePoint and OneDrive), so a server that has those on is held too.
const RECORDED = {
  'open source, as shipped': {
    '/mcp': '5d93678b9c1bd247bea6527dbf20b8e57449a57dba664c7b084d08c256b25779',
    '/mcp?tools=all': 'ebc9cac3e8ea270229775ff08d24ae651948cefde159c2e73cb3b603ce6e673c',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'open source, every feature on': {
    '/mcp': '5d93678b9c1bd247bea6527dbf20b8e57449a57dba664c7b084d08c256b25779',
    '/mcp?tools=all': 'b45a0a092f02d5aced3b4be0786aaadacbb0336569f68cf4439a8f034f1dc631',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'Cloud, as shipped': {
    '/mcp': 'adf5a4f72d28ba2d5753f1ca0ee45e0a2c3f130e0f944d855ca91664aec27753',
    '/mcp?tools=all': 'f5aff55c5003b4b19ffb7a0d1b716a49444e4ad15961eeda1c5519f9ef500719',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'Cloud, every feature on': {
    '/mcp': 'adf5a4f72d28ba2d5753f1ca0ee45e0a2c3f130e0f944d855ca91664aec27753',
    '/mcp?tools=all': 'e45e55849c8134b300699028af447ff61ea3d75eb3e11e79676949f3fced42c1',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
}

const EDITIONS = { 'open source': () => [], Cloud: () => enterpriseActions('cloud') }
const FEATURES = { 'as shipped': {}, 'every feature on': { infographics: true, rooms: true, microsoftImport: true } }

// What a server started with this flag answers, built the way server/mcp/meteor.js builds it.
function listsOf(extraActions, features, on) {
  const before = process.env.SLATEBOX_3D
  if (on) process.env.SLATEBOX_3D = '1'
  else delete process.env.SLATEBOX_3D
  try {
    const registry = createAppRegistry({ extraActions, ...features })
    const tools = renderExecTool(listedManifest(buildClientManifest(registry), registry.turnedOn))
    return {
      '/mcp': { tools: listedTools(tools, { typed: 'core' }), instructions: instructionsFor(tools, 'core') },
      '/mcp?tools=all': { tools: listedTools(tools, { typed: 'all' }), instructions: instructionsFor(tools, 'all') },
      '/mcp/apps': { tools: directoryTools(tools).map(({ served }) => served), instructions: DIRECTORY_INSTRUCTIONS },
    }
  } finally {
    if (before === undefined) delete process.env.SLATEBOX_3D
    else process.env.SLATEBOX_3D = before
  }
}
const hashOf = (list) => createHash('sha256').update(JSON.stringify(list)).digest('hex')
const cases = Object.entries(EDITIONS).flatMap(([edition, extra]) => Object.entries(FEATURES).map(([words, features]) => ({ name: `${edition}, ${words}`, extra: extra(), features })))

if (process.argv.includes('--record')) {
  for (const { name, extra, features } of cases)
    console.log(`  '${name}': ${JSON.stringify(Object.fromEntries(Object.entries(listsOf(extra, features, false)).map(([list, value]) => [list, hashOf(value)])), null, 4).replace(/"/g, "'").replace(/\n\}/, ',\n  }').replace(/'\n/, "'\n")},`)
} else {
  for (const { name, extra, features } of cases)
    for (const on of [false, true])
      test(`the MCP lists are as recorded: ${name}, 3D ${on ? 'on' : 'off'}`, () => {
        const lists = listsOf(extra, features, on)
        for (const [list, value] of Object.entries(lists)) {
          assert.ok(value.tools.length > 1 && value.instructions.length > 100, `${list} lists something`)
          assert.equal(hashOf(value), RECORDED[name]?.[list], `${list} changed for ${name} with 3D ${on ? 'on' : 'off'}`)
        }
      })
}
