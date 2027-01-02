// The right answer to a course's board, from its keys, as the player sends it (learn.respond): for tests that play a
// learner who knows the course.
export function rightAnswer(model, keys) {
  const rule = model.behaviour?.rules?.find((r) => r.kind === 'answer')
  const asked = rule?.questions || [], key = keys?.[asked[0]?.keyRef], type = asked[0]?.type
  if (!key) return null
  if (type === 'place') return { t: 'values', at: { ...key.at } }
  if (type === 'estimate') {
    const half = (key.tolerance?.full || 0) * 0.4
    return model.axis.range ? { t: 'ranges', at: { guess: [Math.max(model.axis.min, key.value - half), Math.min(model.axis.max, key.value + half)] } } : { t: 'values', at: { guess: key.value } }
  }
  if (type === 'tree') return { t: 'parents', parent: { ...key.parent } }
  if (type === 'rank') return { t: 'order', order: [...key.order] }
  if (type === 'slot') return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  const placements = model.quiz.questions.flatMap((q) => {
    const k = keys[asked.find((one) => one.qid === q.qid).keyRef]
    if (k.lane) return [{ cardId: q.cards[0], laneId: k.lane, index: 0 }]
    if (Array.isArray(k.lanes)) return k.lanes.map((laneId) => ({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    if (k.order) return k.order.map((cardId, i) => ({ cardId, laneId: q.lanes[i], index: 0 }))
    return Object.entries(k.pairs).map(([cardId, laneId]) => ({ cardId, laneId, index: 0 }))
  })
  return { placements }
}
