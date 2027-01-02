// The list of doors: every place on the server that asks what someone may do on a slate either counts the project's link
// a page was opened with (inPage), or stands below with why it does not. A new place that says nothing fails here.
// Run: node --test scripts/project-link-doors.test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const ASKS = ['resolvePresentationSlate', 'resolveCreativeSlate', 'resolveSlateForUser', 'getSlatesForUser', 'canReadSlate', 'canEditSlate', 'canCommentSlate',
  'canReadTalk', 'canReadComments', 'requireEditableSlate', 'requireReadableSlate', 'slateProjectRoleOf', 'openSlateRole', 'loadSlateForCaller']
const SAYS = /\binPage\b|\bhow\b|\bbyLink\b|\bbyProjectLink\b/

const AGENT = 'the Slatebox agent works for people with a right of their own'
const OWN = 'a right of their own: what it gives outlasts the link'
const WORK = 'a token, or work without the person'
const OWNER = 'for the slate\'s owner and its project\'s managers'
const PASSES = 'hands on what it was asked with, or asks beside a question that counts the link'
const LATER = 'still to come: a feed whose rights are asked again while it is open'
const FILE = 'the file of a slate for whoever edits it by the slate\'s own link; by a project\'s link: still to come'
const NOBODY = 'nobody signed in, or the slate\'s own link'
// file → [how many places, why]
const SILENT = {
  'web/app/server/actions/agent-tasks.mjs': [1, AGENT],
  'web/app/server/actions/comments.mjs': [1, AGENT],
  'web/app/server/actions/designs.mjs': [4, AGENT],
  'web/app/server/actions/mount.js': [1, FILE],
  'web/app/server/actions/photo-links.mjs': [1, OWN],
  'web/app/server/actions/photos.mjs': [1, AGENT],
  'web/app/server/actions/pictures.mjs': [1, AGENT],
  'web/app/server/actions/links.mjs': [1, OWN],
  'web/app/server/actions/presentations.mjs': [1, WORK],
  'web/app/server/actions/slate-access.mjs': [1, FILE],
  'web/app/server/actions/slate-delete.mjs': [1, OWNER],
  'web/app/server/actions/slate-diagram-import.mjs': [1, AGENT],
  'web/app/server/actions/slate-versions.mjs': [2, OWNER],
  'web/app/server/actions/solids/check.mjs': [1, AGENT],
  'web/app/server/actions/solids/export.mjs': [1, AGENT],
  'web/app/server/actions/solids/picture.mjs': [1, AGENT],
  // whoever comes by the link hears and chooses the sound; a piece of music, which has a price, is made for a right of their own
  'web/app/server/actions/sound.mjs': [1, OWN],
  'web/app/server/agents/meteor.js': [4, AGENT],
  'web/app/server/agents/suggestions-publication.js': [1, LATER],
  'web/app/server/api-token-auth.mjs': [1, WORK],
  'web/app/server/attestations/core.mjs': [1, WORK],
  'web/app/server/common/relay-seats-meteor.js': [2, PASSES],
  'web/app/server/common/slate-access.js': [2, PASSES],
  'web/app/server/design/lab.js': [1, WORK],
  'web/app/server/first-load/link-only-slate.mjs': [1, NOBODY],
  'web/app/server/ideas/meteor.js': [1, AGENT],
  'web/app/server/learn/slate-source-read.js': [1, OWN],
  'web/app/server/library/core.mjs': [5, OWN],
  'web/app/server/link-protection/meteor.js': [1, OWNER],
  'web/app/server/metering/refusal-notice.mjs': [1, AGENT],
  'web/app/server/chat-files/meteor.js': [1, AGENT],
  'web/app/server/methods/canvas-conversation.js': [2, AGENT],
  'web/app/server/methods/creative-slates.js': [2, LATER],
  'web/app/server/methods/joined-slates.js': [1, NOBODY],
  'web/app/server/methods/link-guest.js': [1, NOBODY],
  'web/app/server/methods/native-conversation.js': [1, AGENT],
  'web/app/server/methods/openai.js': [3, AGENT],
  'web/app/server/methods/organizations.js': [2, NOBODY],
  // (two of them, hidingSlateFor and deckUnansweredFor, only for what an agent reads and for an exported file)
  'web/app/server/methods/presentations.js': [11, OWN],
  'web/app/server/methods/recipe-conversation.js': [1, AGENT],
  'web/app/server/methods/slates.js': [2, `${OWNER}; whether someone is in its project by their own right (made-with.mjs), which its link does not make them`],
  'web/app/server/methods/workshops.js': [1, AGENT],
  'web/app/server/oembed/meteor.js': [1, NOBODY],
  'web/app/server/personal/open-slate.mjs': [1, OWN],
  'web/app/server/photos/meteor.js': [1, OWN],
  // (its second asks the same of the same person, whether they may edit)
  'web/app/server/presence/publication.js': [2, LATER],
  'web/app/server/publications.js': [1, NOBODY],
  'web/app/server/shared-links/meteor.js': [1, OWNER],
  'web/app/server/sharing/link-owner.js': [1, OWNER],
  'web/app/server/slate-versions/meteor.js': [1, OWNER],
  'web/app/server/start/meteor.js': [4, AGENT],
  'web/app/server/team-export/meteor.js': [2, OWN],
  'web/app/server/tool-boards/core.mjs': [2, OWNER],
  'web/app/server/trash/meteor.js': [1, OWNER],
  'web/app/server/voice/open.mjs': [2, PASSES],
  'web/app/server/voting/meteor.js': [1, AGENT],
  'enterprise/server/live/meteor.js': [4, OWN],
  'enterprise/server/meteor.js': [2, AGENT],
  'enterprise/server/recipes/meteor.js': [4, OWN],
  'enterprise/server/recipes/run-undo.mjs': [1, OWN],
  'enterprise/server/synced-cards/actions.mjs': [1, OWN],
  'enterprise/server/synced-cards/meteor.js': [2, OWN],
}

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  if (entry.name === 'generated' || entry.name === 'node_modules') return []
  if (entry.isDirectory()) return files(join(dir, entry.name))
  return /\.m?js$/.test(entry.name) ? [join(dir, entry.name)] : []
})
/** The places in one file: { line, name, says }. Comments are left out; a call is read to its closing bracket. */
export function placesIn(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (words) => words.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1')
  return [...code.matchAll(new RegExp(`(?<!function )(?<!\\w)(${ASKS.join('|')})\\(`, 'g'))].map((found) => {
    const from = found.index + found[0].length
    let at = from
    for (let open = 1; open && at < code.length; at += 1) open += '([{'.includes(code[at]) ? 1 : ')]}'.includes(code[at]) ? -1 : 0
    return { line: code.slice(0, found.index).split('\n').length, name: found[1], says: SAYS.test(code.slice(from, at)) }
  })
}

