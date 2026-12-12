// Proves the meteor-*.test.mjs behaviour tests guard what they say (2026-12-11 audit C4/T3: "each new test
// fails if the permission check is removed from the method body"). For each guard: the server file loads with
// that guard taken out (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file
// must fail. A guard reworded in the source fails here with "occurs 0 times": move the mutation with it.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')

// [test file, server file under web/app, the guard, what it becomes]
const MUTATIONS = [
  // slateAccess.js
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'if (user && await linkOwnerFor(opts?.id, user._id)) {', 'if (user) {'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "return projectCan(await slateProjectRoleOf(board, user), 'share') ? board.userId : null", 'return board.userId'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (!initialize && type !== 'private') await refuseSharing(", 'if (false) await refuseSharing('],
  ['meteor-slate-access', 'server/methods/slateAccess.js', "if (initialize && type !== 'private' && await sharingRefusalFor(", 'if (false && await sharingRefusalFor('],
  ['meteor-slate-access', 'server/methods/slateAccess.js', '!await users.findOne(withMembers(orgId, { _id: memberId }), { projection: { _id: 1 }, session })', 'false'],
  ['meteor-slate-access', 'server/methods/slateAccess.js', 'const owner = { _id: slateId, userId }', 'const owner = { _id: slateId }'],
  // collaborators.js
  ['meteor-collaborators', 'server/methods/collaborators.js', '    access,\n  })\n  arrived(user, access, details.personKey, readOnly)', "    access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-private' },\n  })\n  arrived(user, access, details.personKey, readOnly)"],
  ['meteor-collaborators', 'server/methods/collaborators.js', 'readOnly: readOnly === true,', 'readOnly: false,'],
  ['meteor-collaborators', 'server/methods/collaborators.js', 'const wsParams = relayParams({ settings: Meteor.settings, access, legacy: false })', "const wsParams = relayParams({ settings: Meteor.settings, access: { ...access, code: 'ok', role: 'write', room: access.room || 'room-edit' }, legacy: false })"],
  // publications.js
  ['meteor-publications', 'server/publications.js', 'if (!await canReadSlate(this.userId, slate)) return this.ready()', 'if (!slate) return this.ready()'],
  ['meteor-publications', 'server/publications.js', 'if (!slate || !await canReadSlate(this.userId, slate)) {', 'if (!slate) {'],
  ['meteor-publications', 'server/publications.js', 'if (await canReadSlate(this.userId, await findSlate({ shareId }), { architectureLink: true })) readable.push(shareId)', 'readable.push(shareId)'],
  ['meteor-publications', 'server/publications.js', 'if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true })) {', 'if (!slate) {'],
  ['meteor-publications', 'server/publications.js', '{ fields: runFields(canEdit) }', '{ fields: runFields(true) }'],
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadSlate(this.userId, slate)) {', 'if (slate) {'],
  ['meteor-publications', 'server/publications.js', '$or: [{ userId: this.userId }, { owningUserId: this.userId }],', '$or: [{}],'],
  ['meteor-publications', 'server/publications.js', 'return Slates.find({ _id: slateId, userId: Meteor.userId() })', 'return Slates.find({ _id: slateId })'],
  ['meteor-publications', 'server/publications.js', '  ) {\n    msearch.userId = this.userId\n  } else if', '  ) {\n  } else if'],
  // aiContent (edges A3): an aid alone is not a key
  ['meteor-publications', 'server/publications.js', '$or: [{ userId: this.userId }, ...(readable.length ? [{ slateShareId: { $in: readable } }] : [])],', ''],
  ['meteor-publications', 'server/publications.js', 'if (slate && await canReadSlate(this.userId, slate)) readable.push(shareId)', 'readable.push(shareId)'],
  // social-signin/connect.js and meteor.js
  ['meteor-social-signin', 'server/social-signin/connect.js', 'const tokenHash = connectionId ? Accounts._getLoginToken(connectionId) : null', "const tokenHash = 'one-session-for-all'"],
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, usedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/connect.js', 'findOneAndUpdate({ _id: id, returnedAt: { $exists: false } }', 'findOneAndUpdate({ _id: id }'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (await captureConnect(key, credential, rest[0])) return undefined', 'await captureConnect(key, credential, rest[0])'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', '    keepIdentityOnly(credential.serviceName, credential.serviceData)\n', '\n'],
  ['meteor-social-signin', 'server/social-signin/meteor.js', 'if (!userId || !(await isInstanceAdmin(userId))) throw', 'if (false) throw'],
  // openai.js
  ['meteor-openai', 'server/methods/openai.js', '  if (!user || !slate) return false\n  return canEditSlate(user._id, slate)', '  if (!user || !slate) return false\n  return slate.userId === user._id || Boolean(slate.options?.isPublic) || canEditSlate(user._id, slate)'],
  ['meteor-openai', 'server/methods/openai.js', "if (!canEdit) throw new Meteor.Error('not-authorized')", ''],
  ['meteor-openai', 'server/methods/openai.js', 'if (!(await canUserEditSlate(user, slate))) {', 'if (false) {'],
  ['meteor-openai', 'server/methods/openai.js', 'if (slate && !await canEditSlate(user._id, slate)) throw', 'if (false) throw'],
  ['meteor-openai', 'server/methods/openai.js', 'if (owner && owner.userId !== user._id && !(opts.shareId && owner.slateShareId === opts.shareId)) {', 'if (false) {'],
  ['meteor-openai', 'server/methods/openai.js', '!d.url.startsWith(ownFiles) ||', ''],
  ['meteor-openai', 'server/methods/openai.js', '{ _id: doc._id, userId: this.userId }', '{ _id: doc._id }'],
  ['meteor-openai', 'server/methods/openai.js', 'if (user && shareId && await canReadSlate(user._id, await findSlate({ shareId }))) {', 'if (user && shareId) {'],
  ['meteor-openai', 'server/methods/openai.js', '          userId: Meteor?.userId(),\n          orgId: user.orgId,\n          shareId: opts.shareId,', '          userId: opts.userId || Meteor?.userId(),\n          orgId: opts.orgId || user.orgId,\n          shareId: opts.shareId,'],
  // Meteor 3 answers Meteor.user() on the server with a promise: the conversation lost its team
  ['meteor-openai', 'server/methods/openai.js', '          orgId: user.orgId,\n          shareId: opts.shareId,', '          orgId: Meteor?.user()?.orgId,\n          shareId: opts.shareId,'],
  // ai/processConversation.js
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const delQuery = {\n      slateShareId: aiOpts.shareId,\n', '    const delQuery = {\n'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', 'userId: `ai`,\n      text: response.abortMessage,\n      type: CONSTANTS.messageTypes.chat,\n      // a meter refusal handed to the pipeline: the person refused is offered the pay sheet\'s action\n      ...(response.refusal && { refusal: { code: response.refusal.code, userId: aiOpts.userId } }),', 'userId: `ai`,\n      text: response.abortMessage,\n      type: CONSTANTS.messageTypes.chat,\n      ...(response.refusal && { refusal: { code: response.refusal.code } }),'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '    const node = {\n      aid: aiOpts.id,\n      userId: aiOpts.userId,\n', '    const node = {\n      aid: aiOpts.id,\n'],
  ['meteor-process-conversation', 'server/methods/ai/processConversation.js', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n      userId: Meteor.userId(),\n', '      fullPrompt: aiOpts.prompts,\n      system: aiOpts.system,\n'],
]

// run each test file as a plain script (it exits non-zero when a test fails)
function runMutated(testFile, mutation) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', './scripts/one-engine.mjs', `scripts/${testFile}.test.mjs`], {
      cwd: root,
      env: { ...process.env, SLATEBOX_METEOR_MUTATION: JSON.stringify(mutation), NODE_TEST_CONTEXT: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { out += chunk })
    child.on('close', (code) => resolve({ code, out }))
  })
}

const label = (find) => find.split('\n').map((line) => line.trim()).filter(Boolean).join(' ').slice(0, 90)

for (const [testFile, file, find, replace] of MUTATIONS) {
  test(`${testFile} goes red without: ${file} ${label(find)}`, async () => {
    const source = readFileSync(join(app, file), 'utf8')
    assert.equal(source.split(find).length - 1, 1, `the guard should occur once in ${file}`)
    const { code, out } = await runMutated(testFile, { file, find, replace })
    assert.match(out, /meteor-stubs: mutated/, 'the mutated file was not loaded')
    assert.notEqual(code, 0, `scripts/${testFile}.test.mjs passed with the guard taken out:\n${out.slice(-1500)}`)
    // the child's own report says some test failed (not a load error)
    assert.match(out, /(# fail|ℹ fail) [1-9]/, out.slice(-1500))
    assert.doesNotMatch(out, /(# fail|ℹ fail) 0\b/)
  })
}
