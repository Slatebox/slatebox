export const isDemo = f => f.kind === 'Email demos' || f.kind === 'Workflow demos' || (f.kind === 'Recipes' && !!f.demo)
export const keyOf = f => f.kind + '/' + f.id
export const status = f => {
  if (f.related) return 'Reference'
  if (!f.demo) return 'Unlinked'
  if (!f.asset) return 'Held'
  if (!f.active) return 'Setup'
  return 'Ready'
}
export const meaning = {
  Ready: 'The campaign can use this demo when it fits the recipient’s activity.',
  Reference: 'This illustration explains the individual capability. Use the linked campaign demo to see the email version.',
  Held: 'This concept is waiting for the feature to launch. Only admins can preview its animation.',
  Setup: 'The demo exists, but the feature or integration needs to be enabled first.',
  Unlinked: 'This entry has no matching demo yet.',
}
export const priority = f => f.active && f.priority > 0 ? f.priority : null
export const demoText = f => (isDemo(f) ? f.headline : f.scene?.sample || f.scene?.to || f.demoName) || ''
const compare = new Intl.Collator('en', {numeric:true,sensitivity:'base'}).compare
export function libraryRows(items, {kind, query, use, column, desc}) {
  const terms = query.trim().toLowerCase().split(/\s+/)
  return items.filter(f => {
    if (kind === 'demos' ? !isDemo(f) : kind && kind !== f.kind) return false
    if (use && status(f) !== use) return false
    if (!terms[0]) return true
    const words = [f.name,f.group,f.detail,f.demoName,f.copy,f.headline,f.id,f.gate,f.topics,f.scene?.caption,f.scene?.sample].join(' ').toLowerCase()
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

export const perPage = 15
export function libraryPage({items,...meta}, request={}) {
  const view = request && typeof request==='object' ? request : {}
  const kind = typeof view.kind==='string' ? view.kind : ''
  const query = typeof view.query==='string' ? view.query.slice(0,180) : ''
  const filtered = libraryRows(items,{kind,query,use:view.use,column:view.column,desc:view.desc===true})
  const demos=items.filter(isDemo)
  const categories=[...new Set(items.map(f=>f.kind))].map(name=>({name,count:items.filter(r=>r.kind===name).length}))
  const counts=Object.fromEntries(Object.keys(meaning).map(s=>[s,demos.filter(f=>status(f)===s).length]))
  const choices=Object.keys(meaning).filter(s=>items.some(f=>(kind==='demos'?isDemo(f):!kind||kind===f.kind)&&status(f)===s))
  const selected=typeof view.focus==='string' ? filtered.findIndex(f=>keyOf(f)===view.focus) : -1
  const requested=Number.isSafeInteger(view.page)?view.page:0
  const page=Math.max(0,Math.min(selected>=0?Math.floor(selected/perPage):requested,Math.ceil(filtered.length/perPage)-1))
  return {...meta, items:filtered.slice(page*perPage,(page+1)*perPage),total:filtered.length,page,
    entries:items.length,demoKinds:Object.fromEntries(demos.map(f=>[f.id,f.kind])),demos:demos.length,categories,choices,counts}
}

// The library may show a campaign GIF under /tips, or an inline admin-only PNG.
// Never use a catalog field directly as an image or navigation URL.
export function campaignGif(asset) {
  return typeof asset === 'string' && /^(?:duet|workflow)-[a-z0-9-]{1,64}\.gif$/.test(asset) ? '/tips/'+asset : null
}
export function poster(item) {
  const png = item.still
  if (!png) return campaignGif(item.asset)
  return typeof png === 'string' && png.length <= 200000 && /^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(png)
    ? 'data:image/png;base64,'+png : null
}
