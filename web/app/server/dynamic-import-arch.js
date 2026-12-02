// A page's later import() requests are answered from the build that page runs, as it names it
// (imports/api/common/client-arch.mjs), not from what the request's User-Agent would pick. Raw
// handlers run before Meteor's own dynamic-import handler, which reads WebApp.categorizeRequest.
import { WebApp, WebAppInternals } from 'meteor/webapp'
import { DYNAMIC_IMPORT_PATH, pinRequestArch } from '../imports/api/common/client-arch.mjs'

WebApp.rawHandlers.use(DYNAMIC_IMPORT_PATH, (req, res, next) => {
  pinRequestArch(req, { clientPrograms: WebApp.clientPrograms, identifyBrowser: WebAppInternals.identifyBrowser })
  next()
})
