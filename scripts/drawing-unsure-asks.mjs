// 40 asks the words alone cannot place (drawings.mjs drawingRead 'unsure'), to run against a real model on a test site:
// 20 a person wants as a picture, 20 a team wants as notes.
//   node scripts/drawing-unsure-asks.mjs <shareId>
// prints a script for the browser console, signed in with an open slate you can edit. It previews each ask as Ask
// Slatebox does and keeps none. It waits between asks: Ask Slatebox takes three a minute, and one person may have 20
// drawings an hour, so use an account that has drawn nothing in the last hour (a work ask wrongly drawn uses one up).
import { pathToFileURL } from 'node:url'

export const PICTURE_ASKS = ['draw a quokka', 'sketch a pangolin', 'draw an okapi', 'illustrate a cuttlefish', 'draw some meerkats', 'draw a sousaphone', 'draw an astrolabe',
  'draw a samovar', 'draw a trebuchet', 'draw some bagpipes', 'draw the Taj Mahal', 'draw a fjord', 'draw the northern lights', 'draw some pierogi', 'draw a tiramisu', 'draw a beekeeper',
  'draw a plumber fixing a sink', 'draw an acrobat on stilts', 'draw a menorah', 'draw a quokka beside an enormous copper samovar']
export const WORK_ASKS = ['draw a raid log', 'draw a vlan', 'draw a bill of materials', 'draw a load balancer', 'draw a Kafka consumer', 'draw a double diamond', 'draw a ladder of inference',
  'draw a chain of command', 'draw a gemba walk', 'draw a habit tracker', 'draw the blockers', 'draw a handoff', 'draw a runbook', 'draw a rubric', 'draw a quorum', 'draw a hub and spoke',
  'draw a job to be done', 'draw a merger', 'draw a monorepo', 'draw a meal prep']

async function runAsks(shareId, picture, work) {
  const Meteor = window.Meteor
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const rows = []
  for (const [want, ask] of [...picture.map((ask) => ['picture', ask]), ...work.map((ask) => ['notes', ask])]) {
    let got
    let said = ''
    const started = Date.now()
    for (let tries = 0; !got && tries < 4; tries++) {
      try {
        const answer = await Meteor.callAsync('canvasConversation.preview', shareId, ask, [], null, null, { teamId: Meteor.user()?.orgId ?? null })
        got = answer.drawing ? 'picture' : answer.reply ? 'words' : 'notes'
        said = answer.reply || (answer.labels || []).slice(0, 4).join(' / ')
      } catch (error) {
        said = `${error.error}: ${error.reason}`
        if (error.error !== 'busy') got = 'refused'
        else await wait((error.details?.retryAfterMs || 20000) + 1000)
      }
    }
    rows.push({ ask, want, got: got || 'busy', right: got === want, seconds: Math.round((Date.now() - started) / 1000), said })
    console.log(`${got === want ? 'right' : 'WRONG'}  ${ask}: ${got}`, said)
    await wait(21000)
  }
  console.table(rows)
  for (const want of ['picture', 'notes']) console.log(`${want}: ${rows.filter((row) => row.want === want && row.right).length} of ${rows.filter((row) => row.want === want).length} right`)
  return rows
}

export const consoleScript = (shareId) => `(${runAsks})(${[shareId, PICTURE_ASKS, WORK_ASKS].map((value) => JSON.stringify(value)).join(', ')})`

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.argv[2]) { console.error('Usage: node scripts/drawing-unsure-asks.mjs <shareId>'); process.exit(1) }
  console.log(consoleScript(process.argv[2]))
}
