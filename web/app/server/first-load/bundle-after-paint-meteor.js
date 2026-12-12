// The page first, then the app, on every page (server/first-load/bundle-after-paint.mjs says why).
import { WebAppInternals } from 'meteor/webapp'
import { bundleAfterPaint } from './bundle-after-paint.mjs'

WebAppInternals.registerBoilerplateDataCallback('slatebox/bundle-after-paint', (request, data, arch) => bundleAfterPaint(data, arch))
