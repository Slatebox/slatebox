// Build your own recipe from Ask Slatebox: which requests are recipes (an agent that keeps a slate up
// to date: a cadence or a trigger with a source it reads, or asked for by name), tested before boards,
// drawings and play, and the borderline phrasings that stay drawings.
// Run: node --test scripts/recipe-chat-route.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { isRecipeRequest, nativeRequestKind } from '../web/app/imports/api/common/native-canvas-conversation.mjs'

const recipes = [
  'Every Monday at 9, put open Linear bugs for the Web team on a triage board and post the link in #eng.',
  'Each weekday morning, summarize what was decided in #eng.',
  'Whenever someone decides something in #launch, add it to a decision log.',
  'When a pull request is merged on acme/web, update the architecture diagram.',
  'Keep a roadmap of our Linear projects up to date.',
  'Keep the incident board up to date from our alerts webhook.',
  'Automatically put new GitHub releases on a launch plan.',
  'Turn this into a recipe',
  'Make this a recipe',
  'Create a recipe that tracks our sales sheet',
  'Every 30 minutes check #incidents and update the board',
  'Weekly, put the open questions from Slack on a board',
  'On every push, redraw the repo diagram',
  'When a call ends, put its action items on a board',
  'When someone saves our planning slate, turn its notes into a board',
]
const drawings = [
  'Draw a flowchart of our signup process',
  'Add 5 notes about onboarding risks',
  'Make a retro board',
  'Plan a launch for next Friday',
  'Every good plan needs a goal',
  'Show the bugs we found as a list',
  'Keep these notes tidy',
  'When is the launch?',
  'Brainstorm ideas for our Slack community',
  'Make it interactive',
  'Map the issues we discussed',
  'a lesson plan grid for a week: warm-up, main activity, practice and exit ticket each day',
  'Every sprint has issues and bugs to sort',
]

test('recipe requests are recipes, tested before boards, drawings and play', () => {
  for (const words of recipes) {
    assert.equal(isRecipeRequest(words), true, words)
    assert.equal(nativeRequestKind(words), 'recipe', words)
  }
})

test('borderline phrasings stay drawings, boards or play', () => {
  for (const words of drawings) assert.equal(isRecipeRequest(words), false, words)
  assert.equal(nativeRequestKind('Plan a launch for next Friday'), 'board')
  assert.equal(nativeRequestKind('Make it interactive'), 'play')
  assert.equal(nativeRequestKind('Draw a flowchart of our signup process'), 'draw')
  assert.equal(isRecipeRequest('x'.repeat(1300)), false)
})

test('/recipes/new keeps its words through sign-in, and nothing else rides along', async () => {
  const { loginDestination, recalledLoginReturn, recipeNewPath, rememberLoginReturn } = await import('../web/app/imports/api/common/login-return.mjs')
  const words = 'Every Monday at 9, put open Linear bugs on a triage board & post the link in #eng.'
  const path = recipeNewPath(words)
  assert.equal(path, `/recipes/new?words=${encodeURIComponent(words)}`)
  assert.equal(loginDestination(new URLSearchParams({ recipe: 'new', words })), path)
  assert.equal(loginDestination(new URLSearchParams({ recipe: 'new', from: 'recipe-slack-digest' })), '/recipes/new?from=recipe-slack-digest')
  assert.equal(recipeNewPath('', '../evil'), '/recipes/new')
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  rememberLoginReturn(storage, path, 1000)
  assert.equal(recalledLoginReturn(storage, 2000), path)
  rememberLoginReturn(storage, '/recipes/new?words=x&next=https://evil.example', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/', 'only the recipe words come back')
})
