// Two servers for the tests of a team's move (team-move-closed-links, team-move-stopped): the real exporter, importer, transfer
// and invitations over the in-memory collections, with one small team to move.
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { memoryDb } from './team-export-store.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore } from '../web/app/server/team-export/transfer.mjs'
import { createPlaceholderInvite } from '../web/app/server/team-export/invite.mjs'
import { createMovedResults } from '../web/app/server/team-export/moved-results.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const { readQuizKey, validateWorkshop } = appRequire('slateboxjs/workshops/model')

export const PASSPHRASE = 'a long enough phrase'
export const id = (letter, n = 1) => letter + String(n).padStart(16, '0')
export const ORG = id('o'), ANN = id('a'), BOB = id('b')
/** The address Bob has on the server the team moves to is another account's id there. */
export const BOB_THERE = id('v')
export const quiz = buildQuizBoard({ title: 'Check', questions: [{ type: 'truefalse', prompt: 'A strange link is safe to open.', answer: false }] })
export const account = (_id, email, more = {}) => ({ _id, emails: [{ address: email, verified: true }], profile: { firstName: email.split('@')[0], lastName: 'X' }, ...more })
export const slate = (_id, userId, options = { isPrivate: true }, more = {}) => ({ _id, shareId: 'share-' + _id, userId, orgId: ORG, nodes: [], options: { id: _id, name: 'The ' + _id, isPrivate: false, isUnlisted: false, isPublic: false, ...options }, ...more })

let count = 0
export function server({ now = Date.now, mail = true } = {}) {
  const db = memoryDb()
  for (const name of ['learnKeys', 'learnAttempts', 'movedResults']) db[name] = memoryDb().slates
  const sent = { enrollments: [], asked: [] }
  const make = (letter) => letter + 'Z' + String(++count).padStart(15, '0')
  const results = createMovedResults({ collection: db.movedResults, users: db.users, now })
  const audits = []
  const importer = createTeamImporter({
    db, home: () => 'https://new.example.test', newId: () => make('N'), newShareId: async () => make('f'), newAccessKey: async () => make('k'), createSlate: (row) => db.slates.insertOne({ ...row, revision: 1 }),
    classifyFile: () => null, storeFile: async () => null, validateBoard: validateWorkshop, readAnswers: readQuizKey, teamClaims: ['admin'], aiProviders: ['openai'], now,
    invite: createPlaceholderInvite({
      users: db.users, mailAvailable: () => mail, resultsLink: (person) => results.linkFor(person), now,
      sendEnrollment: async (userId, email) => { sent.enrollments.push({ userId, email }) },
      askToJoin: async (row) => { sent.asked.push(row) },
    }),
  })
  const transfer = createTeamTransfer({
    exporter: createTeamExporter({ db, cloudUrl: 'https://files.example.test', readFile: async () => null }),
    importer, tickets: createTicketStore({ collection: memoryDb().slates, now }), loadUser: (userId) => db.users.findOne({ _id: userId }),
    isTeamAdmin: async (user) => Boolean(await db.permissions.findOne({ userId: user._id, orgId: user.orgId, claimId: 'admin' })),
    isServerAdmin: async () => true, mayOpen: async () => true, instance: { origin: 'https://old.example.test', name: 'Old' }, now, audit: (row) => { audits.push(row) },
  })
  const put = (name, ...rows) => { for (const row of rows) db[name].rows.set(row._id, structuredClone(row)) }
  return { db, importer, transfer, sent, audits, put }
}

/** Ann owns the old team, Bob is an admin in it. */
export function oldServer() {
  const old = server()
  old.put('organizations', { _id: ORG, name: 'Acme', createdOn: 1 })
  old.put('users', account(ANN, 'ann@acme.test', { orgId: ORG, isOrgOwner: true }), account(BOB, 'bob@acme.test', { orgId: ORG }))
  old.put('permissions', { _id: 'p1', userId: ANN, orgId: ORG, claimId: 'admin' }, { _id: 'p2', userId: BOB, orgId: ORG, claimId: 'admin' })
  return old
}
const bytesOf = async (stream) => { const parts = []; for await (const part of stream) parts.push(part); return Buffer.concat(parts) }
/** The team's file, as the app's own page asks for it. */
export async function download({ transfer }) {
  const asked = await transfer.startExport(ANN, { apart: true })
  return bytesOf((await transfer.openExport(asked.downloadUrl.split('/').pop(), PASSPHRASE)).stream)
}
/** Some slates alone, sent once more. */
export const downloadSlates = async ({ transfer }, ids) => bytesOf(await transfer.openSlates(ANN, ids, PASSPHRASE))
export async function upload(to, bytes, who = ANN) {
  const started = await to.transfer.startMove(who)
  return to.transfer.receiveMove(started.uploadUrl.split('/').pop(), Readable.from([bytes]), PASSPHRASE)
}
