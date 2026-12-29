// What a place entry that sends a picture of the slate takes, drawn here in the browser when the person
// picks it (Agent places: Export > Save to, and the Present menu): the PNG at 2x, the PDF as the PDF card
// makes it, or one picture per step of the slate's presentation. The app names no tool that takes them;
// which entries ask for which is data from the server.
import { Meteor } from 'meteor/meteor'
import { slatePng } from '../../common/slatePicture.mjs'
// The PDF and slide makers (and the engine's camera sums they use) load when an entry first draws one: the places
// that hold this drawer show on pages that never load the engine (public routes, 2026-12-11).
const pdfMaker = () => import('./slatePdf')

/**
 * draw(format) for a place entry: 'png' (a data URL), 'pdf' (a data URL), 'slides' ([{ title, image }]).
 *   slate()  the slate drawn on this page (the engine), or null while it is not drawn
 *   shareId, title, pdf ({ layout, paper }: the Export dialog's choices)
 *   png()    the host's own PNG drawing, when it has one (the Export dialog's)
 *   onMissing(count)  photos that could not be read, where the host has a place to say so; onLate(names): fonts that did not come
 */
export function placeDrawer({ slate, shareId, title = 'Slate', pdf = {}, png = null, onMissing = null, onLate = null }) {
  const engineOf = () => {
    const drawn = slate?.()
    return drawn?.v2 ?? drawn ?? null
  }
  const json = (engine) => {
    const out = engine?.exportJSON?.()
    return typeof out === 'string' ? JSON.parse(out) : out ?? null
  }
  return async (format) => {
    const engine = engineOf()
    if (!engine) throw new Error('The slate is not drawn yet.')
    if (format === 'png') {
      let data = null
      if (png) data = await png()
      else {
        const late = await (await import('../../common/slateLetters.mjs')).lettersIn(engine)
        if (late.length) onLate?.(late)
        data = await slatePng(slate(), { base64: true }, (_, { missing }) => { if (missing) onMissing?.(missing) })
      }
      if (!data) throw new Error('The picture of the slate could not be drawn.')
      return data
    }
    if (format === 'pdf') {
      const { slatePdfBytes } = await pdfMaker()
      const made = await slatePdfBytes(engine, { layout: pdf.layout || 'fit', paper: pdf.paper || 'letter', title })
      if (made.missing) onMissing?.(made.missing)
      if (made.late.length) onLate?.(made.late)
      const bytes = made.bytes instanceof Uint8Array ? made.bytes : new Uint8Array(made.bytes)
      let text = ''
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return `data:application/pdf;base64,${btoa(text)}`
    }
    if (format === 'slides') {
      const { deckSlideImages, presentationSteps } = await pdfMaker()
      const steps = await presentationSteps({ shareId, slateJSON: json(engine), call: (...args) => Meteor.callAsync(...args) })
      if (!steps.length) throw new Error('This slate has no presentation yet. Press Present to make one.')
      return deckSlideImages(engine, steps, { onMissing, onLate })
    }
    return null
  }
}
