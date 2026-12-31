// The log of a slate's saves (slateEvents) says who sent each save: actor.userId. A page can also save what a teammate changed; that row
// keeps its sender and says so with actor.passedOn, which is only the page's own word. So whoever reads this log is one of two kinds:
//   SENDER   takes the sender, as ever: a page's word can't free anybody from a sign-off or a student's rule
//   MARK     takes the mark too, as the stricter answer: not surely theirs, so it's nobody's own work and nobody's own words
// Every use is listed here. A new one belongs to one of the two: decide which, and add it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'

const root = new URL('..', import.meta.url)
const codeOf = (file) => readFileSync(new URL(file, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((line) => line.replace(/(^|\s)\/\/.*$/, '')).join('\n')
const count = (code, what) => (code.match(what) ?? []).length

// file → how often its code says who saved
const WHO = /\bactor\??\.(?:userId|passedOn|tokenId)\b/g
const MARK = {
  'web/app/server/roster/held-slates.mjs': 4, // whether a slate's owner made it alone
  'web/app/server/slate-versions/core.mjs': 9, // whose words are kept (keepFor); whether their writer has saved since (wordsGone); whether somebody else saved just before a restore, or since a version (changedSince)
  'web/app/server/board-changes/core.mjs': 5, // who changed a board's cards; what those who changed a slate since a version are called (called: "Somebody else" for what was passed on)
}
const SENDER = {
  'web/app/server/attestations/store.mjs': 4, // who changed a slate since it was signed off
  'web/app/server/classroom/outside-search.mjs': 1, // whether a student edited it
  'web/app/server/roster/student-marks.mjs': 1, // whose saves carry a student's mark
  'web/app/server/growth/adoption-core.mjs': 5, // whether an account has made something itself
  'web/app/server/slate-save-core.mjs': 12, // writes the row, and finds a save sent twice by its name and its sender
  'enterprise/server/recipes/ownership.mjs': 3, // whether a note, or a card of a board, was changed by another than the recipe: only its own token makes it the recipe's
}
// file → how often it names the log. These open it, or list it; who saved is read, if at all, in the files above.
const OPENS = {
  'enterprise/server/live/meteor.js': 2, 'enterprise/server/recipes/meteor.js': 2, 'enterprise/server/synced-cards/meteor.js': 2,
  'web/app/server/account-data/register.mjs': 1, 'web/app/server/attestations/meteor.js': 2, 'web/app/server/classroom/outside-search-meteor.js': 1,
  'web/app/server/common/file-keys.mjs': 1, 'web/app/server/growth/meteor.js': 3, 'web/app/server/learn/meteor.js': 2, 'web/app/server/learn/check-copy-meteor.js': 1, 'web/app/server/methods/workshops.js': 2,
  'web/app/server/replaced-values-meteor.js': 2, 'web/app/server/roster/join-accounts.mjs': 1, 'web/app/server/roster/meteor.js': 2, 'web/app/server/roster/service.mjs': 1,
  'web/app/server/roster/student-marks-meteor.js': 1, 'web/app/server/slate-save.js': 5, 'web/app/server/slate-versions/meteor.js': 4, 'web/app/server/startup.js': 2,
  'web/app/server/team-export/meteor.js': 2, 'web/app/server/trash/core.mjs': 1,
  // (these take away, and read nobody: a disconnected app's name in its rows, whose person and kind stay as they were, the index that finds them, and the log of a slate deleted for good)
  'web/app/server/connections/forget.mjs': 2, 'web/app/server/indexes/connections.mjs': 1, 'web/app/server/connections/end-dates.mjs': 1,
}

test('whoever opens the log of saves is known', () => {
  const files = execFileSync('git', ['ls-files', 'web/app/server', 'enterprise/server'], { cwd: root, encoding: 'utf8' }).split('\n').filter((file) => /\.(?:mjs|js|jsx)$/.test(file) && !/\.test\./.test(file))
  assert.ok(files.length > 300, 'the server\'s files are there')
  const found = Object.fromEntries(files.map((file) => [file, count(codeOf(file), /\b[sS]lateEvents\b/g)]).filter(([, n]) => n))
  assert.deepEqual(found, OPENS, 'a new place opens the log of saves: does it read who saved? Then it is one of the two kinds above')
})

test('whoever reads who saved takes the sender, or the mark as the stricter answer', () => {
  for (const [file, n] of Object.entries({ ...MARK, ...SENDER })) assert.equal(count(codeOf(file), WHO), n, `${file} reads who saved in another place than before: sort it into one of the two kinds`)
  for (const file of Object.keys(MARK)) assert.match(codeOf(file), /actor\??\.passedOn/, file)
  for (const file of Object.keys(SENDER).filter((one) => !one.endsWith('slate-save-core.mjs'))) assert.doesNotMatch(codeOf(file), /passedOn/, `${file}: a page's own word`)
})
