// The files of one message, from the ids it names to what the answer says of them. claim() first, while nothing is spent; open()
// only once the request is allowed and has its place, because reading costs time and memory. Runs without Meteor.
import { filesForAgent } from './prompt.mjs'
import { picturesPlan } from './place.mjs'

const NONE = Object.freeze({ parts: [], words: '', brief: '', seen: [], files: [], settle: async () => {} })
const sizeOf = (rows) => rows.reduce((sum, { held, size }) => sum + (held ?? size), 0)
const altOf = (name) => String(name).replace(/\.[A-Za-z0-9]{1,10}$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 300)

/**
 * claim, read, bytesOf: attachments.mjs; place({ who, size }, work): the import's line for large files; photos: { address, store,
 * release, limit }, the person's own pictures.
 */
export function createMessageFiles({ claim, read, bytesOf, place, photos }) {
  /**
   * work(turn) with the files read: { parts, words, files, settle(writes) }. settle: a picture the change put on the slate is
   * stored as the person's own photo, at the address the agent was given; the others never are.
   */
  async function open(rows, userId, work, { chars } = {}) {
    if (!rows.length) return work(NONE)
    return place({ who: userId, size: sizeOf(rows) }, async () => {
      const opened = await read(rows)
      const given = []
      for (const file of opened) {
        if (!file.picture) continue
        const row = rows.find(({ _id }) => _id === file.id)
        given.push({ id: file.id, type: file.picture.type, bytes: file.picture.bytes, ...await photos.address({ userId, type: row.type, ext: row.ext }) })
      }
      const turn = filesForAgent(opened, { ...(chars && { chars }), addressOf: ({ id }) => given.find((one) => one.id === id)?.url ?? null })
      const settle = async (writes) => {
        const said = JSON.stringify(writes ?? [])
        for (const { key, url, bytes, type } of given.filter((one) => said.includes(one.url))) {
          await photos.store({ key, bytes, type })
          await photos.release(key)
        }
      }
      return work({ ...turn, settle })
    })
  }

  /** The pictures of a message put on the slate as they are → { plan, labels }. too many in an hour: null. */
  async function asPictures(rows, userId, { nodes, pageId }) {
    const pictures = []
    for (const row of rows) {
      if (!photos.limit.take(userId)) return null
      const { key, url } = await photos.address({ userId, type: row.type, ext: row.ext })
      await photos.store({ key, bytes: await bytesOf(row), type: row.type })
      await photos.release(key)
      pictures.push({ url, width: row.width, height: row.height, alt: altOf(row.name) })
    }
    return { plan: picturesPlan(pictures, nodes, pageId), labels: rows.map(({ name }) => name) }
  }

  /** work() in the import's line for large files, for what is drawn from them with no agent. */
  const inPlace = (rows, userId, work) => place({ who: userId, size: sizeOf(rows) }, work)

  return { claim, open, asPictures, bytesOf, read, inPlace }
}
