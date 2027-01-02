// The MCP tool lists stay as they are while the directories review them (2026-12-21): what
// /mcp lists with its instructions, /mcp?tools=all, and the directory profile (/mcp/apps), on the open source
// registry and on the full Cloud one, with 3D (SLATEBOX_3D, solids/flag.mjs) off and on, and with it the design studio
// (SLATEBOX_DESIGN, design/flag.mjs), and with neither named, as an ordinary server starts. The hashes below were
// recorded on v2.70.9 (a class's sign-in cards ask whether they printed), which has no line of 3D or of the design studio; those of
// /mcp?tools=all again on v2.70.16 (list_slate_versions says when a version is kept) and for the team tabletops
// (scenario, round and decision inputs and the rules for participation credit), and once a version is kept when many notes are removed at once
// (the texts of list_slate_versions and restore_slate_version), and in Cloud on v2.104 (Google Cloud and Azure among the cloud connections), and with every feature on once an
// infographic is always drawn (2027-01-02: the texts of create_infographic, plan_infographic and update_infographic, nothing else; and again once create_infographic and update_infographic take the sources a person gives). The default and directory lists are unchanged.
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
import { picturesOn } from './pictures-on.mjs'

const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
const { buildClientManifest, instructionsFor, listedManifest, listedTools, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { DIRECTORY_INSTRUCTIONS, directoryTools } = await import('../web/app/server/mcp/directory.mjs')

// Recorded on v2.70.9. "every feature on" also turns on what ships behind another switch (infographics, Join by
// phone, SharePoint and OneDrive, the design studio, photos by link), so a server that has those on is held too.
const RECORDED = {
  'open source, as shipped': {
    '/mcp': '5d93678b9c1bd247bea6527dbf20b8e57449a57dba664c7b084d08c256b25779',
    '/mcp?tools=all': '5b0c7a75ed4054a31eda315117c35ac9329c09d868d7ca527add351ebcd67f3a',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'open source, every feature on': {
    '/mcp': '5d93678b9c1bd247bea6527dbf20b8e57449a57dba664c7b084d08c256b25779',
    '/mcp?tools=all': '88bf8c580f2d6096b1bbfbb69324288f24d964c5e5cfe0872d4504c49e5a4114',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'Cloud, as shipped': {
    '/mcp': 'adf5a4f72d28ba2d5753f1ca0ee45e0a2c3f130e0f944d855ca91664aec27753',
    '/mcp?tools=all': 'a127693d5fef3467dc1dcf473781d5b5000d5ea8a3d7841f9cd4413e18d0aa25',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
  'Cloud, every feature on': {
    '/mcp': 'adf5a4f72d28ba2d5753f1ca0ee45e0a2c3f130e0f944d855ca91664aec27753',
    '/mcp?tools=all': 'c3d2f0911c746cefbd68cb5b418eee84576f61cc7e4739f573c921334c054a05',
    '/mcp/apps': '946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd',
  },
}

const EDITIONS = { 'open source': () => [], Cloud: () => enterpriseActions('cloud') }
const FEATURES = { 'as shipped': {}, 'every feature on': { infographics: true, rooms: true, microsoftImport: true, design: true, photoLinks: true } }

// What a server started with this flag (undefined: with nothing set) answers, built the way server/mcp/meteor.js builds it.
function listsOf(extraActions, features, on) {
  // the design studio's setting and the museums' pictures' move no list either (their new inputs are heldInputs, their new tools heldTool)
  const flags = ['SLATEBOX_3D', 'SLATEBOX_DESIGN'], before = flags.map((name) => process.env[name])
  for (const name of flags) if (on === undefined) delete process.env[name]; else process.env[name] = on ? '1' : '0' // (3D is on where nothing is said)
  const pictures = on ? picturesOn() : () => {}
  try {
    const registry = createAppRegistry({ extraActions, ...features })
    const tools = renderExecTool(listedManifest(buildClientManifest(registry), registry.turnedOn))
    return {
      '/mcp': { tools: listedTools(tools, { typed: 'core' }), instructions: instructionsFor(tools, 'core') },
      '/mcp?tools=all': { tools: listedTools(tools, { typed: 'all' }), instructions: instructionsFor(tools, 'all') },
      '/mcp/apps': { tools: directoryTools(tools).map(({ served }) => served), instructions: DIRECTORY_INSTRUCTIONS },
    }
  } finally {
    pictures()
    flags.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i] })
  }
}
const hashOf = (list) => createHash('sha256').update(JSON.stringify(list)).digest('hex')
const cases = Object.entries(EDITIONS).flatMap(([edition, extra]) => Object.entries(FEATURES).map(([words, features]) => ({ name: `${edition}, ${words}`, extra: extra(), features })))

if (process.argv.includes('--record')) {
  for (const { name, extra, features } of cases)
    console.log(`  '${name}': ${JSON.stringify(Object.fromEntries(Object.entries(listsOf(extra, features, false)).map(([list, value]) => [list, hashOf(value)])), null, 4).replace(/"/g, "'").replace(/\n\}/, ',\n  }').replace(/'\n/, "'\n")},`)
} else {
  for (const { name, extra, features } of cases)
    for (const [words, on] of [['off', false], ['on', true], ['as nothing set leaves them', undefined]])
      test(`the MCP lists are as recorded: ${name}, 3D and the design studio ${words}`, () => {
        const lists = listsOf(extra, features, on)
        for (const [list, value] of Object.entries(lists)) {
          assert.ok(value.tools.length > 1 && value.instructions.length > 100, `${list} lists something`)
          assert.equal(hashOf(value), RECORDED[name]?.[list], `${list} changed for ${name} with 3D and the design studio ${words}`)
        }
      })
}
