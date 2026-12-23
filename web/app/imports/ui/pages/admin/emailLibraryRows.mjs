export const isDemo = f => f.kind === 'Email demos' || f.kind === 'Workflow demos'
export const keyOf = f => f.kind + '/' + f.id
export const status = f => {
  if (f.related) return isDemo(f) ? 'Preview' : 'Related'
  if (!f.demo) return 'Unlinked'
  if (!f.asset) return 'Held'
  if (!f.active) return 'Setup'
  return 'Ready'
}
export const meaning = {
  Ready: 'The campaign can use this demo when it fits the recipient’s activity.',
  Related: 'This example shows a related workflow. Linking it does not make this feature a separate email offer.',
  Preview: 'This example has copy and an animation for review. It is outside the campaign.',
  Held: 'This concept is waiting for the feature to launch. Its animation stays private.',
  Setup: 'The demo exists, but the feature or integration needs to be enabled first.',
  Unlinked: 'This entry has no matching demo yet.',
}
export const priority = f => f.active && f.priority > 0 ? f.priority : null
export const demoText = f => (isDemo(f) ? f.headline : f.demoName) || ''
const compare = new Intl.Collator('en', {numeric:true,sensitivity:'base'}).compare
export function libraryRows(items, {kind, query, use, column, desc}) {
  const terms = query.trim().toLowerCase().split(/\s+/)
  return items.filter(f => {
    if (kind === 'demos' ? !isDemo(f) : kind && kind !== f.kind) return false
    if (use && status(f) !== use) return false
    if (!terms[0]) return true
    const words = [f.name,f.group,f.detail,f.demoName,f.copy,f.headline,f.id,f.gate,f.topics].join(' ').toLowerCase()
    return terms.every(t => words.includes(t))
  }).sort((a,b) => {
    let result
    if (column === 'priority') {
      const x = priority(a), y = priority(b)
      if ((x === null) !== (y === null)) return x === null ? 1 : -1
      result = x - y
    } else if (column === 'status') result = compare(status(a),status(b))
    else if (column === 'demo') result = compare(demoText(a),demoText(b))
    else result = compare(a.name,b.name)
    return (desc ? -result : result) || Number(isDemo(b))-Number(isDemo(a)) ||
      compare(a.name,b.name) || compare(keyOf(a),keyOf(b))
  })
}
