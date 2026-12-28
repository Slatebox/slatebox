// "Find a picture of a lighthouse" in Ask Slatebox, for each way a server can be set up. The rows come with the canvas
// (ui/withStudio.mjs), so this file imports none of them itself.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Meteor finds this file without its ending, Node does not
registerHooks({ resolve: (spec, context, next) => next(spec.endsWith('/sliced-import-meteor') ? `${spec}.js` : spec, context) })

const design = (published) => { globalThis.Meteor = { settings: { public: { design: published } } } }
design({ on: false, pictures: false })
const { INTENT_ROWS, ROUTED_ROWS, matchChatIntent } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
const { withStudio } = await import('../web/app/imports/ui/withStudio.mjs')
const asked = () => matchChatIntent('find a picture of a lighthouse', { shareId: 'a' })

test('the canvas brings the words for a picture where the museums are on, with the design studio off, and nothing where both are', async () => {
  const before = [INTENT_ROWS.length, ROUTED_ROWS.length], page = { default: 'the canvas' }
  assert.equal(await withStudio(async () => page), page)
  assert.deepEqual([INTENT_ROWS.length, ROUTED_ROWS.length, asked()], [...before, null], 'both off: the page and nothing beside it')

  design({ on: false, pictures: true })
  assert.equal(asked(), null, 'the words are not here before the canvas')
  assert.equal(await withStudio(async () => page), page)
  const { intent, card, args } = asked() ?? {}
  assert.deepEqual([intent, card, args], ['pictures.find', 'pictures', { query: 'lighthouse' }])
  assert.deepEqual([INTENT_ROWS.length, ROUTED_ROWS.length], before.map((n) => n + 1), "the studio's other rows stay away")
})

test('with the studio beside it each row is there once: a design before export, pictures and photos last', async () => {
  await import('../web/app/imports/api/common/chat-intents/studio-rows.mjs')
  for (const rows of [INTENT_ROWS, ROUTED_ROWS]) assert.equal(new Set(rows).size, rows.length)
  const at = (intent) => ROUTED_ROWS.findIndex((row) => row.intent === intent), { DESIGN_ROWS } = await import('../web/app/imports/api/common/chat-intents/design.mjs')
  const { EXPORT_ROWS } = await import('../web/app/imports/api/common/chat-intents/export.mjs'), { PHOTO_ROWS } = await import('../web/app/imports/api/common/chat-intents/photos.mjs')
  assert.ok(ROUTED_ROWS.indexOf(DESIGN_ROWS[0]) < ROUTED_ROWS.indexOf(EXPORT_ROWS[0]) && at('pictures.find') > ROUTED_ROWS.indexOf(EXPORT_ROWS[0]) && at('pictures.find') < ROUTED_ROWS.indexOf(PHOTO_ROWS[0]))
})

test('a guest who asks for a picture reads what holds on this server: Pro or a balance where a new account has none, else that an account is enough', async () => {
  design({ on: false, pictures: true })
  const { guestIntentRefusal } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { guestPicturesHere, picturesNeedProTold } = await import('../web/app/imports/api/common/picture-words.mjs')
  const reads = () => { const { error, reason } = guestIntentRefusal(asked(), true); assert.equal(error, 'guest'); assert.equal(reason, guestPicturesHere(), 'the chat and the pictures sheet say the same'); return reason }
  const account = 'Finding pictures needs an account. Sign in to search.', pro = 'Finding pictures comes with Slatebox Pro or a balance. Signing in is the first step.'
  // before the slate's answer: a server that counts use is not taken for one that gives it to everybody
  assert.equal(reads(), account)
  globalThis.Meteor.settings.public.metered = true
  assert.equal(reads(), pro)
  picturesNeedProTold(false)
  assert.equal(reads(), account, 'its own server, counted, and Pro never needed')
  picturesNeedProTold(true)
  assert.equal(reads(), pro)
  assert.equal(guestIntentRefusal(asked(), false), null, 'a member gets the card')
})
