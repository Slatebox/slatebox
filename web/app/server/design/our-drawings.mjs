// Swap's choices that need no agent: drawings of our own that suit what a page is about, there at once and free for everybody.
// Today they are the pieces of our ready-made designs that stand by themselves (imports/api/common/library-designs). A larger
// set takes their place here, and only here: anything with `ourDrawings` as below will do. Loaded when somebody asks.

// Each file of designs with pieces that stand by themselves, and what each is about. A piece that only makes sense on its own page
// is not here.
const PIECES = [
  [() => import('../../imports/api/common/library-designs/pistachio-bar.mjs'), { bar: 'ice cream dessert sweet summer menu cold popsicle' }],
  [() => import('../../imports/api/common/library-designs/bunday.mjs'), { jammy: 'bun bakery sweet dessert pastry cafe breakfast menu doughnut', cinnamon: 'cinnamon roll bakery sweet dessert pastry cafe breakfast menu', iced: 'bun bakery sweet dessert pastry cafe sprinkles menu', knot: 'bun bakery pastry cafe breakfast' }],
  [() => import('../../imports/api/common/library-designs/night-baker.mjs'), { moon: 'croissant bakery pastry cafe breakfast bread night moon' }],
  [() => import('../../imports/api/common/library-designs/long-lunch.mjs'), { cake: 'cake birthday party celebration dessert sweet anniversary menu', lemon: 'lemon fruit summer lunch menu drink citrus fresh', fish: 'fish seafood lunch dinner menu restaurant', bread: 'bread lunch bakery dinner' }],
  [() => import('../../imports/api/common/library-designs/egg-times.mjs'), { runny: 'egg breakfast toast kitchen cooking recipe brunch', jammy: 'egg breakfast kitchen cooking recipe brunch' }],
  [() => import('../../imports/api/common/library-designs/first-bowls.mjs'), { bowl: 'noodles soup lunch dinner menu restaurant food ramen' }],
  [() => import('../../imports/api/common/library-designs/one-skewer.mjs'), { piece_2: 'tomato vegetable food garden market salad' }],
  [() => import('../../imports/api/common/library-designs/dig-in.mjs'), { carrot: 'carrot vegetable garden food market growing harvest' }],
  [() => import('../../imports/api/common/library-designs/new-mug.mjs'), { new_mug: 'mug coffee tea cafe cocoa breakfast welcome office morning' }],
  [() => import('../../imports/api/common/library-designs/full-bloom.mjs'), { dahlia: 'flower wedding garden spring summer florist bloom love' }],
  [() => import('../../imports/api/common/library-designs/paper-wedding.mjs'), { paper: 'wedding doves love flowers spring marriage' }],
  [() => import('../../imports/api/common/library-designs/reef-knot.mjs'), { ropes: 'knot rope wedding marriage together sailing' }],
  [() => import('../../imports/api/common/library-designs/hat-dinosaur.mjs'), { dinosaur: 'dinosaur birthday kids children party animal' }],
  [() => import('../../imports/api/common/library-designs/fall-fair.mjs'), { donkey: 'donkey animal farm fair fall kids', snail: 'snail animal garden slow kids' }],
  [() => import('../../imports/api/common/library-designs/slow-5k.mjs'), { snail: 'snail run race sports animal' }],
  [() => import('../../imports/api/common/library-designs/quiet-fridays.mjs'), { cat: 'cat pet animal quiet sleep rest home' }],
  [() => import('../../imports/api/common/library-designs/long-leash.mjs'), { leash: 'dog pet animal walk leash' }],
  [() => import('../../imports/api/common/library-designs/wont-forget.mjs'), { elephant: 'elephant animal zoo kids thanks' }],
  [() => import('../../imports/api/common/library-designs/bike-check.mjs'), { bicycle: 'bicycle bike cycling ride sports summer' }],
  [() => import('../../imports/api/common/library-designs/road-tested.mjs'), { ride: 'bicycle bike cycling dog hill ride' }],
  [() => import('../../imports/api/common/library-designs/empty-seat.mjs'), { boat: 'boat rowing team water sports hiring' }],
  [() => import('../../imports/api/common/library-designs/did-the-thing.mjs'), { cap: 'graduation cap school degree celebration' }],
  [() => import('../../imports/api/common/library-designs/side-b.mjs'), { record: 'record music vinyl party dance concert' }],
  [() => import('../../imports/api/common/library-designs/ten-minutes.mjs'), { speaker: 'speaker microphone event conference concert stage' }],
  [() => import('../../imports/api/common/library-designs/one-voice-short.mjs'), { singer_9: 'singer music choir concert voice' }],
  [() => import('../../imports/api/common/library-designs/gym-planets.mjs'), { planets: 'planets space school science sports ball' }],
  [() => import('../../imports/api/common/library-designs/ten-years.mjs'), { grown: 'tree growing anniversary garden spring years' }],
  [() => import('../../imports/api/common/library-designs/set-off.mjs'), { map: 'map hike walk travel trip outdoors' }],
  [() => import('../../imports/api/common/library-designs/two-brushes.mjs'), { brushes: 'toothbrush glass home couple wedding' }],
  [() => import('../../imports/api/common/library-designs/open-late.mjs'), { sill: 'books lamp plant shop reading home' }],
]
const LEAST = 120

