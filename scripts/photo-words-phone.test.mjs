// The card that asks what a photo shows, on a phone: at 320px its hint read "For screen rea". The real card, laid out in
// Chromium with the app's font.
// Run: node --import ./scripts/one-engine.mjs --test scripts/photo-words-phone.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { browserSkip } from './lib/test-skips.mjs'

// nothing is drawn or sent here: the canvas's own drawing and the upload's headers need Meteor
registerHooks({ resolve: (specifier, context, next) => (/\/(executeSlateOperations|uploadHeaders)$/.test(specifier) ? { url: 'data:text/javascript,export default () => {}', shortCircuit: true } : next(specifier, context)) })
const { React, chromium, laidOut, load } = await import('./lib/render-in-chromium.mjs')
const { WordsCard } = await load('imports/ui/components/photos/PhotoLayer.jsx')

test('the hint is read whole, and Skip and the close button stay a finger wide', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const card = React.createElement(WordsCard, { place: { position: 'absolute', left: 12, top: 12 }, picture: 'data:,', held: '', at: 0, of: 12, onSave() {}, onClose() {} })
  const got = await laidOut(card, [320, 360, 390], () => {
    const input = document.querySelector('input'), style = getComputedStyle(input)
    const pen = document.createElement('canvas').getContext('2d')
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const form = document.querySelector('form').getBoundingClientRect()
    return { hint: pen.measureText(input.placeholder).width, room: input.clientWidth, size: style.fontSize, manrope: document.fonts.check('16px Manrope'), form: [form.left, form.right], buttons: [...document.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).map((b) => ({ width: b.width, height: b.height, right: b.right })) }
  }, { css: '*{box-sizing:border-box}' })
  for (const [width, { hint, room, size, manrope, form, buttons }] of Object.entries(got)) {
    assert.ok(manrope && size === '16px', `${width}: in the app's font, at a size a phone does not zoom in to`)
    assert.ok(room >= hint, `${width}: the hint takes ${hint.toFixed(1)}px and has ${room}px`)
    assert.ok(form[0] >= 0 && form[1] <= Number(width), `${width}: the card is on the screen`)
    for (const button of buttons) assert.ok(button.width >= 44 && button.height >= 44 && button.right <= form[1], `${width}: ${JSON.stringify(button)}`)
  }
})
