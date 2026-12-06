// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// US spelling, word by word (copy rule: American English everywhere): the one list and its rule, used by
// the start conversation (../us-spelling.mjs, which re-exports it) and by Living architecture's generated
// labels (label-words.mjs). It sits with the architecture core because that core and the recipes reach only
// these folders (recipe-github-imports.test.mjs); it is pure and imports nothing.
// Only whole words from a fixed list change, keeping their case (centre → center, Colour → Color, ORGANISE → ORGANIZE),
// plus the -isation family (organisation → organization). A word in keep is left as it is where it appears in the same case.

// words whose ending changes too (centred is centered, not centerd)
const WHOLE = Object.freeze({
  centre: 'center', centres: 'centers', centred: 'centered', centring: 'centering', centrepiece: 'centerpiece', centrepieces: 'centerpieces',
  catalogue: 'catalog', catalogues: 'catalogs', catalogued: 'cataloged', cataloguing: 'cataloging',
  travelling: 'traveling', travelled: 'traveled', traveller: 'traveler', travellers: 'travelers',
})
// UK stem → US stem; the stem keeps whatever ending follows it (colours, organised, prioritising, favourites)
const STEMS = Object.freeze({
  colour: 'color', favour: 'favor', behaviour: 'behavior', neighbour: 'neighbor', honour: 'honor',
  organis: 'organiz', prioritis: 'prioritiz', customis: 'customiz', recognis: 'recogniz', visualis: 'visualiz',
  summaris: 'summariz', personalis: 'personaliz', optimis: 'optimiz', categoris: 'categoriz', finalis: 'finaliz',
  standardis: 'standardiz', minimis: 'minimiz', maximis: 'maximiz', utilis: 'utiliz', apologis: 'apologiz',
})
const ENDINGS = '(?:e|es|ed|er|ers|ing|ation|ations|s|ful|fully|less|ite|ites|ited|able|ably|hood|hoods|ly)?'
const WHOLE_WORD = new RegExp(`\\b(?:${Object.keys(WHOLE).join('|')})\\b`, 'gi')
const STEM_WORD = new RegExp(`\\b(${Object.keys(STEMS).join('|')})${ENDINGS}\\b`, 'gi')
// -isation, -isations on any word of at least three letters before it (globalisation, modernisation)
const ISATION = /\b([A-Za-z]{3,})isation(s?)\b/gi

function sameCase(from, to) {
  if (from === from.toUpperCase()) return to.toUpperCase()
  if (from[0] === from[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1)
  return to
}

const keptWords = (keep) => new Set(String(keep || '').match(/[A-Za-z]+/g) || [])

/** text with UK spellings turned to US ones, except words in keep (the person's or their site's own words). */
export function usSpelling(text, { keep = '' } = {}) {
  if (typeof text !== 'string' || !text) return text
  const kept = keptWords(keep)
  const unless = (word, us) => (kept.has(word) ? word : sameCase(word, us))
  return text
    .replace(WHOLE_WORD, (word) => unless(word, WHOLE[word.toLowerCase()]))
    .replace(STEM_WORD, (word, stem) => unless(word, STEMS[stem.toLowerCase()] + word.slice(stem.length).toLowerCase()))
    .replace(ISATION, (word, head, plural) => unless(word, `${head}ization${plural}`))
}
