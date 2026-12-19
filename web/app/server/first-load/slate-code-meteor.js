// The canvas's code for /draw's first page, ahead of Edit (slate-code.mjs says why).
import { dirname, join } from 'node:path'
import { WebApp } from 'meteor/webapp'
import { versionsOf } from 'meteor/dynamic-import/versions-manifest.js'
import { DRAW_CHUNKS } from '../../imports/api/common/slate-chunks.mjs'
import { slateCodeHandler } from './slate-code.mjs'

// each browser build's folder stands beside the server's; its key is the one its pages carry (packages/dynamic-import)
const programs = () => dirname(__meteor_bootstrap__.serverDir) // eslint-disable-line no-undef
const keys = new WeakMap()
const builds = () => Object.entries(WebApp.clientPrograms).filter(([, program]) => program?.manifest).map(([arch, { manifest }]) => {
  if (!keys.has(manifest)) keys.set(manifest, versionsOf(manifest).key)
  return { key: keys.get(manifest), dir: join(programs(), arch), manifest }
})

WebApp.rawHandlers.use(slateCodeHandler({ builds, chunks: DRAW_CHUNKS }))
