// What a visitor of a published talk sees of a note is what an agent, or a person, can give it. Every key a plan may set on a
// note (slateboxjs/operations NODE_KEYS) is named here: a look, with a value to try, or not a look, with the reason. A key the
// engine has and this file does not is a failure: decide what a visitor sees of it, then add it to one of the two lists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { NODE_KEYS, contractLists } from 'slateboxjs/operations'
import { playerSlateCopy } from '../web/app/server/methods/presentationDeck.mjs'
import { plainSetInTurns } from '../web/app/server/common/plain-stored.mjs'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#123456"/></svg>'
const LOOKS = {
  text: 'Launch\nin March', shape: 'ellipse', x: 40, y: 60, width: 220, height: 130, rotationAngle: 12,
  backgroundColor: '#ffeecc', foregroundColor: '#112233', borderColor: '#445566', borderWidth: 3, borderOpacity: 0.5, borderStyle: 'dashed', opacity: 0.8,
  fontFamily: null, fontSize: 21, fontWeight: 700, fontStyle: 'italic', letterSpacing: 0.1, lineHeight: 1.6, textTransform: 'uppercase', numeric: 'tabular',
  textXAlign: 'left', textYAlign: 'bottom', textOffset: { x: 4, y: 24 }, textOpacity: 0.7, textLines: [{ fontSize: 40, color: '#aa0000', weight: 800 }, null],
  effect: 'dropShadow', fillGradient: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff', opacity: 0.5 }] },
  elevation: 'e3', shadowColor: '#551122', glow: { color: '#00ffaa', radius: 20, opacity: 0.6 },
  artwork: { svg: SVG }, role: 'title', solid: { kind: 'add', thickness: 8, base: 12, form: 'ball glass' },
}
const NOT_LOOKS = {
  animation: 'the published stage has its own reveals, and never had a note\'s own motion',
  link: 'an address is not published with a talk',
  groupId: 'editing only', templateCategory: 'editing only', hiddenControls: 'editing only', locked: 'editing only',
  part: 'editing only', cite: 'a source is read on the slate itself',
  page: 'a design is not presented yet (its studio is off): decide it there', design: 'the same; its crop is of a person\'s own picture, which is not published',
}
const lists = typeof contractLists === 'function' ? contractLists({}) : {}
const font = lists.fonts?.[0] ?? 'Roboto'
const slateWith = (options) => ({ options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60, ...options } }] })
const shown = async (options, solids = true) => JSON.parse(playerSlateCopy(await plainSetInTurns(slateWith(options)), { solids })).nodes[0].options

test('every look a plan can give a note is in the published copy, and every key of a note is decided here', async () => {
  const undecided = Object.keys(NODE_KEYS).filter((key) => !(key in LOOKS) && !(key in NOT_LOOKS))
  assert.deepEqual(undecided, [], 'new note keys: does a visitor see them? Add each to LOOKS (and to the copy, presentationDeck.mjs) or to NOT_LOOKS')
  for (const [key, given] of Object.entries(LOOKS)) {
    if (!NODE_KEYS[key]) continue // (an engine without 3D has no `solid`)
    const options = {}
    NODE_KEYS[key].store(options, key === 'fontFamily' ? font : given, { ...lists, shapes: lists.shapes ?? ['ellipse'], fonts: lists.fonts ?? [font] })
    assert.ok(Object.keys(options).length, `${key} is stored`)
    const copy = await shown(options)
    for (const [option, value] of Object.entries(options)) assert.deepEqual(copy[option], value, `${key}: ${option}`)
  }
})

test('a look has the parts that are drawn and nothing else, and one that is no such look is left out', async () => {
  const got = await shown({
    fillGradient: { type: 'radial', center: { x: 0.5, y: 0.2, by: 'Ana' }, radius: 0.7, secret: 'quokka', stops: [{ offset: 0, color: '#fff', note: 'quokka' }, { offset: 1, color: 'url(https://x.example/a.png)' }] },
    glow: { color: '#fff', radius: 4, opacity: 1, secret: 'quokka' }, textLines: [{ fontSize: 30, secret: 'quokka' }, null], madeBy: 'quokka',
  })
  assert.doesNotMatch(JSON.stringify(got), /quokka|x\.example|Ana/)
  assert.deepEqual([got.fillGradient.center, got.fillGradient.stops.length, got.glow, got.textLines], [{ x: 0.5, y: 0.2 }, 2, { color: '#fff', radius: 4, opacity: 1 }, [{ fontSize: 30 }, null]])
  for (const wrong of [null, 'red', 7, [], {}]) {
    const left = await shown({ fillGradient: wrong, textLines: wrong })
    assert.ok(!('fillGradient' in left) && !('textLines' in left), JSON.stringify(wrong))
  }
})

test('where 3D is off, and for a note without these looks, the copy is what it was', async () => {
  const looks = { fillGradient: LOOKS.fillGradient, elevation: 'e2', shadowColor: '#111111', glow: LOOKS.glow, textLines: LOOKS.textLines, numeric: 'tabular' }
  assert.deepEqual(await shown(looks, false), await shown({}, false))
  assert.deepEqual(Object.keys(await shown({ backgroundColor: '#ffffff' })), ['id', 'text', 'xPos', 'yPos', 'width', 'height', 'backgroundColor'])
})
