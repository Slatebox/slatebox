// The build's brotli quality-11 bundles (scripts/precompress-static.mjs), served before Meteor compresses on the fly
// (imports/api/common/precompressed-static.mjs). First load, 2026-12-06: about 400 KB less on a cold visit.
import { createReadStream, statSync } from 'node:fs'
import { WebApp, WebAppInternals } from 'meteor/webapp'
import { precompressedHandler } from '../imports/api/common/precompressed-static.mjs'

WebApp.rawHandlers.use(precompressedHandler({
  lookup: (req, pathname) => {
    const { arch } = WebApp.categorizeRequest(req)
    return WebAppInternals.getStaticFileInfo(WebAppInternals.staticFilesByArch, pathname, pathname, arch)
  },
  statBr: (path) => {
    try { return statSync(path).size } catch { return null }
  },
  open: (path) => createReadStream(path),
}))
