'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
// The same check `zapier-platform validate` runs, offline.
const { compileApp, validateApp } = require('zapier-platform-core/src/tools/schema')
const { App, samples } = require('./helpers')

const steps = () => [
  ...Object.values(App.triggers).map((step) => ['trigger', step]),
  ...Object.values(App.creates).map((step) => ['create', step]),
  ...Object.values(App.searches).map((step) => ['search', step]),
]

test('the app definition passes Zapier\'s schema', () => {
  assert.deepEqual(validateApp(compileApp(App)), [])
})

test('5 triggers, 6 actions and 2 searches are offered; the dropdown triggers are hidden', () => {
  const visible = (group) => Object.values(group).filter((step) => !step.display.hidden).map((step) => step.key)
  assert.deepEqual(visible(App.triggers), ['new_slate', 'new_comment', 'new_board_card', 'agent_task_finished', 'recipe_run_finished'])
  assert.deepEqual(visible(App.creates), ['create_slate', 'add_notes', 'add_board_card', 'add_comment', 'ask_agent', 'create_presentation'])
  assert.deepEqual(visible(App.searches), ['find_slate', 'find_project'])
})

test('every step has a sample with an id, and every visible step says what it does in Zapier\'s words', () => {
  for (const [kind, step] of steps()) {
    assert.equal(step.operation.sample, samples[step.key], `${step.key} uses lib/samples.js`)
    assert.ok('id' in step.operation.sample, `${step.key} sample id`)
    if (step.display.hidden) continue
    const lead = { trigger: 'Triggers when ', create: /^(Creates|Adds|Asks) /, search: 'Finds ' }[kind]
    if (typeof lead === 'string') assert.ok(step.display.description.startsWith(lead), step.key)
    else assert.match(step.display.description, lead, step.key)
    assert.ok(step.display.description.endsWith('.'), step.key)
    for (const field of step.operation.outputFields || []) assert.ok(field.label, `${step.key}.${field.key} has a label`)
  }
})

test('every dropdown names a hidden trigger that exists, with its id and label keys in the sample', () => {
  for (const [, step] of steps()) {
    for (const field of step.operation.inputFields || []) {
      if (!field.dynamic) continue
      const [key, id, label] = field.dynamic.split('.')
      const source = App.triggers[key]
      assert.ok(source && source.display.hidden, `${step.key}.${field.key} → ${key}`)
      assert.ok(id in samples[key] && label in samples[key], `${field.dynamic} keys are in the ${key} sample`)
      if (field.search) assert.ok(App.searches[field.search.split('.')[0]], `${step.key}.${field.key} search ${field.search}`)
    }
  }
})

test('the words people read say "agent", never "AI", and use US spelling', () => {
  const words = []
  for (const [, step] of steps()) {
    words.push(step.display.label, step.display.description)
    for (const field of [...(step.operation.inputFields || []), ...(step.operation.outputFields || [])]) {
      words.push(field.label || '', field.helpText || '', ...Object.values(field.choices || {}))
    }
  }
  const text = words.join('\n')
  assert.doesNotMatch(text, /\bAI\b/)
  assert.doesNotMatch(text, /\b(cancelled|colour|organis|behaviour|analys(e|ing)|favourite)\b/i)
})

test('no client secret or token is in the package', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const root = path.join(__dirname, '..')
  const files = ['index.js', 'authentication.js', ...['lib', 'triggers', 'creates', 'searches'].flatMap((dir) => fs.readdirSync(path.join(root, dir)).map((name) => `${dir}/${name}`))]
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8')
    assert.doesNotMatch(text, /sb[xo]_[A-Za-z0-9]{16,}/, file)
    assert.doesNotMatch(text, /CLIENT_SECRET\s*[:=]\s*['"][^'"]+['"]/, file)
  }
})
