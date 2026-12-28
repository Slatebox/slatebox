// The vendor icon files (AWS, Azure, Google Cloud, Kubernetes: imports/api/common/vendor-icons),
// served as they came from their owners, at /sbimages/icons/<pack>/<key>.<svg|png>: the path a note's picture and an
// add_nodes photo name (slate-operations.mjs lets a plan name only these and stored photos). Only
// files the manifest lists are served, by key, never by a path from the request. An SVG is never a
// page that runs anything (sandbox); nothing is sniffed; cached a day.
import { readFile } from 'node:fs/promises'
import app from './expressApp'
import { vendorIcon } from '../imports/api/common/vendor-icons/index.mjs'

const cache = new Map()
const FOLDERS = { 'azure-icons': 'azure', 'kubernetes-icons': 'kubernetes', 'aws-icons': 'aws', 'gcp-icons': 'gcp' }
const TYPES = { svg: 'image/svg+xml', png: 'image/png' }

/** One icon's file, as it came (an entry of the manifest: vendorIcon, vendorIconAt). */
export async function vendorIconBytes(entry) {
  if (!cache.has(entry.id)) {
    // Meteor's private/ assets: private/vendor-icons/<vendor folder>/<file>.
    const folder = FOLDERS[entry.pack]
    // eslint-disable-next-line no-undef
    cache.set(entry.id, await readFile(Assets.absoluteFilePath(`vendor-icons/${folder}/${entry.file}`)))
  }
  return cache.get(entry.id)
}

app.get('/sbimages/icons/:pack/:file', async (req, res) => {
  const match = /^([a-z0-9-]{1,100})\.(svg|png)$/.exec(req.params.file || '')
  const entry = match && vendorIcon(`${req.params.pack}/${match[1]}`)
  if (!entry || entry.ext !== match[2] || !FOLDERS[entry.pack]) return res.status(404).end()
  try {
    const bytes = await vendorIconBytes(entry)
    res.writeHead(200, {
      'Content-Type': TYPES[entry.ext],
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
