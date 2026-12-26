// The pairs of type a design may be set in: a face for the headline and one for the rest, always two families at most,
// each at a weight the app serves itself (public/fonts/fonts.css). The idea step chooses one by how it should sound.
// They hold the letters of Latin alphabets: a request in another script is drafted the old way (route.mjs). Pure.

const face = (family, weight, more = {}) => Object.freeze({ family, weight, tall: 1.05, spacing: 0, caps: false, ...more })

export const PAIRS = Object.freeze([
  { id: 'poster', sound: 'loud: tall, tight capitals, like a street poster', head: face('Anton', 400, { caps: true, tall: 1.06 }), body: face('Space Grotesk', 500, { tall: 1.25 }) },
  { id: 'block', sound: 'loud and plain: very heavy modern letters', head: face('Inter', 900, { tall: 0.98, spacing: -0.03 }), body: face('Inter', 500, { tall: 1.3 }) },
  { id: 'fat-serif', sound: 'loud and elegant: thick and thin, like a magazine cover', head: face('Abril Fatface', 400, { tall: 1.02 }), body: face('PT Sans', 400, { tall: 1.3 }) },
  { id: 'soft-serif', sound: 'warm: a round, old-fashioned, friendly serif', head: face('Fraunces', 800, { tall: 1.0, spacing: -0.02 }), body: face('Inter', 500, { tall: 1.3 }) },
  { id: 'quiet-serif', sound: 'calm: a light serif with room around it', head: face('Fraunces', 400, { tall: 1.06, spacing: -0.01 }), body: face('Lora', 400, { tall: 1.35 }) },
  { id: 'book', sound: 'calm and formal: a book page, an invitation', head: face('Lora', 700, { tall: 1.1 }), body: face('Lora', 400, { tall: 1.35 }) },
  { id: 'exact', sound: 'exact: a clean, slightly odd modern face, for tools, presentations and facts', head: face('Space Grotesk', 700, { tall: 1.0, spacing: -0.03 }), body: face('Space Grotesk', 400, { tall: 1.3 }) },
  { id: 'machine', sound: 'exact and dry: set on a machine', head: face('IBM Plex Mono', 700, { tall: 1.08, spacing: -0.04 }), body: face('IBM Plex Mono', 400, { tall: 1.35 }) },
  { id: 'hand', sound: 'playful: quick handwriting', head: face('Caveat', 700, { tall: 0.92 }), body: face('PT Sans', 400, { tall: 1.3 }) },
  { id: 'typed', sound: 'playful and personal: a typed letter with a heavy heading', head: face('Abril Fatface', 400, { tall: 1.02 }), body: face('Courier Prime', 400, { tall: 1.25 }) },
].map(Object.freeze))

const BY_ID = Object.freeze(Object.fromEntries(PAIRS.map((pair) => [pair.id, pair])))
/** The pair an idea named, or the first (a name nobody knows never stops a design). */
export const pairOf = (id) => BY_ID[String(id ?? '').trim().toLowerCase()] ?? PAIRS[0]
/** The list as the idea step reads it. */
export const pairList = () => PAIRS.map(({ id, sound }) => ({ id, sound }))