const FOLD = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const QUIET = new Set('the and for with our your you are this that from one two new now back day all its not cream white red blue green pink black big small long over under than into page cut cuts large drawing picture'.split(' '))
// "We always run out" has nothing to do with running
const SAID = /\b(?:run|runs|running|sold|sell|selling|ran) out\b/g
const wordsOf = (text) => new Set(FOLD(text).replace(SAID, ' ').split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !QUIET.has(word)).flatMap((word) => [word, word.replace(/(?:ies)$/, 'y'), word.replace(/s$/, '')]))

let ready = null
async function pieces() {
  const files = await Promise.all(PIECES.map(async ([file, about]) => [(await file()).default, about]))
  return files.flatMap(([design, about]) => Object.entries(about).flatMap(([id, words]) => {
    const note = design.pages.flatMap(({ notes }) => notes).find((one) => one.ids?.[0] === id), art = note?.style?.artwork
    if (!art?.svg) return []
    const title = /<title>([^<]*)<\/title>/.exec(art.svg)?.[1] ?? words.split(' ')[0]
    const by = Math.max(1, LEAST / Math.min(note.width, note.height))
    return [{ id: `ours:${design.slug}:${id}`, title, svg: art.svg, tokens: art.tokens ?? {}, fit: 'meet', width: Math.round(note.width * by), height: Math.round(note.height * by), about: wordsOf(words), named: wordsOf(title) }]
  }))
}

/**
 * about: [what the drawing that is there is called, the page's words]. skip(piece): whether it is too
 * near what is there. → [{ id, title, svg, tokens, fit, width, height }], the best first, none that has nothing to do with it.
 */
export async function ourDrawings({ about = [], skip = () => false, limit = 4 } = {}, { load = pieces } = {}) {
  ready ??= load === pieces ? load().catch((error) => { ready = null; throw error }) : null
  const all = await (load === pieces ? ready : load()), [old = new Set(), page = new Set()] = about.map(wordsOf)
  const both = (a, b) => [...a].filter((word) => b.has(word))
  // what the old one is about, when it is a thing we know: beside an ice cream bar go a cake and a bun
  const near = new Set(all.filter(({ named }) => both(old, named).length > 1).flatMap((piece) => [...piece.about]))
  // (a piece's own title counts only for the same thing: other words in it mean nothing for a page)
  const scored = all.map((piece, i) => ({ piece, i, score: 2 * both(old, new Set([...piece.about, ...piece.named])).length + both(page, piece.about).length + both(near, piece.about).length }))
  const out = []
  for (const { piece, score } of scored.sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (!score || out.length >= limit) break
    const { about: _about, named: _named, ...shown } = piece
    if (!skip(shown)) out.push(shown)
  }
  return out
}
