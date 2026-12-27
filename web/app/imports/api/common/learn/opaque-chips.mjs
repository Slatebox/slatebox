// The names of a quiz's answer chips, so that they say nothing of the answer. An order question whose chips are called by
// their place (q1-i1 first), or a match question whose chips keep the order of their pairs, tells its answer to whoever reads
// the board. Pure: no Meteor, no engine.

/** FNV-1a, 32 bits, as base 36: a short stable fingerprint of a string. */
export function fingerprint(value) {
  let h = 0x811c9dc5
  for (const ch of String(value)) {
    h ^= ch.codePointAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}

/**
 * The names in the order their chips lie in the tray. That order comes from the names, mixed once more: words that differ only
 * at their end (Step 1, Step 2) have fingerprints that often follow each other as the words do.
 */
function inTray(names) {
  const place = (name) => {
    let h = parseInt(fingerprint(name), 36)
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
    return (h ^ (h >>> 16)) >>> 0
  }
  return [...names].sort((a, b) => place(a) - place(b) || (a < b ? -1 : 1))
}
/** The tray of a course's check: in the names' own order, as every course has been compiled. */
export const byName = (names) => [...names].sort()

/**
 * The questions whose chips' names or places could tell the answer (order, match), each with its chips under a name made of
 * their own words, never of their place: [{ stage, names: Map(id → name) }]. A chip named so already keeps its name.
 * inTurn(ids): the order in which chips of the same words are numbered.
 */
function namedStages(workshop, inTurn) {
  const answer = (workshop?.behaviour?.rules || []).find((rule) => rule.kind === 'answer'), cardOf = new Map((workshop?.cards || []).map((card) => [card.id, card]))
  return (workshop?.quiz?.questions || []).flatMap((stage) => {
    const type = answer?.questions?.find((question) => question.qid === stage.qid)?.type
    // (a board read without its cards has nothing to name them by)
    if ((type !== 'order' && type !== 'match') || !stage.cards?.every((id) => cardOf.has(id))) return []
    const own = new Set(stage.cards), used = new Set([...cardOf.keys()].filter((id) => !own.has(id))), names = new Map()
    for (const id of inTurn(stage.cards)) {
      const base = `${stage.qid}-${fingerprint(`${type}:${String(cardOf.get(id).label || '').toLowerCase()}`)}`
      let name = base
      for (let n = 2; used.has(name); n++) name = `${base}x${n}`
      used.add(name)
      names.set(id, name)
    }
    return [{ stage, names }]
  })
}

/**
 * An order or match question's chips under names that say nothing of the answer, and in the tray (and in their question) in
 * an order made of those names, with the keys following them. The same objects when the board is so already. The same board gives
 * the same names; chips of the same words are numbered as they lie, or in the order inTurn puts their ids in. tray: the order
 * of the tray, from the names alone.
 */
export function opaqueChips(workshop, keys = {}, { inTurn = (ids) => ids, tray = inTray } = {}) {
  const named = namedStages(workshop, inTurn)
  const rename = new Map(named.flatMap(({ names }) => [...names]))
  const sorted = new Map(named.map(({ stage, names }) => [stage, tray(names.values())]))
  const card = new Map((workshop?.cards || []).map((one) => [rename.get(one.id) ?? one.id, one]))
  let cards = workshop?.cards || []
  for (const [stage, names] of sorted) {
    // the question's chips keep their places in the tray, filled in the new order
    const mine = new Set(stage.cards)
    let k = 0
    cards = cards.map((one) => (mine.has(one.id) ? { ...card.get(names[k]), id: names[k++] } : one))
  }
  const same = cards.every((one, i) => one.id === workshop.cards[i].id) && [...sorted].every(([stage, names]) => names.every((name, i) => name === stage.cards[i]))
  if (!named.length || same) return { workshop, keys }
  const nameOf = (id) => rename.get(id) ?? id, out = {}
  for (const [ref, key] of Object.entries(keys)) {
    if (Array.isArray(key?.order)) out[ref] = { ...key, order: key.order.map(nameOf) }
    else if (key?.pairs) out[ref] = { ...key, pairs: Object.fromEntries(Object.entries(key.pairs).map(([id, lane]) => [nameOf(id), lane])) }
    else out[ref] = key
  }
  const questions = workshop.quiz.questions.map((stage) => (sorted.has(stage) ? { ...stage, cards: sorted.get(stage) } : stage))
  return { workshop: { ...workshop, cards, quiz: { ...workshop.quiz, questions } }, keys: out }
}
