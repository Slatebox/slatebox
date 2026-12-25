// Studio artwork lives alongside the other held demos. Its three versioned IDs are immutable.
// Before launch only an authenticated admin can see them. A missing file blocks the entire set.
import { createHash } from 'node:crypto'
import { STUDIO } from './visuals.mjs'

export const ART_HASHES = {
  studio:'54316770fb269fa50802535c98f2a712be105c20fd7b505ff3bde657a0697e13',
  palette:'221c84660c5524f403763a5f373448dc696d471ba4c1ce5673bf723e0609d511',
  sizes:'b5f8907f67e3b4bdc010c7a893d0d1e20fe7a95132ebc998c19cf2d40a8d8897',
}
export const artId = id => (STUDIO.includes(id) ? 'held-art-v2-' : 'held-art-v1-') + id
export function studioMedia(library, enabled) {
  let cache, pending
  async function load() {
    if (cache) return cache
    if (!pending) pending = (async()=>{
      const rows = await library.find({_id:{$in:STUDIO.map(artId)}},{projection:{gif:1}}).toArray()
      const files = new Map()
      for (const id of STUDIO) {
        const gif = rows.find(r=>r._id===artId(id))?.gif
        if (typeof gif !== 'string' || gif.length > 800000) return null
        const bytes = Buffer.from(gif,'base64')
        if (createHash('sha256').update(bytes).digest('hex') !== ART_HASHES[id]) return null
        files.set(id,bytes)
      }
      cache = files
      return cache
    })().finally(()=>{ pending=null })
    return pending
  }
  const ready = () => enabled() && !!cache
  async function handler(req,res,next) {
    const match = /^\/duet-(studio|palette|sizes)-v2\.gif$/.exec(req.url.split('?')[0])
    if (!match) return next()
    const files = ['GET','HEAD'].includes(req.method) && enabled() && await load().catch(()=>null)
    if (!files || !ready()) {
      res.statusCode=404
      res.setHeader('Cache-Control','no-store')
      return res.end()
    }
    const bytes = files.get(match[1])
    res.setHeader('Content-Type','image/gif')
    res.setHeader('Content-Length',bytes.length)
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','public, max-age=3600')
    res.end(req.method === 'HEAD' ? undefined : bytes)
  }
  return { load, ready, handler }
}
