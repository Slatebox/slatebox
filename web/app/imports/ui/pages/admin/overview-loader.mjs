// The first answer is useful on its own. Do not wait for the slowest list to paint it,
// or request billing on an install which has none. Older servers send one complete answer.
const billing = {
  subscriptions:['subscriptions','revenue'],
  transactions:['invoices','topUps','refunds','failed'],
  customers:['customers'],
}
const warning = (error) => ({ ok:false, error:error?.reason || 'Could not load these figures. Refresh to try again.' })

export async function loadOverview(read, update, current, timeout = 30_000) {
  async function request(section) {
    let timer
    try {
      return await Promise.race([read(section), new Promise((_,reject) => {
        timer = setTimeout(() => reject({ reason:'The request timed out. Refresh to try again.' }), timeout)
      })])
    } finally { clearTimeout(timer) }
  }
  let blocked = false
  const active = () => !blocked && current()
  function refuse(error) {
    blocked = true
    update({ data:null, loading:false, error:warning(error).error })
  }
  let summary
  try {
    summary = await request('summary')
  } catch (error) {
    if (active()) refuse(error)
    return
  }
  if (!active()) return
  if (!summary?.section) {
    update({ data:summary, loading:false, error:null })
    return
  }
  const sections = ['activity', ...(!summary.selfHosted && summary.payments?.on ? Object.keys(billing) : [])]
  const data = { ...summary }
  let remaining = sections.length
  const publish = () => update({ data:{ ...data }, loading:remaining > 0, error:null })
  publish()
  await Promise.all(sections.map(async section => {
    let value, failed
    try {
      value = await request(section)
    } catch (error) {
      if (!active()) return
      if (error?.error === 'denied') return refuse(error)
      failed = warning(error)
    }
    if (!active()) return
    if (section === 'activity') {
      data.usage = value?.usage || failed || warning()
      data.agents = value?.agents || failed
      data.own = value?.own || failed
    } else {
      const part = value?.payments
      // Never merge an off/test/live mode change into an earlier snapshot.
      if (!part?.ok || !part.on || part.mode !== summary.payments.mode) {
        const issue = failed || (part?.ok === false ? part : warning())
        data.payments = { ...data.payments, ...Object.fromEntries(billing[section].map(name=>[name,issue])) }
      } else data.payments = { ...data.payments, ...part }
    }
    remaining--
    publish()
  }))
}
