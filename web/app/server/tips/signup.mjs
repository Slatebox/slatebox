// SockJS strips the edge country header. Only a same-origin POST carrying a
// short-lived, per-account ticket can apply a US default. Never retain the IP.
import { randomBytes } from 'node:crypto'
import { privacySignalFromHeaders } from '../../imports/api/common/privacy-signal.mjs'
import { DAY, RUN } from './series.mjs'

export function signupInvitations({ people, rows, signups, account, tips, on, clock = Date.now }) {
  const windowMs = 5 * 60000
  async function offer(id, welcome) {
    if (!on() || !id) return null
    const old = await rows.findOne({ _id: id }, { projection: { stopped:1, basis:1, start:1 } })
    if (old ? old.basis !== 'default' || old.stopped || old.start + RUN <= clock() : !welcome) return null
    const user = await account(id, { request:true })
    if (!user) return null
    const now = clock()
    // Returning December members can confirm immediately, without a country lookup.
    const ticket = old ? null : randomBytes(24).toString('hex')
    const recent = old ? {} : { 'steps.signup': { $gte: new Date(now - DAY).toISOString().slice(0,10) } }
    const claim = await people.updateOne({ _id:id, ...recent, probe:{ $ne:true }, tipsOfferedAt:{ $exists:false } },
      { $set:{ tipsOfferedAt:new Date(now), ...(ticket && { tipsTicket:ticket }) } })
    return claim.modifiedCount ? ticket || 'confirm' : null
  }

  // A repeat signup, missing identity proof or a non-US location requires a choice.
  async function resolve(id, ticket, headers) {
    if (!on() || privacySignalFromHeaders(headers) || headers['sec-fetch-site'] !== 'same-origin' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !/^[a-f0-9]{48}$/.test(ticket)) return null
    const now = clock()
    const claim = await people.updateOne({ _id:id, probe:{ $ne:true }, tipsTicket:ticket,
      tipsOfferedAt:{ $gte:new Date(now-windowMs) } }, { $unset:{tipsTicket:''} })
    if (!claim.modifiedCount) return null
    if (headers['cf-ipcountry'] !== 'US') return 'available'
    const user = await account(id, { request:true })
    if (!user) return null
    const existing = await rows.findOne({ _id:id })
    if (existing && (!existing.regionPending || existing.stopped)) return null
    const from = existing ? Date.parse('2026-12-01T00:00:00Z') : now - DAY
    const first = await signups.findOne({ keys:user.identity, probe:{$ne:true}, repeats:{$exists:false},
      goneAt:{$exists:false}, at:{$gte:new Date(from)} }, {projection:{_id:1}})
    if (!first) return 'available'
    const saved = await tips.preference(id, true, 'signup', user.identity)
    return saved === 'joined' ? 'default' : null
  }

  async function handler(req,res) {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    if (req.method !== 'POST') { res.statusCode=405; return res.end('null') }
    try {
      const result = await resolve(req.headers['x-slatebox-member'] || '', req.headers['x-slatebox-offer'] || '', req.headers)
      res.end(JSON.stringify(result))
    } catch { res.statusCode=503; res.end('null') }
  }
  return { offer, handler, resolve }
}
