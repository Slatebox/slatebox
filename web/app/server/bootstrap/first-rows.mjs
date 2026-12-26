// The rows a new database gets at the first start. Every app server runs this at its start, several at once on a new
// installation with replicas: each looks before any of them has written. So no row here is a plain insert. Each has an
// _id of its own, the same on every server, and is written only where it is missing: the second server finds the
// first one's row and goes on. (A plain insert ended that server: E11000 on the Pro/Con template, 2026-12-26; a row
// whose _id was made on the spot was there twice.)
import { isDuplicateKey } from '../library/seed-insert.mjs'

/** Write a row that may be there already, or is being written by another server right now. A row that is there stays as it is. */
export async function putOnce(collection, { _id, ...row }) {
  if (!_id) throw new Error('A first row needs an _id of its own: two servers would each write one.')
  try {
    await collection.upsertAsync({ _id }, { $setOnInsert: row })
  } catch (error) {
    if (!isDuplicateKey(error)) throw error
  }
}

const GUIDES = [
  { path: '/', title: "Welcome to the dashboard! Let's make your first AI slate.", id: 'sqoPn7JYfx61tRM8DkCUXa' },
  { path: '/canvas', title: 'Introduction to the node.', id: '6zPm2mBFgifiohi2xzZkZF' },
]
const GUIDE_WORDS = [
  { path: '/', title: 'Welcome To Your Dashboard!' },
  { path: '/canvas', title: 'Welcome to the Canvas - creating slates is easy, check out these guides!' },
]

/** The help videos and the words above them. A database that holds a guide keeps what it has. */
export async function seedGuides({ guides, settings, type }) {
  if (await guides.findOneAsync()) return
  for (const words of GUIDE_WORDS) await putOnce(settings, { _id: `${type}:${words.path}`, type, ...words })
  for (const guide of GUIDES) await putOnce(guides, { _id: `guide:${guide.id}`, ...guide })
}

/** The template categories. A database that holds a tag keeps what it has. */
export async function seedTags({ tags, categories }) {
  if (await tags.findOneAsync()) return
  for (const category of categories) await putOnce(tags, { _id: `${category.type}:${category.urlTitle}`, ...category })
}

/**
 * The Pro/Con template. The file is the source of its kickoff text: a database that holds the template gets the
 * file's text when it differs, and nothing else of it is touched. Only the template itself: a person's copy never.
 */
export async function seedTemplate({ slates, template }) {
  const held = await slates.findOneAsync({ shareId: template.shareId })
  if (!held) {
    await putOnce(slates, template)
  } else if (held.options?.templatePrompt !== template.options.templatePrompt) {
    await slates.updateAsync(
      { shareId: template.shareId, 'options.isTemplate': true },
      { $set: { 'options.templatePrompt': template.options.templatePrompt } }
    )
  }
}
