// Only a message-scoped random id and fixed destinations are accepted. Never log
// the visitor's network address, agent string or email. Image requests are estimates.
import { privacySignalFromHeaders } from '../../imports/api/common/privacy-signal.mjs'
import { origin, targetOf } from './mail.mjs'
import { trio } from './features.mjs'
import { DAY, WINDOW } from './series.mjs'

const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

export function engagementHandler(rows, clock = Date.now) {
  return async (req, res) => {
    const finish = (status, body) => { res.statusCode = status; res.end(body) }
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    const path = /^\/([a-f0-9]{48})\/(open\.png|main|browse|card[0-2]|demo[0-2])$/.exec(req.url.split('?')[0])
    if (!path || !['GET','HEAD'].includes(req.method)) return finish(404)
    const [, metric, action] = path
    const open = action === 'open.png'
    const sendImage = () => {
      res.setHeader('Content-Type','image/png')
      finish(200, req.method === 'GET' ? image : undefined)
    }
    const headers = req.headers || {}
    const record = req.method === 'GET' && !privacySignalFromHeaders(headers) &&
      !/prefetch|prerender/i.test([headers.purpose,headers['sec-purpose']].join(' '))
    if (open && !record) return sendImage()
    try {
      const now = clock()
      const row = await rows.findOne({ 'history.metric': metric },
        { projection:{ _id:1, stopped:1, history:{ $elemMatch:{metric} } } })
      const h = row?.history?.[0]
      if (!h || !['pending','accepted'].includes(h.status) || now >= h.at + 30 * DAY)
        return open ? sendImage() : finish(404)
      if (h.key === 'resumeCourse' && !open && action !== 'main') return finish(404)
      const blocks = h.key === 'resumeCourse' ? [] : trio(h.key, h.mix.ids)
      if (record && !row.stopped && now < h.at + WINDOW) {
        const key = open ? 'openAt' : 'clickAt'
        const set = { ['history.$.'+key]: now }
        if (!open) set['history.$.firstClick'] = action
        await rows.updateOne({ _id:row._id, stopped:{ $exists:false },
          history:{ $elemMatch:{ metric, [key]:{ $exists:false } } } }, { $set:set }).catch(()=>{})
      }
      if (open) return sendImage()
      const main = origin+'/tips/'+h.link
      const block = blocks[Number(action.slice(-1))]
      const target = action === 'main' ? main : action === 'browse' ? origin+'/integrations?tab=browse' :
        action.startsWith('demo') ? origin+'/tips/'+block.asset : targetOf(block,main)
      res.setHeader('Location',target)
      return finish(302)
    } catch { return open ? sendImage() : finish(503) }
  }
}
