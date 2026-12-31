// Which color of a design each letter of a drawing becomes (pen.mjs): the body stands out on what is behind it, the second
// color from both, the light one is light, the dark one dark, and what stands on the page itself is never lost on it. The
// answer is in the design's own names (main, second-light …), so a color said later still reaches every drawing. Pure.
import { contrast, distance, hslOf, shade, standsOut } from '../color.mjs'

const NAMES = ['main', 'second', 'loud', 'words', 'page'].flatMap((slot) => [slot, `${slot}-dark`, `${slot}-light`])
const CREAM = '#fff6e6', FIRE = '#ffc247', LEAF = ['#4f8f4a', '#7fb35c', '#2f6b3a'], MIST = ['#b7c6d0', '#d3bf9f']
const lightOf = (hex) => contrast(hex, '#000000')

/** → { P, A, B, L, C, D, K, F, W, E, own }: a color's name for each letter (own: the body has its color in life; E: the light one for a drawing that is light at its edge). back: the name of the color behind the drawing; hue: the color the thing has in life, or that one (null: none) and the one its second color has; toneOf(hex, 'dark' | 'light'): how this painter makes a tone. */
export function lettersFor(colors, back = 'page', { hue: life = null, toneOf = shade } = {}) {
  // (the second one is what grows on it or under it: the grass before a mower, the leaves of a carrot)
  const [hue, grows = null] = Array.isArray(life) ? life : [life]
  const hex = (name) => { if (name[0] === '#') return name; const [slot, tone] = name.split('-'); return tone ? toneOf(colors[slot], tone) : colors[slot] }
  const behind = hex(back), apart = (name, others, least) => others.every((other) => distance(hex(name), hex(other)) >= least)
  const seen = (name) => standsOut(hex(name), behind)
  const byLight = [...NAMES].sort((a, b) => lightOf(hex(b)) - lightOf(hex(a)))
  // light: the lightest there is that can be told from what is behind it, plain colors before toned ones
  const light = ['words', 'page', 'second', 'main', 'loud', 'page-light', 'words-light', 'second-light', 'main-light'].filter((name) => name !== back && lightOf(hex(name)) > 11 && hslOf(hex(name)).c < 0.4)
  // (a design may have no light color at all: a dove, a candle and a tooth of a comb are light all the same)
  const C = light.find(seen) ?? light.sort((a, b) => distance(hex(b), behind) - distance(hex(a), behind))[0] ?? CREAM
  const dark = ['words', 'page', 'words-dark', 'page-dark', 'second', 'main', 'second-dark', 'main-dark', 'loud-dark']
  const D = dark.filter((name) => lightOf(hex(name)) < 3).sort((a, b) => lightOf(hex(a)) - lightOf(hex(b)))[0] ?? byLight.at(-1)
  const bodies = ['main', 'second', 'loud', 'main-light', 'second-light', 'main-dark', 'second-dark', 'loud-light', 'words']
  const near = (name, to = hue) => { const { h, s } = hslOf(hex(name)); return s < 0.2 ? 999 : Math.min(Math.abs(h - to), 360 - Math.abs(h - to)) }
  const own = hue === null ? null : bodies.filter((name) => near(name) <= 38 && seen(name) && apart(name, [C, D], 90)).sort((a, b) => Math.round(near(a) / 6) - Math.round(near(b) / 6))[0] ?? (grows !== null && hue === 125 ? LEAF.find((name) => seen(name) && apart(name, [C, D], 90)) : undefined)
  // (a red mower on green grass, not the other way round: what grows keeps the green for itself)
  const A = own ?? (grows === null ? undefined : bodies.find((name) => seen(name) && apart(name, [C, D], 90) && near(name, grows) > 45)) ?? bodies.find((name) => seen(name) && apart(name, [C, D], 90)) ?? bodies.find((name) => seen(name) && name !== C) ?? bodies.sort((a, b) => distance(hex(b), behind) - distance(hex(a), behind))[0]
  const seconds = ['second', 'loud', 'main', 'second-light', 'main-light', 'loud-light', 'main-dark', 'second-dark', 'words', 'page']
  const kept = grows === null ? undefined : [...seconds, ...LEAF].filter((name) => near(name, grows) <= 38 && seen(name) && apart(name, [A, C], 75)).sort((a, b) => Math.round(near(a, grows) / 6) - Math.round(near(b, grows) / 6))[0]
  const B = kept ?? seconds.find((name) => seen(name) && apart(name, [A, C, D], 75)) ?? seconds.find((name) => seen(name) && apart(name, [A], 60)) ?? seconds.find((name) => apart(name, [A], 60)) ?? C
  // the light color where it is the drawing's own edge: on a light page a snowman and a bee's wings are white in the shade, never gone
  const E = seen(C) ? C : [...MIST, 'page-dark', 'loud-light', 'second-light', 'main-light', 'words-light', 'loud', 'second'].find((name) => seen(name) && apart(name, [A], 60)) ?? A
  // (a spot in the color of what is behind it is a hole: half a medal's ribbon was gone)
  const spots = ['loud', 'second', 'main', 'loud-light', 'second-light', 'page', 'words', 'loud-dark'].filter((name) => name !== back)
  const L = spots.find((name) => seen(name) && apart(name, [A, B, C, D], 60)) ?? spots.find((name) => seen(name) && apart(name, [A, B], 60)) ?? spots.find((name) => seen(name) && apart(name, [A], 60)) ?? spots.find((name) => apart(name, [A, B, C, D], 60)) ?? spots.find((name) => apart(name, [A, B], 60)) ?? E
  const K = [D, 'page-light', 'page-dark', 'second-dark', 'words', B, C].find((name) => seen(name) && apart(name, [A], 60)) ?? E
  const F = ['loud', 'second', 'main', 'loud-light', 'second-light', 'main-light'].find((name) => { const { h, s, l } = hslOf(hex(name)); return h > 18 && h < 60 && s > 0.5 && l > 0.45 && seen(name) }) ?? (seen(FIRE) ? FIRE : L)
  // a side in shadow or in light that is the color of what is behind it is no side: it stays as the rest of the part
  const lost = (name) => !seen(name)
  return { own: Boolean(own), P: back, A, B, L, C, D, K, F, W: seen(C) ? C : K, E, lost }
}

