// Read-only: every course a person published, read through the teach-before-test gate (server/learn/public-teach-audit.mjs).
// Run where the production database answers (the same access launch-watch uses), never from a laptop on the VPN:
//
//   MONGO_URL=mongodb://... node scripts/learn-public-teach-audit.mjs [--json]
//
// Prints one line per course (ok, or each stop that asks before it teaches); --json prints the rows. Writes nothing:
// a course that asks first is the author's to mend (the course builder's teachFirst does it when they edit), so the
// owner tells them; nothing here changes a person's course.
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditPublicCourses } from '../web/app/server/learn/public-teach-audit.mjs'

const url = process.env.MONGO_URL
if (!url) {
  console.error('MONGO_URL is not set: run this where the production database answers.')
  process.exit(2)
}
// the driver the app bundle carries (Meteor's npm-mongo), else one on NODE_PATH
const here = path.dirname(fileURLToPath(import.meta.url))
const req = createRequire(path.join(here, '../web/app/package.json'))
let mongodb
try { mongodb = req('mongodb') } catch { mongodb = await import('mongodb') }
const client = new mongodb.MongoClient(url, { readPreference: 'secondaryPreferred' })
await client.connect()
try {
  const db = client.db()
  const rows = await auditPublicCourses({ items: db.collection('libraryItems'), versions: db.collection('libraryVersions'), secrets: db.collection('learnCoursePacks'), drafts: db.collection('courseDrafts') })
  if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2))
  else {
    for (const row of rows) {
      console.log(`${row.status.padEnd(20)} ${row.slug || row.itemId} v${row.version ?? '-'} (${row.checked} graded${row.source === 'kept' ? ', its kept entry read with today\'s compiler' : ''})`)
      for (const p of row.problems) console.log(`  ${p.line}`)
    }
    const asks = rows.filter((r) => r.status === 'asks_before_teaching').length
    console.log(`${rows.length} published courses read, ${asks} ask before they teach`)
  }
} finally {
  await client.close()
}
