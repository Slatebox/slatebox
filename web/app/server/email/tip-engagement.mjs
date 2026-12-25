import { FEATURES } from '../tips/features.mjs'
import { campaignCards, primaryAction } from '../tips/series.mjs'

function clicked(item) {
  const action = item.firstClick
  if (action === 'main') return primaryAction(item.key, !!item.slate)
  if (action === 'browse') return 'Browse integrations'
  if (!/^(card|demo)[0-2]$/.test(action)) return
  const feature = FEATURES[item.mix?.ids?.[Number(action.at(-1))]]
  if (feature) return feature.label + (action.startsWith('demo') ? ' demo' : '')
}

// One batched lookup for an authorized page. Only return times and public labels.
// Older tips predate mailId. Allow one unambiguous same-account claim just before SMTP.
export async function tipEngagement(tips, mail) {
  const messages = mail.filter(m => m.kind === 'tip' && m.userId)
  const result = new Map()
  if (!messages.length) return result
  const users = await tips.find({ _id:{ $in:[...new Set(messages.map(m => m.userId))] } }, {
    projection:{ 'history.mailId':1, 'history.metric':1, 'history.at':1, 'history.key':1, 'history.mix.ids':1,
      'history.openAt':1, 'history.clickAt':1, 'history.firstClick':1, 'history.slate':1, 'history.returnAt':1, 'history.goalAt':1 },
  }).toArray()
  for (const m of messages) {
    const history = users.find(u => u._id === m.userId)?.history || []
    const candidates = history.filter(h => h.metric && (h.mailId ? m.message === h.mailId + '@slatebox.com' :
      +m.at >= h.at && +m.at - h.at < 60000))
    if (candidates.length !== 1) continue
    const h = candidates[0]
    result.set(m._id, { openAt:h.openAt || null, clickAt:h.clickAt || null, target:h.clickAt ? clicked(h) || null : null,
      returnAt:h.returnAt || null, goalAt:h.goalAt || null, goal:campaignCards[h.key]?.goal || null })
  }
  return result
}
