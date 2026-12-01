import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { google } from 'googleapis'
import { createJSONEditor } from 'vanilla-jsoneditor'
import { MENTION_DEFAULTS } from '../imports/ui/components/mention-defaults.mjs'

const require = createRequire(import.meta.url)
const markdownEditor = require('react-markdown-editor-lite')
const { Mention, MentionsInput } = require('react-mentions')
const reactPackage = require('react/package.json')
const reactDomPackage = require('react-dom/package.json')
const { jsx } = require('react/jsx-runtime')
const { renderToStaticMarkup } = require('react-dom/server')
// The nanoid the editor resolves (hoisted or nested under it), held to the override's version.
const nanoidPackage = createRequire(require.resolve('react-markdown-editor-lite'))(
  'nanoid/package.json'
)
const babelRuntimePackage = require('@babel/runtime/package.json')
const underscorePackage = require('underscore/package.json')

assert.equal(typeof createJSONEditor, 'function')
assert.ok(markdownEditor.default)
assert.equal(typeof Mention, 'function')
assert.ok(MentionsInput)
// React 19, one react and react-dom pair.
assert.equal(reactPackage.version.split('.')[0], '19')
assert.equal(reactDomPackage.version, reactPackage.version)
// The comment box's mentions under React 19's JSX runtime, which no longer applies <Mention>'s
// defaultProps: the spread library defaults (mention-defaults.mjs) give it its markup and trigger.
const mentions = renderToStaticMarkup(
  jsx(MentionsInput, { value: 'hi @[Ann](u1)', onChange() {}, children: jsx(Mention, { ...MENTION_DEFAULTS, trigger: '@', data: [] }) })
)
assert.match(mentions, /<strong[^>]*>Ann<\/strong>/)
assert.match(mentions, /<textarea[^>]*>hi Ann<\/textarea>/)
assert.equal(nanoidPackage.version, '3.3.20')
assert.equal(babelRuntimePackage.version, '7.29.16')
assert.equal(underscorePackage.version, '1.13.8')

const oauth = new google.auth.OAuth2(
  'contract-client',
  'contract-secret',
  'http://localhost/callback'
)
const authUrl = new URL(
  oauth.generateAuthUrl({
    access_type: 'online',
    scope: ['https://www.googleapis.com/auth/drive.file'],
  })
)

assert.equal(authUrl.hostname, 'accounts.google.com')
assert.equal(authUrl.searchParams.get('client_id'), 'contract-client')
assert.equal(authUrl.searchParams.get('redirect_uri'), 'http://localhost/callback')

console.log('Production dependency contracts passed.')
