'use strict'

// Shared test setup: the app under Zapier's own tester, nock for every request (no request ever
// leaves the machine), and fixtures shaped like Slatebox's live answers (the app repo's generated
// OpenAPI: web/app/server/actions/generated/openapi.json).

process.env.CLIENT_ID = 'slatebox-zapier'
process.env.CLIENT_SECRET = 'not-a-real-client-secret'
delete process.env.SLATEBOX_BASE_URL

const assert = require('node:assert/strict')
const nock = require('nock').default // nock 15 is an ES module: its CommonJS require has the default export
const zapier = require('zapier-platform-core')
const App = require('../index')
const samples = require('../lib/samples')

const appTester = zapier.createAppTester(App)
const BASE = 'https://app.slatebox.com'
const ACCESS = 'sbo_test_access_token'

nock.disableNetConnect()

const api = () => nock(BASE, { reqheaders: { authorization: `Bearer ${ACCESS}` } })

const bundle = (inputData = {}, extra = {}) => ({
  authData: { access_token: ACCESS, refresh_token: 'sbo_test_refresh_token' },
  inputData,
  ...extra,
})

/** Every key of the step's sample is a key the step really returns. */
function assertSampleKeys(key, item) {
  assert.ok(samples[key], `sample for ${key}`)
  for (const field of Object.keys(samples[key])) assert.ok(field in item, `${key}: sample key ${field} is in the output`)
  assert.ok('id' in samples[key], `${key}: sample has id`)
}

/** The parsed message, code and status of an error the app threw with z.errors.Error. */
function appError(error) {
  try { return JSON.parse(error.message) } catch { return { message: error.message } }
}

function reset() {
  const pending = nock.pendingMocks()
  nock.cleanAll()
  assert.deepEqual(pending, [], 'every expected request was made')
}

module.exports = { App, appTester, api, bundle, BASE, ACCESS, nock, assertSampleKeys, appError, reset, samples }
