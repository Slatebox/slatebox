// The legacy paid step also includes grants and user-supplied API keys. Use
// subscription start dates for this separate snapshot, never infer revenue.
export async function proBreakdown({users, people, since, now, staff}) {
  const start = Date.parse(since + 'T00:00:00Z')
  const candidates = await users.find({
    'pro.status':'active', 'pro.created':{$gte:start,$lte:now},
    'pro.subscriptionId':{$type:'string'}, 'pro.source':{$ne:'comp'},
  }, {projection:{'pro.subscriptionId':1,'pro.created':1,'pro.status':1,'pro.source':1,
    'firstTouch.probe':1,emails:1,isAnonymous:1,isDisabled:1,'classroom.student':1}}).toArray()
  const accounts = candidates.filter(u => u.pro?.status==='active' && u.pro.subscriptionId &&
    u.pro.source!=='comp' && !u.firstTouch?.probe && !u.isDisabled && !u.isAnonymous && !u.classroom?.student &&
    !staff(u) && !(u.emails||[]).some(e=>/@slatebox\.com$/i.test(e.address)))
  const sources = new Map((await people.find({_id:{$in:accounts.map(u=>u._id)}},
    {projection:{source:1,campaign:1,probe:1}}).toArray()).map(p=>[p._id,p]))
  const counts = new Map()
  const campaigns = new Map()
  for(const user of accounts) {
    const person=sources.get(user._id)
    if(person?.probe) continue
    const source=person?.source || 'unattributed'
    counts.set(source,(counts.get(source)||0)+1)
    if (person?.campaign && person.source) {
      const key = JSON.stringify([source, person.campaign])
      const row = campaigns.get(key) || { source, campaign: person.campaign, count: 0 }
      row.count += 1
      campaigns.set(key, row)
    }
  }
  return {
    bySource: [...counts].map(([source,count])=>({source,count})),
    byCampaign: [...campaigns.values()],
  }
}

export async function proSummary(options) {
  return (await proBreakdown(options)).bySource
}
