// What each of the designs beside each other is called, so a person can say which one: by what is drawn on it ("Bird",
// "Loaves"), by where its photo goes ("Photo on top"), or "Big letters" for the one that is type alone; and its color as another way
// to say it ("the green one"). Pure.
import { colorWord } from './act.mjs'

const SMALL = new Set(['a', 'an', 'the', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'very', 'some', 'of', 'its', 'their', 'his', 'her'])
const PART = /^(?:top|bottom|side|row|rows|pile|stack|pair|view|half|corner|bunch|group|line|piece|sprig|branch|plate|bowl)$/
const STOP = /^(?:over|under|behind|beside|in|on|at|with|through|from|by|and|that|which|as|seen|above|below|inside|across|to|for|is|are|against|between|around|near|holding|wearing|sitting|standing|running)$/
/** The thing a drawing is of: "A crescent croissant over dark roofs" → "Croissant". */
export function drawnThing(title) {
  const words = String(title ?? '').toLowerCase().split(/[,.;:(]/)[0].match(/[\p{L}'’-]+/gu) ?? []
  const first = words.findIndex((word) => STOP.test(word))
  let own = (first > 0 ? words.slice(0, first) : words).filter((word, i) => !(SMALL.has(word) && word !== 'of') || (word === 'of' && i > 0))
  const of = own.indexOf('of')
  if (of > 0) own = PART.test(own[of - 1]) ? own.slice(of + 1) : own.slice(0, of)
  const thing = own.filter((word) => word !== 'of').at(-1)
  return thing && thing.length > 2 && thing.length <= 16 ? thing[0].toUpperCase() + thing.slice(1) : null
}
const ALSO = { 'Big letters': ['letters', 'big letter'], 'Photo on top': ['photo at the top', 'top photo', 'photo above'], 'Photo below': ['photo at the bottom', 'bottom photo', 'photo under'], 'Photo on the left': ['left photo'], 'Photo on the right': ['right photo'], 'Photo in a frame': ['framed photo', 'framed'] }
/** → { name, also } for a take, apart from the names in `taken`. says: what its drawing says it is; photo: where its photo goes (photo-place.mjs); page: its color. */
export function takeName({ move, says, photo, page }, taken = []) {
  const color = /^#[0-9a-f]{6}$/i.test(page ?? '') ? colorWord(page.toLowerCase()) : null
  const thing = photo ?? (move === 'type' ? 'Big letters' : drawnThing(says))
  const name = [thing, photo ? 'Other colors' : null, color && thing ? `${color} ${thing.toLowerCase()}` : null, color, 'Another'].find((one) => one && !taken.includes(one)) ?? `Number ${taken.length + 1}`
  return { name, also: [...new Set([...(ALSO[name] ?? []), color?.toLowerCase(), color?.toLowerCase().replace(/^(?:light|dark) /, '')])].filter((word) => word && word !== name.toLowerCase()) }
}