test('a call that says who asks is told from one that does not', () => {
  assert.deepEqual(placesIn('// canReadSlate(a)\nawait canReadSlate(id, slate)\ncanEditSlate(id, f({ a: 1 }), {\n  inPage: true })\nfunction canReadTalk(a) {}').map(({ line, says }) => [line, says]), [[2, false], [3, true]])
})

test('every place that asks for a right on a slate counts the project\'s link, or says here why not', () => {
  const found = {}
  let all = 0
  for (const file of ['web/app/server', 'enterprise/server'].flatMap((dir) => files(join(root, dir)))) {
    const places = placesIn(readFileSync(file, 'utf8'))
    all += places.length
    const silent = places.filter((one) => !one.says)
    if (silent.length) found[file.slice(root.length)] = silent
  }
  assert.ok(all > 150, `${all} places read`)
  const wrong = []
  for (const file of new Set([...Object.keys(found), ...Object.keys(SILENT)])) {
    const [listed = 0] = SILENT[file] ?? []
    const here = found[file] ?? []
    if (here.length !== listed) wrong.push(`${file}: ${listed} listed, ${here.length} found (${here.map((one) => `${one.name} at line ${one.line}`).join(', ')})`)
  }
  assert.deepEqual(wrong, [], 'a door a page asks passes { inPage: true }; any other stands in SILENT with its reason')
})
