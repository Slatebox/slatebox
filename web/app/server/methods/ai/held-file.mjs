// A file the agent reads, held once. A request is copied several times on its way to a provider (req.js: for its fallback,
// into the body, out of it again), which for a 20 MB PDF took 300 MB. Meanwhile the request holds a short name in the file's
// place, and the file goes back in where the provider's request is written (sdk-chat.cjs). Runs without Meteor.
import { randomUUID } from 'node:crypto'

const held = new Map()

/** The file a name stands for; anything else as it is. */
export const heldFile = (data) => (typeof data === 'string' && held.has(data) ? held.get(data) : data)

/** ask(request), its files under short names until the answer is there. The request given is not changed. */
export async function withHeldFiles(request, ask) {
  const names = []
  const light = (part) => {
    if (part?.source?.type !== 'base64' || typeof part.source.data !== 'string') return part
    const name = `held-file:${randomUUID()}`
    held.set(name, part.source.data)
    names.push(name)
    return { ...part, source: { ...part.source, data: name } }
  }
  try {
    return await ask({ ...request, prompts: request.prompts.map((message) => (Array.isArray(message.content) ? { ...message, content: message.content.map(light) } : message)) })
  } finally {
    for (const name of names) held.delete(name)
  }
}
