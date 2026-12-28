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

test('the banner waits for the canvas: nothing shows it on a page without a slate', () => {
  const banner = ui('components/PhoneAppBanner.jsx')
  const atoms = ui('jotai/atoms.js')
  const canvas = ui('pages/Canvas.jsx')
  // the one signal is the viewed slate, null by default (every page but a viewed slate)
  assert.match(atoms, /export const phoneViewSlate = atom\(null\)/)
  assert.doesNotMatch(atoms, /phoneEditingSlate/)
  assert.match(banner, /const viewing = useAtomValue\(phoneViewSlate\)/)
  assert.match(banner, /const shown = Boolean\(phoneView && viewing && /)
  assert.match(banner, /phoneBanner\(\{ settings: Meteor\.settings, storage: storage\(\), offerEdit, join \}\)/)
  // each line its own paragraph ("Tap Edit" too), so the lines the canvas shell paints first are never outgrown
  assert.match(banner, /\{banner\.editLines\.map\(\(line\) => \(\s*<Typography key=\{line\} component="p" sx=\{\{ fontSize: 12\.5, lineHeight: 1\.3 \}\}>/)
  // only Canvas sets it, from phoneBannerSlate, and clears it when it leaves the slate
  assert.match(canvas, /const bannerSlate = phoneBannerSlate\(/)
  assert.match(canvas, /setPhoneViewSlate\(bannerOfferEdit === null \? null : \{ offerEdit: bannerOfferEdit, join: mayJoinBoard \}\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \(\) => setPhoneViewSlate\(null\), \[\]\)/)
  // a course step counts from the address, so the player never flashes the banner while its course loads
  assert.match(canvas, /learning: Boolean\(learnMode\.projectId\)/)
})
