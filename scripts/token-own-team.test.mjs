// A token uses its person's rights in the team it was made in, and in no other: by the server's own registry, with an
// in-memory database. The same person on the page, and a token made in the right team, do all of it.
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_MULTI_TEAM = '1'
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { registry } = await import('../web/app/server/actions/mount.js')
const { principalFromToken, principalFromUser } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { builtinContent } = await import('../web/app/server/library/builtins.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { catalog } = await import('slateboxjs/catalog')
const { db } = meteor

const CERTIFICATE = 'certOfTeamB0000000000000'
const page = principalFromUser({ _id: 'dee' }, API_TOKEN_SCOPES)
const token = (orgId) => principalFromToken({ token: { _id: 'tok', userId: 'dee', name: 'App', scopes: [...API_TOKEN_SCOPES], ...(orgId !== undefined && { orgId }) } })
// made in another team of the person, in no team, and before tokens kept their team
const ELSEWHERE = [['in team A', 'A'], ['in no team', null], ['before tokens kept a team', undefined]]
// what Slatebox runs for the person after their own click (chat-actions/run.mjs): no team of its own
const itself = { kind: 'agent', userId: 'dee', tokenId: 'chat:app', tokenName: 'Ask Slatebox (your click)', scopes: [...API_TOKEN_SCOPES] }
const ALLOWED = [['the page', page], ['a token made in team B', token('B')], ['Slatebox itself, for its person', itself]]

// Dee is an admin of A and of B, and has one of them open; what the calls are about is Bo's, in B. orgId: her token's team.
async function world({ open = 'A', orgId } = {}) {
  meteor.resetDb()
  const admin = CONSTANTS.claims.admin._id
  const team = (orgId) => ({ orgId, owner: false, via: 'invite' })
  await db.organizations.insertMany([{ _id: 'A', name: 'A' }, { _id: 'B', name: 'B' }])
  await db.users.insertMany([
    { _id: 'dee', orgId: open, teams: [team('A'), team('B')], profile: { firstName: 'Dee' }, emails: [{ address: 'dee@example.com', verified: true }] },
    { _id: 'bo', orgId: 'B', teams: [team('B')], profile: { firstName: 'Bo' }, emails: [{ address: 'bo@example.com', verified: true }] },
  ])
  await db.slateApiTokens.insertOne({ _id: 'tok', userId: 'dee', name: 'App', scopes: [...API_TOKEN_SCOPES], revokedAt: null, ...(orgId !== undefined && { orgId }) })
  await db.permissions.insertMany([{ _id: 'p1', userId: 'dee', orgId: 'A', claimId: admin }, { _id: 'p2', userId: 'dee', orgId: 'B', claimId: admin }])
  await db.learnCertificates.insertOne({
    _id: CERTIFICATE, kind: 'certificate', orgId: 'B', learner: { userId: 'bo', name: 'Bo' }, course: { projectId: 'courseOfB', title: 'Course of B', version: 1 },
    badge: {}, score: 90, checks: [], steps: [], issuedAt: new Date(1), seq: 1, chainId: 'c', issuer: {}, issuedBy: 'bo',
  })
  await db.libraryItems.insertOne({
    _id: 'board', kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: 'b', title: 'Board of B', summary: 'x', category: 'plan',
    authorId: 'bo', authorName: 'Bo', provenance: {}, versionCount: 1, counts: {}, draft: builtinContent(catalog[0]), team: { orgId: 'B', version: 1 },
  })
  await db.slates.insertOne({
    _id: 'sb', shareId: 'slateOfB', userId: 'bo', orgId: 'B', options: { name: 'Plan of B', isPublic: true },
    nodes: [{ options: { id: 'a', text: 'Plan of B', xPos: 100, yPos: 100, width: 100, height: 50 } }],
  })
}
const run = (principal, id, input) => registry.run(principal, id, input, { confirm: true })

const CALLS = [
  {
    id: 'learn.revokeCertificate', input: { certificateId: CERTIFICATE, reason: 'Issued in error.' }, refusal: { status: 404 },
    done: async () => Boolean((await db.learnCertificates.findOne({ _id: CERTIFICATE })).revokedAt),
  },
  {
    id: 'library.submit', input: { kind: 'slate', shareId: 'slateOfB', title: 'Plan of team B', summary: 'How team B plans its week', category: 'plan' }, refusal: { status: 404 },
    done: async () => (await db.libraryItems.countDocuments({ sourceShareId: 'slateOfB' })) > 0,
  },
  {
    id: 'library.setAudience', input: { itemId: 'board', audience: 'private' }, refusal: { status: 404 },
    done: async () => !(await db.libraryItems.findOne({ _id: 'board' })).team,
  },
]

for (const { id, input, refusal, done } of CALLS) {
  test(`${id}: a token made elsewhere is refused and nothing changes`, async () => {
    for (const [made, orgId] of ELSEWHERE) {
      await world({ orgId })
      await assert.rejects(run(token(orgId), id, input), orgId ? refusal : { status: 409, code: 'team_switched' }, `a token made ${made}`)
      assert.equal(await done(), false, `a token made ${made}: nothing written`)
    }
  })
  test(`${id}: the page, a token made in that team and Slatebox itself do it`, async () => {
    for (const [who, principal] of ALLOWED) {
      // (a token works while its own team is open; the page and Slatebox itself name the team)
      await world({ open: principal.teamId ?? 'A', orgId: principal.teamId })
      await run(principal, id, input)
      assert.equal(await done(), true, who)
    }
  })
}
