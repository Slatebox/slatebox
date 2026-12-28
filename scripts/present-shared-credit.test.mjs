// A step with several pictures names them all in one credit: a collection and a license they share once, a long title shortened, a
// maker and a license never; and in Chromium, in every style on the smallest screens, that credit stands under the step's own words.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { creditLine, sharedCredits } from '../web/app/imports/api/common/picture-credit.mjs'
import { STYLES, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'

const CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
const work = (title, by, date, source = 'The Metropolitan Museum of Art', license = CC0) => creditLine({ title, by, date, source, ...license })

test('several credits read as one: what they share is said once, and nothing is shortened while it fits', () => {
  assert.equal(sharedCredits([work('The Mill', 'John Crome', '1806'), work('Harbor', 'Claude Monet', '1870'), work('Bowl', '', '1200 BC')]),
    'The Mill, John Crome, 1806; Harbor, Claude Monet, 1870; Bowl, 1200 BC. The Metropolitan Museum of Art. CC0 1.0.')
  assert.equal(sharedCredits([work('The Mill', 'John Crome', '1806'), work('Harbor', 'Claude Monet', '1870', 'Art Institute of Chicago'), work('Boats', 'Claude Monet', '1871')]),
    'The Mill, John Crome, 1806; Boats, Claude Monet, 1871. The Metropolitan Museum of Art. Harbor, Claude Monet, 1870. Art Institute of Chicago. All CC0 1.0.')
  // a license that asks for the name keeps its address, and each work its own license where they differ
  const by = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' }
  assert.equal(sharedCredits([work('Volcano', 'Ana Ruiz', '', 'Wikimedia Commons', by), work('The Mill', 'John Crome', '1806')]),
    'Volcano, Ana Ruiz. Wikimedia Commons. CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), resized. The Mill, John Crome, 1806. The Metropolitan Museum of Art. CC0 1.0.')
  assert.equal(sharedCredits(['example.org', work('The Mill', 'John Crome', '1806')]), 'The Mill, John Crome, 1806. The Metropolitan Museum of Art. CC0 1.0. example.org', 'a credit in other words stays as it is')
  assert.equal(sharedCredits(['example.org', 'example.com']), 'example.org example.com')
})

test('a long credit of several pictures is cut in its titles alone', () => {
  const makers = ['Jean-Baptiste-Camille Corot', 'Unidentified maker of the workshop on the quay', 'Katsushika Hokusai (Japanese, 1760–1849)']
  const long = makers.map((by, k) => work(`${'A Wooden Bridge over the Tiber near the Mill of Saint Bartholomew '.repeat(2).slice(0, 80).trim()} ${k}`, by, '1826'))
  const said = sharedCredits(long)
  assert.ok(said.length <= 260 && said.length > 230, `${said.length} letters`)
  for (const by of makers) assert.ok(said.includes(`…, ${by}, 1826`), by)
  assert.ok(said.endsWith('. The Metropolitan Museum of Art. CC0 1.0.'))
  // where names and licenses alone are longer than that they stay whole
  const names = [0, 1, 2].map((k) => `${'Unidentified maker of the workshop of the brothers on the quay after a drawing'} ${k}`)
  const full = sharedCredits(names.map((by, k) => work(`View of the old wooden bridge over the river seen from the mill ${k}`, by, '1895')))
  assert.ok(full.length > 260)
  for (const by of names) assert.ok(full.includes(by), by)
  // the short title stays while a long one can give
  assert.match(sharedCredits([work('Bowl', makers[1], '1200'), long[0], long[1]]), /^Bowl, /)
})

const nodes = []
for (let g = 0; g < 3; g += 1) {
  const kids = [0, 1, 2].map((k) => `g${g}k${k}`)
  nodes.push({ options: { id: `g${g}`, xPos: g * 720, yPos: 100, width: 260, height: 90, text: `Group ${g + 1} of the harbor`, fontSize: 20, backgroundColor: '#7c9cc4', shape: 'rectangle' }, relationships: { associations: kids.map((childId) => ({ childId, parentId: `g${g}` })) } })
  kids.forEach((id, j) => nodes.push({ options: { id, xPos: g * 720 + j * 215 - 120, yPos: 420, width: 190, height: 90, text: `Point ${j + 1} of group ${g + 1}, which matters`, fontSize: 16, backgroundColor: '#ffffff', shape: 'rectangle' }, relationships: { associations: [] } }))
}
const CREDITS = {
  150: (k) => work(`A Wooden Bridge over the Tiber near the Mill of Saint Bartholomew, Evening ${k}`, 'Jean-Baptiste-Camille Corot', '1826'),
  240: (k) => work(`${'View of the old wooden bridge over the river seen from the mill in the early morning light'.slice(0, 86)} ${k}`, `${'Unidentified maker of the workshop of the brothers on the quay after a drawing'} ${k}`, '1895', 'The Metropolitan Museum of Art, New York'),
}
const picture = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/></svg>`)}`
const COLORS = ['#c0392b', '#2471a3', '#1e8449']
function talk(style, credit, pictures = 3) {
  const images = COLORS.slice(0, pictures).map((_, k) => ({ query: `q${k}`, prompt: '', why: 'pictures it', url: `https://a.example/p${k}.svg`, source: 'search', credit: `${credit(k)} · https://x.example/${k}` }))
  const { slate, deck } = wearStyle(JSON.stringify({ options: { id: 's', name: 'Harbor' }, nodes }), style, { direction: { style: { id: style }, title: 'Harbor day', steps: [{ layout: 'overview', nodeIds: nodes.map((n) => n.options.id), caption: 'The day.' }, { layout: pictures > 1 ? 'sweep' : 'split', nodeIds: nodes.map((n) => n.options.id), caption: 'Three places on one river.', ...(pictures > 1 ? { images } : { image: images[0] }) }] } })
  const text = COLORS.reduce((said, color, k) => said.replaceAll(`https://a.example/p${k}.svg`, picture(color)), typeof slate === 'string' ? slate : JSON.stringify(slate))
  return { slate: JSON.parse(text), deck, step: deck.steps.findLastIndex((step) => step.credits?.length === pictures) }
}

const PHONES = [[667, 375], [320, 568]]
test('in every style, no lit words stand under the credit of three pictures on a small phone, upright and on its side', { skip: missing }, (t) => clear(t, { screens: PHONES }))
// (what the page writes over a step stands at the foot, over the controls: the credit is over those words, of one picture too)
test('with a step\'s words at the foot of the stage, the credit stands over them, and no lit words of the slate under it', { skip: missing }, (t) => clear(t, { screens: [[1440, 900], [320, 568]], foot: 60, only: 1 }))

/** foot: how high the step's words come above the controls; only: tried with so many credits too. */
async function clear(t, { screens, foot = 0, only = 0 }) {
  // (each style first without its credits: what is lit there is lit with them too)
  const talks = Object.fromEntries(Object.keys(STYLES).flatMap((style) => {
    const bare = talk(style, CREDITS[150])
    bare.deck.steps.forEach((step) => { delete step.credits })
    const few = only && talk(style, CREDITS[150])
    if (few) few.deck.steps.forEach((step) => { if (step.credits) step.credits = step.credits.slice(0, only) })
    return [[`${style}-none`, bare], ...Object.entries(CREDITS).map(([letters, credit]) => [`${style}-${letters}`, talk(style, credit)]), ...(few ? [[`${style}-few`, few]] : [])]
  }))
  for (const [name, one] of Object.entries(talks)) if (name.endsWith('-few')) one.step = talks[name.replace(/few$/, '150')].step
  for (const [name, { step }] of Object.entries(talks)) assert.ok(step >= 0, `${name} has a step with several pictures`)
  const h = await openHarness({ talks })
  t.after(() => h.close())
  const bad = []
  let seen = 0, litBare = []
  for (const [width, height] of screens) {
    const tab = await h.page({ width, height })
    for (const [name, { step }] of Object.entries(talks)) {
      const got = await tab.evaluate(async ({ name, step, foot }) => {
        window.player?.destroy?.()
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(name, { lift: false, reduced: true })
        window.player.setInset(52)
        if (foot) window.player.setWords(Array(20).fill(foot), { foot: true })
        await window.player.goTo(step, { instant: true })
        await new Promise((done) => { setTimeout(done, 450) })
        const all = document.querySelectorAll('[data-presentation-credit]'), credit = all[all.length - 1], r = credit.getBoundingClientRect()
        const under = [...document.querySelectorAll('g[data-node-id]')].filter((g) => {
          const words = g.querySelector('text')
          if (Number(getComputedStyle(g).opacity) < 0.9 || !words?.textContent.trim()) return false
          const b = words.getBoundingClientRect()
          return Math.min(b.right, r.right) - Math.max(b.left, r.left) > 2 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 2
        }).map((g) => g.getAttribute('data-node-id'))
        const lit = [...document.querySelectorAll('g[data-node-id]')].filter((g) => Number(getComputedStyle(g).opacity) >= 0.9 && g.querySelector('text')?.textContent.trim()).map((g) => g.getAttribute('data-node-id'))
        return { under, lit, text: credit.textContent, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight - 52 - 16 - foot, whole: credit.scrollHeight <= credit.clientHeight + 1 }
      }, { name, step, foot })
      if (name.endsWith('-none')) { litBare = got.lit; continue }
      seen += 1
      const gone = litBare.filter((id) => !got.lit.includes(id))
      if (process.env.SHOTS) await tab.screenshot({ path: `${process.env.SHOTS}/${name}-${width}x${height}.png` })
      if (got.under.length || !got.inside || !got.whole || gone.length || !got.text.endsWith('CC0 1.0.')) bad.push(`${name} ${width}x${height} gone ${gone} ${JSON.stringify(got)}`)
    }
    await tab.context().close()
  }
  assert.deepEqual(bad, [])
  assert.equal(seen, Object.keys(STYLES).length * (only ? 6 : 4))
}

// Each of these goes red when the presenter stops doing what it names: its line for several pictures, and the credit's room in 3D.
test('the presenter writes several pictures\' credits as one text, and a single picture\'s as it is', { skip: missing }, async (t) => {
  const played = talk('editorial', CREDITS[150])
  const single = played.deck.steps.findIndex((step) => !step.credits?.length), several = played.deck.steps[played.step].credits
  assert.ok(single >= 0 && several.length === 3)
  played.deck.steps[single].credits = [several[0]]
  const h = await openHarness({ talks: { played } })
  t.after(() => h.close())
  const tab = await h.page({ width: 667, height: 375 })
  const said = await tab.evaluate(async ([one, more]) => {
    await window.play('played', { lift: false, reduced: true })
    const line = async (step) => { await window.player.goTo(step, { instant: true }); return document.querySelector('[data-presentation-credit]').textContent }
    return [await line(one), await line(more)]
  }, [single, played.step])
  assert.deepEqual(said, [`Pictures: ${played.deck.steps[single].credits[0]}`, `Pictures: ${sharedCredits(several)}`])
  assert.notEqual(sharedCredits(several), several.join(', '), 'and that is another text than the credits in a row')
})

test('in 3D the camera leaves the credit of several pictures its room too', { skip: missing }, async (t) => {
  const talks = Object.fromEntries(Object.keys(STYLES).map((style) => {
    const one = talk(style, CREDITS[240])
    one.deck.steps[one.step].lift = { move: 'rise', set: true }
    return [style, one]
  }))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  const seen = []
  for (const [width, height] of [[667, 375], [320, 568]]) {
    // the room the 3D view is asked to leave free, as it is asked for it
    const tab = await h.page({ width, height, init: () => {
      let view = null
      Object.defineProperty(window, 'view', { get: () => view, set: (made) => { view = made; const { frameFor } = made; made.frameFor = (shot, cast, room) => { window.room = room; return frameFor.call(made, shot, cast, room) } } })
    } })
    for (const [style, { step }] of Object.entries(talks)) {
      const got = await tab.evaluate(async ({ style, step }) => {
        window.room = null
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(style, { reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        for (const end = performance.now() + 12000; !window.player.lifted() && performance.now() < end;) await new Promise((done) => { setTimeout(done, 50) })
        const all = document.querySelectorAll('[data-presentation-credit]')
        return { up: window.player.lifted(), room: window.room, needs: innerHeight - all[all.length - 1].getBoundingClientRect().top }
      }, { style, step })
      seen.push({ where: `${style} ${width}x${height}`, ...got })
    }
    await tab.context().close()
  }
  assert.deepEqual(seen.filter(({ up }) => !up).map(({ where }) => where), [], 'every one of them stands in 3D')
  assert.deepEqual(seen.filter(({ room, needs }) => !(room?.bottom >= needs)), [], 'nothing it lights is framed under the credit')
})

// (the caption, dimmed or not: a phone that cuts its edge off dims it, and it is read all the same)
test('one long credit has its room on a small phone too', { skip: missing }, async (t) => {
  const talks = Object.fromEntries(['editorial', 'stage', 'journey', 'calm'].map((style) => [style, talk(style, CREDITS[240], 1)]))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  const bad = []
  for (const [width, height] of [[320, 568], [667, 375]]) {
    const tab = await h.page({ width, height })
    for (const [name, { step }] of Object.entries(talks)) {
      assert.ok(step > 0, name)
      const under = await tab.evaluate(async ({ name, step }) => {
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(name, { lift: false, reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        await new Promise((done) => { setTimeout(done, 450) })
        const r = [...document.querySelectorAll('[data-presentation-credit]')].at(-1).getBoundingClientRect()
        return [...document.querySelectorAll('g[data-node-id]')].filter((g) => {
          const b = g.querySelector('text')?.getBoundingClientRect()
          return b?.width && Math.min(b.right, r.right) - Math.max(b.left, r.left) > 2 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 2
        }).map((g) => g.textContent.trim()).filter((words) => words.startsWith('Three places'))
      }, { name, step })
      if (under.length) bad.push(`${name} ${width}x${height}: ${under.join(' | ')}`)
    }
    await tab.context().close()
  }
  assert.deepEqual(bad, [])
})

// Measured on what is DRAWN in 3D: the flat notes lie hidden under it, in other places.
test('in 3D the pictures a credit speaks of are drawn whole, and clear of it', { skip: missing, timeout: 180000 }, async (t) => {
  const talks = Object.fromEntries(['sketch', 'stage', 'editorial'].map((style) => {
    const one = talk(style, CREDITS[240])
    one.deck.steps[one.step].lift = { move: 'rise', set: true }
    return [style, one]
  }))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  if (/swiftshader|llvmpipe|software/i.test(h.renderer) || !h.renderer) return t.skip(browserSkip(`this browser has no graphics chip (${h.renderer || 'no WebGL2'})`))
  const bad = []
  for (const [width, height] of [[667, 375], [320, 568], [1440, 810]]) {
    const tab = await h.page({ width, height })
    await reads(tab)
    for (const [name, { step }] of Object.entries(talks)) {
      const box = await tab.evaluate(async ({ name, step }) => {
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(name, { reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        if (!await window.risen()) return null
        await new Promise((done) => { setTimeout(done, 500) })
        const credit = [...document.querySelectorAll('[data-presentation-credit]')].at(-1), { left, top, right, bottom } = credit.getBoundingClientRect()
        credit.style.visibility = 'hidden'
        return { left, top, right, bottom }
      }, { name, step })
      assert.ok(box, `${name} ${width}x${height} rises`)
      const picture = await tab.screenshot()
      if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/3d-${name}-${width}x${height}.png`, picture)
      // the red, the blue and the green one, by their hue: light and shadow change how bright they are
      const seen = await tab.evaluate(async ({ b64, box }) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), { width, height } = bitmap
        const pen = new OffscreenCanvas(width, height).getContext('2d')
        pen.drawImage(bitmap, 0, 0)
        const { data } = pen.getImageData(0, 0, width, height)
        const hues = [(r, g, b) => r > 1.8 * g && r > 1.8 * b && r > 90 && Math.abs(g - b) < 45, (r, g, b) => b > 1.3 * g && b > 2.2 * r && g > 70, (r, g, b) => g > 1.6 * r && g > 1.3 * b && r < 90 && g > 70]
        const all = hues.map(() => ({ drawn: 0, under: 0, cut: 0 }))
        for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) hues.forEach((is, k) => {
          const i = 4 * (y * width + x)
          if (!is(data[i], data[i + 1], data[i + 2])) return
          all[k].drawn += 1
          if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) all[k].under += 1
          if (!x || !y || x === width - 1 || y === height - 1) all[k].cut += 1
        })
        return all
      }, { b64: picture.toString('base64'), box })
      if (seen.some(({ drawn, under, cut }) => drawn < 500 || under || cut)) bad.push(`${name} ${width}x${height}: ${JSON.stringify(seen)}`)
    }
    await tab.context().close()
  }
  assert.deepEqual(bad, [])
})

// Each of these goes red when the presenter stops doing what it names: its line for several pictures, and the credit's room in 3D.
test('the presenter writes several pictures\' credits as one text, and a single picture\'s as it is', { skip: missing }, async (t) => {
  const played = talk('editorial', CREDITS[150])
  const single = played.deck.steps.findIndex((step) => !step.credits?.length), several = played.deck.steps[played.step].credits
  assert.ok(single >= 0 && several.length === 3)
  played.deck.steps[single].credits = [several[0]]
  const h = await openHarness({ talks: { played } })
  t.after(() => h.close())
  const tab = await h.page({ width: 667, height: 375 })
  const said = await tab.evaluate(async ([one, more]) => {
    await window.play('played', { lift: false, reduced: true })
    const line = async (step) => { await window.player.goTo(step, { instant: true }); return document.querySelector('[data-presentation-credit]').textContent }
    return [await line(one), await line(more)]
  }, [single, played.step])
  assert.deepEqual(said, [`Pictures: ${played.deck.steps[single].credits[0]}`, `Pictures: ${sharedCredits(several)}`])
  assert.notEqual(sharedCredits(several), several.join(', '), 'and that is another text than the credits in a row')
})

test('in 3D the camera leaves the credit of several pictures its room too', { skip: missing }, async (t) => {
  const talks = Object.fromEntries(Object.keys(STYLES).map((style) => {
    const one = talk(style, CREDITS[240])
    one.deck.steps[one.step].lift = { move: 'rise', set: true }
    return [style, one]
  }))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  const seen = []
  for (const [width, height] of [[667, 375], [320, 568]]) {
    // the room the 3D view is asked to leave free, as it is asked for it
    const tab = await h.page({ width, height, init: () => {
      let view = null
      Object.defineProperty(window, 'view', { get: () => view, set: (made) => { view = made; const { frameFor } = made; made.frameFor = (shot, cast, room) => { window.room = room; return frameFor.call(made, shot, cast, room) } } })
    } })
    for (const [style, { step }] of Object.entries(talks)) {
      const got = await tab.evaluate(async ({ style, step }) => {
        window.room = null
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(style, { reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        for (const end = performance.now() + 12000; !window.player.lifted() && performance.now() < end;) await new Promise((done) => { setTimeout(done, 50) })
        const all = document.querySelectorAll('[data-presentation-credit]')
        return { up: window.player.lifted(), room: window.room, needs: innerHeight - all[all.length - 1].getBoundingClientRect().top }
      }, { style, step })
      seen.push({ where: `${style} ${width}x${height}`, ...got })
    }
    await tab.context().close()
  }
  assert.deepEqual(seen.filter(({ up }) => !up).map(({ where }) => where), [], 'every one of them stands in 3D')
  assert.deepEqual(seen.filter(({ room, needs }) => !(room?.bottom >= needs)), [], 'nothing it lights is framed under the credit')
})

// (the caption, dimmed or not: a phone that cuts its edge off dims it, and it is read all the same)
test('one long credit has its room on a small phone too', { skip: missing }, async (t) => {
  const talks = Object.fromEntries(['editorial', 'stage', 'journey', 'calm'].map((style) => [style, talk(style, CREDITS[240], 1)]))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  const bad = []
  for (const [width, height] of [[320, 568], [667, 375]]) {
    const tab = await h.page({ width, height })
    for (const [name, { step }] of Object.entries(talks)) {
      assert.ok(step > 0, name)
      const under = await tab.evaluate(async ({ name, step }) => {
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(name, { lift: false, reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        await new Promise((done) => { setTimeout(done, 450) })
        const r = [...document.querySelectorAll('[data-presentation-credit]')].at(-1).getBoundingClientRect()
        return [...document.querySelectorAll('g[data-node-id]')].filter((g) => {
          const b = g.querySelector('text')?.getBoundingClientRect()
          return b?.width && Math.min(b.right, r.right) - Math.max(b.left, r.left) > 2 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 2
        }).map((g) => g.textContent.trim()).filter((words) => words.startsWith('Three places'))
      }, { name, step })
      if (under.length) bad.push(`${name} ${width}x${height}: ${under.join(' | ')}`)
    }
    await tab.context().close()
  }
  assert.deepEqual(bad, [])
})

// Measured on what is DRAWN in 3D: the flat notes lie hidden under it, in other places.
test('in 3D the pictures a credit speaks of are drawn whole, and clear of it', { skip: missing, timeout: 180000 }, async (t) => {
  const talks = Object.fromEntries(['sketch', 'stage', 'editorial'].map((style) => {
    const one = talk(style, CREDITS[240])
    one.deck.steps[one.step].lift = { move: 'rise', set: true }
    return [style, one]
  }))
  const h = await openHarness({ talks })
  t.after(() => h.close())
  if (/swiftshader|llvmpipe|software/i.test(h.renderer) || !h.renderer) return t.skip(browserSkip(`this browser has no graphics chip (${h.renderer || 'no WebGL2'})`))
  const bad = []
  for (const [width, height] of [[667, 375], [320, 568], [1440, 810]]) {
    const tab = await h.page({ width, height })
    await reads(tab)
    for (const [name, { step }] of Object.entries(talks)) {
      const box = await tab.evaluate(async ({ name, step }) => {
        document.getElementById('host').style.setProperty('--sbp-bar-gap', '16px')
        await window.play(name, { reduced: true })
        window.player.setInset(52)
        await window.player.goTo(step, { instant: true })
        if (!await window.risen()) return null
        await new Promise((done) => { setTimeout(done, 500) })
        const credit = [...document.querySelectorAll('[data-presentation-credit]')].at(-1), { left, top, right, bottom } = credit.getBoundingClientRect()
        credit.style.visibility = 'hidden'
        return { left, top, right, bottom }
      }, { name, step })
      assert.ok(box, `${name} ${width}x${height} rises`)
      const picture = await tab.screenshot()
      if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/3d-${name}-${width}x${height}.png`, picture)
      // the red, the blue and the green one, by their hue: light and shadow change how bright they are
      const seen = await tab.evaluate(async ({ b64, box }) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), { width, height } = bitmap
        const pen = new OffscreenCanvas(width, height).getContext('2d')
        pen.drawImage(bitmap, 0, 0)
        const { data } = pen.getImageData(0, 0, width, height)
        const hues = [(r, g, b) => r > 1.8 * g && r > 1.8 * b && r > 90 && Math.abs(g - b) < 45, (r, g, b) => b > 1.3 * g && b > 2.2 * r && g > 70, (r, g, b) => g > 1.6 * r && g > 1.3 * b && r < 90 && g > 70]
        const all = hues.map(() => ({ drawn: 0, under: 0, cut: 0 }))
        for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) hues.forEach((is, k) => {
          const i = 4 * (y * width + x)
          if (!is(data[i], data[i + 1], data[i + 2])) return
          all[k].drawn += 1
          if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) all[k].under += 1
          if (!x || !y || x === width - 1 || y === height - 1) all[k].cut += 1
        })
        return all
      }, { b64: picture.toString('base64'), box })
      if (seen.some(({ drawn, under, cut }) => drawn < 500 || under || cut)) bad.push(`${name} ${width}x${height}: ${JSON.stringify(seen)}`)
    }
    await tab.context().close()
  }
  assert.deepEqual(bad, [])
})
