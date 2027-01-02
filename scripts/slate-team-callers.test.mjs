// Every place on the server that asks the agent, a model or the meter, and how the slate it is for is known there: whose
// team pays and whose settings hold both go by it (server/teams/working-on.mjs), and a place that forgets to say it falls
// back to the team the person has open, silently. So a new place, or one more in a file, stands here first.
// Run: node --test scripts/slate-team-callers.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ASKS = ['req', 'surfaceOffFor', 'imagePolicyRefusal', 'agentPolicyRefusal', 'runAIAction', 'runSearches', 'routeFor', 'aiRefusal', 'canStartAI', 'filesRefusal', 'noAgentFor']
const calls = new RegExp(`(?<![\\w.$'])(?:${ASKS.join('|')})\\((?!\\s*\\))`, 'g')
const declared = new RegExp(`function (?:${ASKS.join('|')})\\(`, 'g')
const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1').replace(declared, 'function _(')
function* files(dir) {
  for (const one of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (one.name === 'node_modules') continue
    if (one.isDirectory()) yield* files(join(dir, one.name))
    else if (/\.m?js$/.test(one.name) && !one.name.includes('.test.')) yield join(dir, one.name)
  }
}

// here: the file says it itself (workOn, onSlates), at its `named` places
// by: it is only reached from what those files wrap (a registry action names its slate or project by itself: registry.mjs)
// none: there is no slate; the team the page shows
const W = 'web/app/server/'
const E = 'enterprise/server/'
const REGISTRY = `${W}actions/registry.mjs`
const HOW = {
  [`${E}live/meteor.js`]: { asks: 2, here: 2 },
  [`${E}meteor.js`]: { asks: 3, here: 1 },
  [`${E}recipes/meteor.js`]: { asks: 3, here: 1, by: [REGISTRY, `${E}recipes/metering.mjs`] },
  [`${E}recipes/metering.mjs`]: { asks: 1, here: 1 },
  // the action itself (run), the action on the ids its caller meant (ownThings), three that ask whether it may change what it
  // found (a slate, a place, several), and whether a slate opens for somebody (opens)
  [REGISTRY]: { asks: 1, here: 6 },
  [`${W}agent-policy/images.mjs`]: { asks: 1, by: [`${W}methods/stabilityai.js`, REGISTRY] },
  [`${W}agents/meteor.js`]: { asks: 2, here: 1 },
  [`${W}ai-control/index.mjs`]: { asks: 2, none: 'an administrator tries a model' },
  [`${W}chat-files/meteor.js`]: { asks: 4, here: 1, by: [`${W}methods/canvas-conversation.js`, `${W}methods/native-conversation.js`] },
  [`${W}chat-files/place-meteor.js`]: { asks: 1, by: [`${W}methods/canvas-conversation.js`] },
  [`${W}design/meteor.js`]: { asks: 6, by: [`${W}methods/canvas-conversation.js`] },
  [`${W}diagram-import/reader-meteor.js`]: { asks: 2, by: [REGISTRY] },
  [`${W}infographics/meteor.js`]: { asks: 4, by: [REGISTRY] },
  [`${W}instance/meteor.js`]: { asks: 1, by: [`${W}methods/workshops.js`] },
  [`${W}learn/meteor.js`]: { asks: 2, by: [REGISTRY] },
  [`${W}learn/public-builder-meteor.js`]: { asks: 1, none: 'a public course being drafted' },
  [`${W}learn/public-caps-meteor.js`]: { asks: 1, none: 'a public course being drafted' },
  [`${W}library/meteor.js`]: { asks: 4, none: 'a library component being drafted; on a slate the board chat names it (workshops.js)' },
  [`${W}metering/context.mjs`]: { asks: 1, none: 'the meter itself: it runs what the caller named' },
  // the meter itself reads what the caller named; what is left today is asked about the slate the page is on
  [`${W}metering/meteor.js`]: { asks: 5, here: 1 },
  [`${W}methods/ai/ai-settings.js`]: { asks: 1, none: 'the switch itself: it reads what the caller named' },
  [`${W}methods/ai/processConversation.js`]: { asks: 1, by: [`${W}methods/openai.js`] },
  [`${W}methods/ai/processScratch.js`]: { asks: 2, by: [`${W}methods/openai.js`] },
  [`${W}methods/ai/processTemplateAugment.js`]: { asks: 2, by: [`${W}methods/openai.js`] },
  [`${W}methods/ai/req.js`]: { asks: 1, none: 'the request itself: it reads what the caller named' },
  // (the twelfth is modelFor's short question beside a drawing: it names the slate as the drawing does, and has the same callers)
  [`${W}methods/canvas-conversation.js`]: { asks: 12, here: 1 },
  [`${W}methods/daily.js`]: { asks: 2, here: 3 },
  [`${W}methods/design-swap.js`]: { asks: 2, here: 1 },
  [`${W}methods/images.js`]: { asks: 2, here: 2 },
  [`${W}methods/interview.js`]: { asks: 4, none: 'about the person' },
  [`${W}methods/native-conversation.js`]: { asks: 3, here: 1 },
  [`${W}methods/no-agent.js`]: { asks: 2, by: [`${W}methods/canvas-conversation.js`, `${W}chat-files/meteor.js`] },
  [`${W}methods/openai.js`]: { asks: 6, here: 1 },
  [`${W}methods/presentations.js`]: { asks: 8, here: 3 },
  [`${W}methods/profile-import.js`]: { asks: 4, none: 'about the person' },
  [`${W}methods/profile-sources.js`]: { asks: 4, none: 'about the person' },
  [`${W}methods/stabilityai.js`]: { asks: 2, here: 1 },
  [`${W}methods/workshops.js`]: { asks: 11, here: 3 },
  [`${W}oauth/meteor.js`]: { asks: 1, here: 1 },
  [`${W}personal/meteor.js`]: { asks: 4, none: 'about the person' },
  [`${W}projects/meteor.js`]: { asks: 2, by: [REGISTRY] },
  [`${W}roster/meteor.js`]: { asks: 2, none: 'a class list; the team it is for is the current one' },
  [`${W}shapes/meteor.js`]: { asks: 3, by: [REGISTRY, `${W}methods/canvas-conversation.js`] },
  [`${W}sound/meter.mjs`]: { asks: 1, by: [`${W}sound/meteor.js`] },
  [`${W}start/meteor.js`]: { asks: 5, none: 'the start page: nothing is on a slate yet' },
  [`${W}start/text-talk-meteor.js`]: { asks: 1, none: 'the start page: nothing is on a slate yet' },
  [`${W}voice/meteor.js`]: { asks: 3, here: 4 },
  [`${W}walkthroughs/meteor.js`]: { asks: 3, here: 1 },
}
const named = (file) => (code(file).match(/(?<!function )\b(?:workOn|workOnOpened|onSlates)\(/g) || []).length

test('each place that asks the agent, a model or the meter says how its slate is known', () => {
  const found = {}
  for (const dir of ['web/app/server', 'enterprise/server']) for (const file of files(dir)) {
    const asks = (code(file).match(calls) || []).length
    if (asks) found[relative('.', file)] = asks
  }
  assert.deepEqual(found, Object.fromEntries(Object.entries(HOW).map(([file, { asks }]) => [file, asks])),
    'a new place says which slate it is for (teams/working-on.mjs workOn), then stands in this list')
})

test('what the list says of a file is so', () => {
  for (const [file, { here = 0, by = [], none }] of Object.entries(HOW)) {
    assert.ok(here || by.length || none, `${file}: how is its slate known?`)
    if (here) assert.equal(named(file), here, `${file}: named in ${named(file)} places`)
    for (const other of by) assert.ok(named(other) > 0, `${file}: ${other} names no slate`)
  }
})
