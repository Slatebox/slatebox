// The vendor icon files (Azure, Kubernetes: imports/api/common/vendor-icons), served as they came
// from their owners, at /sbimages/icons/<pack>/<key>.svg: the path a note's picture and an
// add_nodes photo name (slate-operations.mjs lets a plan name only these and stored photos). Only
// files the manifest lists are served, by key, never by a path from the request. Each is an SVG
// that no page shows as a document: no script runs (sandbox), nothing is sniffed, cached a day.
import { readFile } from 'node:fs/promises'
import app from './expressApp'
import { vendorIcon } from '../imports/api/common/vendor-icons/index.mjs'

const cache = new Map()

async function bytesOf(entry) {
  if (!cache.has(entry.id)) {
    // Meteor's private/ assets: private/vendor-icons/<vendor folder>/<file>.
    const folder = entry.pack === 'azure-icons' ? 'azure' : 'kubernetes'
    // eslint-disable-next-line no-undef
    cache.set(entry.id, await readFile(Assets.absoluteFilePath(`vendor-icons/${folder}/${entry.file}`)))
  }
  return cache.get(entry.id)
}

app.get('/sbimages/icons/:pack/:file', async (req, res) => {
  const match = /^([a-z0-9-]{1,100})\.svg$/.exec(req.params.file || '')
  const entry = match && vendorIcon(`${req.params.pack}/${match[1]}`)
  if (!entry) return res.status(404).end()
  try {
    const bytes = await bytesOf(entry)
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml',
      'Content-Length': bytes.length,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'public, max-age=86400',
    })
    return res.end(bytes)
  } catch (error) {
    console.error('Vendor icon failed', error?.code || error?.name)
    return res.status(500).end()
  }
})
