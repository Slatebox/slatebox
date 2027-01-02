// The phone banner ("Drag to look around, pinch to zoom. Tap Edit to make changes.") belongs only on a slate the phone is
// viewing in view mode (growth tick 64). The launch rehearsal (tick 62) found it on My slates, the pay sheet, /team, the
// course player and the 404 page, none of which has an Edit button; and a reader, who has no Edit, was told to tap it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { phoneBanner, phoneBannerSlate, phoneCanvasMode } from '../web/app/imports/ui/common/phoneView.mjs'

const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

const viewing = { phone: true, loaded: true, embedded: false, learning: false }

test('the banner speaks only for a slate in view mode on a phone', () => {
  const editor = phoneCanvasMode({ phone: true, editing: false, readOnly: false })
  const reader = phoneCanvasMode({ phone: true, editing: false, readOnly: true })
  const editing = phoneCanvasMode({ phone: true, editing: true, readOnly: false })
  assert.deepEqual(phoneBannerSlate({ ...viewing, mode: editor }), { offerEdit: true })
  assert.deepEqual(phoneBannerSlate({ ...viewing, mode: reader }), { offerEdit: false }, 'a reader views it too, with no Edit')
  assert.equal(phoneBannerSlate({ ...viewing, mode: editing }), null, 'a slate the phone edits')
  assert.equal(phoneBannerSlate({ ...viewing, phone: false, mode: phoneCanvasMode({ phone: false }) }), null, 'not a phone')
  assert.equal(phoneBannerSlate({ ...viewing, loaded: false, mode: editor }), null, 'the slate is not on the canvas yet')
  assert.equal(phoneBannerSlate({ ...viewing, embedded: true, mode: editor }), null, 'an embedded slate')
  assert.equal(phoneBannerSlate({ ...viewing, learning: true, mode: reader }), null, 'a course step: the player has its own bar and no Edit')
  assert.equal(phoneBannerSlate(), null, 'no slate at all (My slates, the pay sheet, /team, a 404)')
  assert.equal(phoneBannerSlate({}), null)
})

test('a reader is never told to tap Edit', () => {
  const none = phoneBanner({ storage: memory(), offerEdit: false })
  assert.equal(none.text, 'Drag to look around, pinch to zoom.')
  assert.equal(none.editLine, null)
  const store = phoneBanner({ settings: { public: { mobile: { appStoreUrl: 'https://apps.example.com/slatebox' } } }, storage: memory(), offerEdit: false })
  assert.equal(store.text, 'Slatebox works best in the app.')
  assert.equal(store.editLine, 'Drag to look around, pinch to zoom.')
  for (const banner of [none, store]) assert.doesNotMatch(JSON.stringify(banner), /Tap Edit/)
  // someone Edit is offered to hears of it, as before
  assert.equal(phoneBanner({ storage: memory(), offerEdit: true }).editLine, 'Tap Edit to make changes.')
})

test('someone the sharing lets comment and not edit is told to tap Comment, never Edit', () => {
  const mode = phoneCanvasMode({ phone: true, editing: false, readOnly: false })
  const seen = phoneBannerSlate({ ...viewing, mode, commentOnly: true })
  assert.deepEqual(seen, { offerEdit: false, offerComment: true })
  assert.equal(phoneBanner({ storage: memory(), ...seen }).editLine, 'Tap Comment to add a comment.')
  // where Done is offered, and for a reader: nothing to tap
  assert.equal(phoneBannerSlate({ ...viewing, mode: phoneCanvasMode({ phone: true, editing: true, readOnly: false }), commentOnly: true }), null)
  assert.deepEqual(phoneBannerSlate({ ...viewing, mode: phoneCanvasMode({ phone: true, editing: false, readOnly: true }), commentOnly: true }), { offerEdit: false })
  const canvas = ui('pages/Canvas.jsx')
  // Comment is the button at the thumb, and it starts a comment: written first, in view mode, and the server places its bubble
  assert.match(canvas, /const phoneCommenter = Boolean\(onPhone && accessLevel\.current\.isCommentOnly && !mayJoinBoard\)/)
  assert.match(canvas, /if \(accessLevel\.current\.isCommentOnly\) \{ writeCommentFirst\(\); return \}\n\s*handleNodeCreated\(addNote/)
  assert.match(canvas, /const writeCommentFirst = \(\) => \{ if \(slate\.current\) openComments\(null, bubblePlace\(slate\.current\)\) \}/)
})

test('the button under a phone\'s canvas for a commenter: Comment starts one, Done ends it; an editor\'s stays Edit', async () => {
  await import('./pay-sheet-render-hooks.mjs')
  const React = (await import('app:react')).default
  const { renderToStaticMarkup } = await import('app:react-dom/server')
  const { default: PhoneModeButton } = await import('../web/app/imports/ui/components/PhoneModeButton.jsx')
  const drawn = (props) => renderToStaticMarkup(React.createElement(PhoneModeButton, { onChange() {}, ...props }))
  assert.match(drawn({ onComment() {} }), /aria-label="Comment on this slate"/)
  assert.doesNotMatch(drawn({ onComment() {} }), /Edit/)
  assert.match(drawn({ editing: true, onComment() {} }), /aria-label="Done commenting"/)
  assert.match(drawn({}), /aria-label="Edit this slate"/)
  // both buttons: one press each, to the one that is meant
  const pressed = []
  const press = (props) => PhoneModeButton({ onChange: (on) => pressed.push(on), onComment: () => pressed.push('comment'), ...props }).props.onClick()
  press({ editing: false }); press({ editing: true }); press({ editing: false, onComment: null })
  assert.deepEqual(pressed, ['comment', false, true])
})

test('the banner waits for the canvas: nothing shows it on a page without a slate', () => {
  const banner = ui('components/PhoneAppBanner.jsx')
  const atoms = ui('jotai/atoms.js')
  const canvas = ui('pages/Canvas.jsx')
  // the one signal is the viewed slate, null by default (every page but a viewed slate)
  assert.match(atoms, /export const phoneViewSlate = atom\(null\)/)
  assert.doesNotMatch(atoms, /phoneEditingSlate/)
  assert.match(banner, /const viewing = useAtomValue\(phoneViewSlate\)/)
  assert.match(banner, /const shown = Boolean\(phoneView && viewing && /)
  assert.match(banner, /phoneBanner\(\{ settings: Meteor\.settings, storage: storage\(\), offerEdit, offerComment, join \}\)/)
  // each line its own paragraph ("Tap Edit" too), so the lines the canvas shell paints first are never outgrown
  assert.match(banner, /\{banner\.editLines\.map\(\(line\) => \(\s*<Typography key=\{line\} component="p" sx=\{\{ fontSize: 12\.5, lineHeight: 1\.3 \}\}>/)
  // only Canvas sets it, from phoneBannerSlate, and clears it when it leaves the slate
  assert.match(canvas, /const bannerSlate = phoneBannerSlate\(/)
  assert.match(canvas, /setPhoneViewSlate\(bannerOfferEdit === null \? null : \{ offerEdit: bannerOfferEdit, offerComment: bannerOfferComment, join: mayJoinBoard \}\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \(\) => setPhoneViewSlate\(null\), \[\]\)/)
  // a course step counts from the address, so the player never flashes the banner while its course loads
  assert.match(canvas, /learning: Boolean\(learnMode\.projectId\)/)
})
