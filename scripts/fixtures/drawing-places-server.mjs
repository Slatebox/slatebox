// One server of many (scripts/drawing-places-mongo.test.mjs): the real shape service over the shared database, with a model
// that is counted and never asked. Told { at, each } it makes `each` requests at once; told { die: true } it ends as a
// server does, in the middle of a request.
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createShapeService } from '../../web/app/server/shapes/shape-service.mjs'
import { findDriver } from '../rooms-mongo.mjs'

const [, , url, name] = process.argv
const FOX = readFileSync(new URL('./drawings/fox.svg', import.meta.url), 'utf8')
const { MongoClient } = createRequire(import.meta.url)(findDriver())
const client = await new MongoClient(url).connect()
const db = client.db(name)
let asked = 0
let clock = Date.now()
let hang = false
const service = createShapeService({
  shapes: db.collection('shapes'), generations: db.collection('shapeGenerations'), places: db.collection('drawingPlaces'), newId: randomUUID, now: () => new Date(clock), run: (fn) => fn(), model: 'm',
  request: async () => {
    asked++
    if (hang) { process.send({ asked }); return new Promise(() => {}) }
    await new Promise((resolve) => { setTimeout(resolve, 20) })
    return { message: { content: FOX } }
  },
})
process.on('message', async ({ at = Date.now(), each = 0, userId = 'ada', die = false, stop = false }) => {
  if (stop) { await client.close(); process.exit(0) }
  asked = 0
  clock = at
  hang = die
  const all = await Promise.all(Array.from({ length: each }, (_, i) => service.draw({ userId, teamId: null }, { describe: `${process.pid} ${at} ${i}` }).then(() => 'drawn', (error) => error.code ?? error.message)))
  process.send({ asked, all, room: await service.roomToDraw({ userId }) })
})
process.send({ ready: true })
