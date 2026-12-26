// Puts the made pieces of the bank into a Slatebox server's own database, where the app hands them out part by part to people who may
// hear them (server/sound/core.mjs). They are in no image, in no repository and at no public address. An operator runs it by hand.
// It prints what it would do; only --write does it. It touches rows of the bank and no others, and running it twice changes nothing.
// Run: MONGO_URL=… node scripts/sound-bank-load.mjs <folder>… [--write] [--out=a,b] [--remove]
//   <folder>    what scripts/sound-bank-make.mjs wrote: bank.json and its .pack files. Several folders are one bank
//   --out=a,b   leaves these out, and takes them away where they are there already. It needs no folder. Slates that play one then
//               play one of our own scores
//   --remove    takes all of the bank's rows out again
//   More: docs/presentation-sound.md, "The bank"
//   The driver is the one the app's bundle carries (BUNDLE=/app/bundle), or one that is installed.
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bankId, rowsOf } from '../web/app/server/sound/bank-rows.mjs'
import { openBank } from './lib/bank-folder.mjs'

/** Every piece of the folder as rows, one after the other, so that no more than one is in memory. One file that is missing, and there are none. */
export function* eachIn(folder, how = {}) { const bank = openBank(folder), missing = bank.list.pieces.filter(({ id }) => !bank.ids.includes(id)); if (missing.length) throw new Error(`Not in ${folder}: ${missing.map(({ file }) => file).join(', ')}.`); for (const id of bank.ids) yield rowsOf(bank.entry(id), bank.data(id), how) }
export const rowsIn = (folder) => [...eachIn(folder)]

/**
 * tracks, parts: the collections; out: ids to leave out or take away. → { added, changed, same, removed } by piece. A piece's parts are there before its own row says so, so
 * nobody is ever given a piece that is half there.
 */
export async function load({ tracks, parts }, pieces, { write = false, remove = false, out = [] } = {}) {
  const said = { added: [], changed: [], same: [], removed: [] }, bank = await tracks.find({ bank: true }).toArray()
  if (remove) {
    said.removed = bank.map(({ _id }) => _id)
    if (write) { await tracks.deleteMany({ bank: true }); await parts.deleteMany({ bank: true }) }
    return said
  }
  const gone = out.map(bankId)
  for (const { _id } of bank) if (gone.includes(_id)) {
    said.removed.push(_id)
    // its own row first: nobody is given a piece whose sound is on its way out
    if (write) { await tracks.deleteMany({ _id, bank: true }); await parts.deleteMany({ trackId: _id, bank: true }) }
  }
  for (const { track, parts: rows } of pieces) {
    if (gone.includes(track._id)) continue
    const was = bank.find(({ _id }) => _id === track._id), there = was?.sha256 === track.sha256 && JSON.stringify(was.piece) === JSON.stringify(track.piece) && (await parts.countDocuments({ trackId: track._id, bank: true })) === rows.length
    said[there ? 'same' : was ? 'changed' : 'added'].push(track._id)
    if (there || !write) continue
    if (was) await tracks.deleteMany({ _id: track._id, bank: true })
    await parts.deleteMany({ trackId: track._id, bank: true })
    for (const row of rows) await parts.insertOne(row)
    await tracks.insertOne(track)
  }
  return said
}

// run by a path that goes through a link too, as /tmp is one on a Mac: otherwise it would load nothing and say nothing
const itself = (path) => { try { return realpathSync(path) === realpathSync(fileURLToPath(import.meta.url)) } catch { return false } }
if (process.argv[1] && itself(process.argv[1])) {
  const words = process.argv.slice(2), folders = words.filter((word) => !word.startsWith('--')), has = (word) => words.includes(word), url = process.env.MONGO_URL
  const out = words.filter((word) => word.startsWith('--out=')).flatMap((word) => word.slice(6).split(',')).map((id) => id.trim()).filter(Boolean), odd = words.filter((word) => word.startsWith('--') && !/^--(?:write|remove|out=[a-z, -]+)$/.test(word))
  if ((!folders.length && !out.length && !has('--remove')) || !url || odd.length) { console.error('Usage: MONGO_URL=… node scripts/sound-bank-load.mjs <folder>… [--write] [--out=a,b] [--remove]'); process.exit(1) }
  let driver
  try { driver = createRequire(join(process.env.BUNDLE || '/app/bundle', 'programs/server/npm/node_modules/meteor/npm-mongo/'))('mongodb') } catch { driver = await import('mongodb') }
  // all of them are read once before anything is written: one file that is not what the list says, and nothing is loaded at all
  const from = has('--remove') ? [] : folders, all = function* (how) { for (const folder of from) yield* eachIn(folder, how) }, seen = new Set()
  let bytes = 0
  for (const { track } of all({ cut: false })) { if (seen.has(track._id)) throw new Error(`${track.piece.id} is there twice.`); seen.add(track._id); if (!out.includes(track.piece.id)) bytes += track.bytes }
  const client = new (driver.MongoClient ?? driver.default.MongoClient)(url)
  try {
    await client.connect()
    const db = client.db(), said = await load({ tracks: db.collection('slateSoundTracks'), parts: db.collection('slateSoundParts') }, all(), { write: has('--write'), remove: has('--remove'), out })
    console.log(JSON.stringify({ wrote: has('--write'), megabytes: +(bytes / 1e6).toFixed(1), ...said }, null, 1))
  } finally { await client.close() }
}
