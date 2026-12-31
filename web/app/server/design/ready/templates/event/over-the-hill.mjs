// "Over the hill": one drawn place over the whole page, the title large in its sky, the facts on the ground in front.
import { Fill, Frame, Line, Row, Stack, after } from '../../lib/flow.mjs'
import { art, face, landscape, w } from '../../lib/theme.mjs'
import { SCENES } from '../../art/church.mjs'
import { DOINGS } from '../../art/doings.mjs'
import { PLACES, brushes } from '../../art/town.mjs'
import { joined, textOf } from '../../art/bits.mjs'

const ALL = { ...SCENES, ...PLACES, ...DOINGS }
const label = face('Work Sans', 700, [11, 12.5, 15], 1.2, { caps: true, spacing: 0.1, least: 10.8 }), small = face('Work Sans', 600, [12.2, 16.5, 22], 1.26, { least: 11.6, balance: true }), fact_ = face('Work Sans', 700, [19, 25, 36], 1.14, { least: 13, balance: true, lines: 4 }), foot_ = face('Work Sans', 700, [13, 17, 22], 1.2, { least: 11.6 }), line = face('Work Sans', 600, [14, 19, 26], 1.25, { balance: true, lines: 2 })
const PAIRS = {
  anton: { head: face('Anton', 400, [30, 90, 170], 1.04, { caps: true, balance: true, lines: 3, spacing: 0.005 }), line, big: face('Anton', 400, [25, 42, 66], 1.06, { caps: true, lines: 2, balance: true }), label, small, fact: fact_, foot: foot_ },
  slab: { head: face('Alfa Slab One', 400, [25, 74, 140], 1.04, { balance: true, lines: 3, spacing: -0.01 }), line, big: face('Alfa Slab One', 400, [21, 34, 52], 1.1, { lines: 2, balance: true }), label, small, fact: fact_, foot: foot_ },
}
const fact = (id, name, v, more, { role = 'small', color = 'ink' } = {}) => v && Stack([after(w(`${id}_label`, name, 'label', { color: 'accentWord', part: `${name} (label)`, lines: 1 }), role === 'big' ? [7, 14, 18] : [5.5, 10, 13]), after(w(id, v, role, { part: name, color, quiet: role === 'big' ? null : 'soft' }), role === 'big' ? [7, 13, 17] : [5, 8, 11]), more])
function page(d, c) {
  const L = d.labels, tall = c.page.height / c.page.width, screen = c.page.unit === 'px', story = tall > 1.6, wide = tall < 0.9, square = !wide && tall < 1.1
  const items = (d.what ?? []).filter((x) => textOf(x?.text ?? x)).slice(0, 6), under = joined([d.line, null])
  const time = w('time', d.time, 'fact', { part: 'Time', quiet: 'soft' }), address = w('address', d.address, 'small', { part: 'Address', quiet: 'soft', color: 'quiet' }), last = joined([d.price, d.act], screen ? '  ·  ' : '\n')
  const day = fact('day', L.day, d.day, time, { role: 'big', color: 'accentWord' }), place = fact('place', L.place, d.place, address, { role: 'fact' }), act = last && fact('act', d.act ? L.act : L.price, last)
  const kids = [day, place, act].filter(Boolean), head = story ? 14 : wide ? 5 : 4.4
  // what there is stands under the facts, in two columns, and the ground is higher for it
  const split = [0, 1].map((k) => items.filter((_, i) => i % 2 === k)), list = items.length ? Row(split.map((some, k) => (some.length ? Stack(some.map((one, i) => after(w(`what${i * 2 + k + 1}`, one.text ?? one, 'small', { quiet: 'soft', part: `What there is ${i * 2 + k + 1}` }), [6, 9, 13]))) : Stack([]))), { gap: 26 }) : null
  const full = square && items.length && last // (a square with every part filled: the line and what to do across the page, on the ground)
  const wide3 = Stack([after(w('line', under, 'line', { align: 'center', part: 'Line' }), [8, 14, 20]), after(Row([day, place].filter(Boolean), { cols: [1, 1], gap: 22 }), [8, 14, 20]), act].filter(Boolean))
  const facts = screen ? Row([day, Stack([after(place, [8, 18, 24]), act].filter(Boolean))].filter(Boolean), { cols: [1, 1], gap: 22 }) : Row(kids, { cols: kids.length === 3 ? (/\S{15}/.test(textOf(d.place)) ? [1.15, 1.25, 0.8] : [1.25, 1, 1]) : [1.25, 1], gap: 26 })
  // (no day, no place and nothing to do has a line of its own: what they wrote is what there is to read, and stands large)
  const told = items.length && !kids.length ? Stack(items.map((one, i) => after(w(`what${i + 1}`, one.text ?? one, items.length < 4 ? 'fact' : 'small', { align: 'center', quiet: 'soft', part: `What there is ${i + 1}` }), [8, 14, 20]))) : null
  const rows = told ? 0 : Math.ceil(items.length / 2), first = (wide ? 27 : story ? 32 : screen ? 29 : 23) + (rows ? 1.5 + rows * (wide ? 4 : 3) : 0)
  return [first, first + (wide ? 8 : 9), ...(square ? [first + (full ? 34.5 : 27)] : screen && !story ? [first + 17] : [])].map((ground, i) => { const foot = 100 - ground, across = i === 2 && full, less = i ? (story ? 9 : (square ? 5 + 4 * (i - 1) : screen ? 9 : 5)) : 0; return { name: `${story ? 'story' : screen ? 'post' : 'poster'}${i ? ', much to say' : ''}`, tree: Frame([
    story && { at: [0, 0, 100, 27], kid: Fill((x, y, W, H, k) => art('sky', 'Sky', [x, y, W, H], [0, 0, W, H], `<rect width="${W}" height="${H}" ${brushes(k.color).fill('main')}/>`, 'Plain sky', k)) },
    { at: [0, story ? 26 : 0, 100, foot + 0.2 - (story ? 26 : 0)], kid: Fill((x, y, W, H, k) => across ? art('picture', 'Picture', [x, y, W, H], [0, 0, W, H], `<rect width="${W}" height="${H * 0.99}" ${brushes(k.color).fill('main')}/><path d="M0 ${H}V${H * 0.985}Q${W * 0.36} ${H * 0.9} ${W} ${H * 0.97}V${H}z" ${brushes(k.color).fill('paper')}/>`, 'A plain sky over one low hill', k) : landscape(ALL[d.scene], [x, y, W, H], { ...k, free: c.page.height * (story ? 0.24 : wide ? 0.34 : screen ? 0.425 : 0.4) * [1, 0.9, square ? 0.72 : 0.8][i] })) },
    { at: [8, head, 84, screen ? 2.8 : 2.4], kid: w('host', d.host, 'label', { align: 'center', color: 'onBand', lines: 1, part: 'Who it is from' }) },
    { at: [6, head + (square ? 3.4 : wide ? 5 : 4), 88, (story ? 23 : square ? 24.2 : wide ? 20 : 23.6) - less], v: 'middle', framed: true, kid: w('title', d.title, 'head', { align: 'center', color: 'onBand', part: 'Title' }) },
    { at: [11, head + (story ? 28.6 : wide ? 26.6 : 30.2) - less, 78, 5.8], kid: across ? null : w('line', under, 'line', { align: 'center', color: 'onBand', part: 'Line' }), most: 0.8 },
    { at: [7, foot + (screen ? 3 : 2), 86, ground - (story ? 14.4 : across ? 10.6 : screen ? 10.2 : wide ? 7.4 : 8.6)], v: 'middle', kid: told ?? (list ? Stack([after(across ? wide3 : facts, [6, 15, 22]), after(Line('rule', 'line', 2), [6, 15, 22]), list]) : facts), most: 0.9 },
    { at: [7, story ? 91 : screen ? 95 : 95.4, 86, 2.4], v: 'middle', kid: w('reach', d.reach, 'foot', { align: 'center', color: 'quiet', lines: 1, part: 'How to reach us' }), most: 0.8 },
  ]) } })
}
export default {
  id: 'event/over-the-hill', family: 'event', name: 'Over the hill',
  is: 'A poster that is one drawn place (fields, a soccer field, a dog park, a corner to read in, a camp, a school, a street, a park, the shore, a snowy hill), with a huge title in its sky.', good: 'an outdoor event for everyone: a fair, a picnic, a race, a block party, a game, a camp; a book event', not: 'an evening indoors, a sale, a memorial, more than 4 things listed',
  kinds: ['event-flyer', 'poster', 'fundraiser-flyer'], tags: ['outdoor', 'loud', 'community'],
  takes: { title: 48, line: 90, what: [0, 4], photo: false }, needs: ['title', 'day'], sizes: ['letter', 'a4', 'poster', 'wide11', 'post', 'square', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: {
    winter: { main: '#1b4a5c', accent: '#cf4229', sun: '#f0b440', paper: '#fbf7ee' }, meadow: { main: '#24543f', accent: '#c8502b', sun: '#f2c14e', paper: '#fbf8ea' }, night: { main: '#262a56', accent: '#c23f5e', sun: '#f4c659', paper: '#fdf7ec' },
    sea: { main: '#145374', accent: '#d9482b', sun: '#f7c548', paper: '#fdf8ea' }, brick: { main: '#7d2f2a', accent: '#b8431f', sun: '#f4bb4a', paper: '#fdf6e8' } },
  scenes: { fields: { theme: 'meadow', on: ['farm', 'harvest', 'plant', 'spring', 'orchard', 'country'] },
    pitch: { theme: 'meadow', on: ['soccer', 'soccer game', 'soccer camp', 'soccer tournament'] }, dogrun: { theme: 'meadow', on: ['dog', 'dogs', 'puppy', 'puppies', 'dog park', 'dog walk', 'dog show', 'adoption day'] }, reading: { theme: 'night', on: ['book club', 'book sale', 'books', 'library', 'reading', 'story time', 'storytime', 'author'] }, camp: { theme: 'night', on: ['camp', 'camping', 'campout', 'campfire', 'bonfire', 'scouts', 'scout', 'troop'] },
    park: { theme: 'meadow', on: ['picnic', 'park', 'summer', 'kite', 'family day', 'cookout', 'race', 'run', 'marathon', '5k', '10k'] }, street: { theme: 'night', on: ['block party', 'street', 'neighborhood', 'neighbors', 'town', 'market', 'yard sale', 'open house', 'tenant', 'tenants', 'residents', 'apartment', 'apartments', 'building', 'hoa'] },
    school: { theme: 'brick', shows: ['school'], on: ['school', 'class', 'pta', 'teacher', 'students'] }, shore: { theme: 'sea', on: ['beach', 'sea', 'sailing', 'regatta', 'lake', 'harbor', 'rowing', 'boats', 'sailboat', 'boathouse', 'canoe', 'kayak'] }, village: { theme: 'meadow', shows: ['church'], on: ['church', 'parish', 'chapel'] },
    slope: { theme: 'winter', on: ['sled', 'sledding', 'snow', 'winter', 'toboggan', 'ski'] }, hill: { theme: 'winter', shows: ['church'], on: ['sled', 'sledding', 'snow', 'winter'] } },
  one: page,
}