/**
 * The same care for a painter that has a color of its own for every letter: no part of a drawing that ends at what is behind it is in
 * that color. inks: { letter: name }, hexOf(name), ground: the hex behind it, spare: names to take instead, the likest first.
 * → a function (letter, name): the name to paint it with.
 */
export function legible(thing, inks, hexOf, ground, spare) {
  const seen = (name) => standsOut(hexOf(name), ground), body = seen(inks.A) ? inks.A : spare.find(seen) ?? inks.A
  return (letter, name) => {
    // (what is light or dark inside it only, a page of a book, the yolk of an egg, may be the color of the ground)
    if (letter === 'P' || letter === 'D' || (letter === 'C' && !thing.edge && !thing.pale) || thing.inside === letter || seen(name)) return name
    if (letter === 'A') return body
    return spare.find((other) => seen(other) && distance(hexOf(other), hexOf(body)) >= 60) ?? spare.find(seen) ?? name
  }
}

const toned = (name, tone) => { if (name[0] === '#') return tone === 'dark' ? shade(name, 'dark') : name; const [slot, had] = name.split('-'); return !had ? `${slot}-${tone}` : had === tone ? name : slot }
/** A drawing's marks in a design's own color names. turned: the second color first, for one among many. */
export function painted(thing, letters, { turned = false } = {}) {
  // a thing that is mostly light, on a page as light: its body takes the first color, and the light one its details
  const flat = thing.pale && letters.W !== letters.C, own = { ...letters }
  if (flat) { own.C = letters.A; own.A = letters.B; own.B = letters.L; own.L = letters.E }
  else if (thing.edge) own.C = letters.E
  // (a thing with a color in life keeps it: no blue oranges)
  if (turned && thing.hue === null) [own.A, own.B, own.L] = [own.B === own.C ? own.L : own.B, own.A, own.L]
  return thing.marks.replace(/\b(fill|stroke)="([PABLCDKWF])([+-]?)"/g, (_, key, letter, tone) => { const side = tone ? toned(own[letter], tone === '-' ? 'dark' : 'light') : own[letter]; return `${key}="${tone && letters.lost?.(side) ? own[letter] : side}"` })
}
