// Making the badge worth showing (owner 2026-12-07, badge partnerships memo section 2, builds 1, 2, 3 and 8):
//   1. Add to LinkedIn wherever an earned badge shows, with "If LinkedIn didn't fill these in" (each field to copy)
//   2. the share-to-feed card (/verify/<id>/share.png, 1200 by 627, the page's og:image), Share on LinkedIn and a
//      suggested post; the learner's name only when the holder turned it on (learn.setCertificateSharing)
//   3. the four catalog courses' reviewed alignments reach their certificates ("aligned to", never "complies with")
//   8. the live README badge (/badges/<id>.svg: verified, expired or revoked) and Copy Markdown on /verify
// Through the real registry, certificates core and verify routes over in-memory stores (learn-test-world.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createBudget, mountAttestationRoutes } from '../web/app/server/attestations/routes.mjs'
import { shareCardSvg, liveBadgeSvg, cardFooter } from '../web/app/server/learn/badge-images.mjs'
import { LIBRARY_COURSE_BADGES, libraryBadgeStandards } from '../web/app/imports/api/common/learn/library-courses/badges.mjs'
import { CATALOG_COURSE_BADGES } from '../web/app/imports/api/common/learn/library-courses/catalog-badges.mjs'
import {
  SHARE_CARD_SIZE, linkedInAddUrl, linkedInFields, linkedInShareUrl, readmeBadgeUrl, readmeMarkdown, suggestedPost, verifiedAtHost,
} from '../web/app/imports/api/common/learn/badge-share.mjs'
import { EMBLEMS } from '../web/app/imports/api/common/learn/badge-emblems.mjs'
import { badgeEntry } from '../web/app/imports/api/common/learn/public-catalog.mjs'
import { claimAction } from '../web/app/imports/api/common/learn/course-play.mjs'
import { completedSection } from '../web/app/imports/api/common/learn/my-courses.mjs'
import { world } from './learn-test-world.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// The verify routes with the share card's renderer (it keeps every SVG it was asked to draw).
function routes(t, { drawn = [] } = {}) {
  const map = new Map()
  const app = { get: (path, handler) => map.set(path, handler) }
  const attestations = { get: async () => { throw Object.assign(new Error('nope'), { status: 404 }) } }
  mountAttestationRoutes(app, {
    attestations, certificates: t.learn.certificates, addressOf: () => '1.2.3.4', budget: createBudget(), nonce: () => 'n0nce',
    badgePng: async () => PNG, sharePng: async (svg) => { drawn.push(svg); return PNG }, faces: {}, log: () => {},
  })
  return async (path, params, headers = {}) => {
    const res = { headers: {}, statusCode: 0, body: null, kind: null }
    Object.assign(res, {
      setHeader: (k, v) => { res.headers[k] = v },
      set: (h) => Object.assign(res.headers, h),
      status: (code) => { res.statusCode = code; return res },
      json: (body) => { res.body = body; return res },
      send: (body) => { res.body = body; return res },
      type: (kind) => { res.kind = kind; return res },
      end: () => res,
    })
    await map.get(path)({ params, query: {}, headers }, res)
    return res
  }
}

const LITERACY = 'builtin-course-ai-literacy-at-work'
// hal earns the course's certificate; library: the course is one of Slatebox's own library courses (that item)
async function earned({ library = null } = {}) {
  const t = await world()
  if (library) {
    await t.libraryItems.insertOne({ _id: library, kind: 'course', origin: 'builtin', status: 'published' })
    await t.w.projects.updateOne({ _id: t.projectId }, { $set: { libraryCourse: { itemId: library } } })
  }
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'hal', role: 'viewer' })
  await t.read(t.person('hal'))
  const after = await t.submit(t.person('hal'), 2)
  assert.equal(after.credential.issuedNow, true)
  return { t, id: after.credential.certificateId, after }
}

// ---- 3. the reviewed alignments reach the certificate -------------------------------------------------------------

test('3: the four catalog courses carry their reviewed alignments (EU AI Act Art. 4, NIST CSF RS/RC), not their language alone', () => {
  for (const slug of ['incident-response', 'ransomware-tabletop', 'ai-literacy-at-work', 'git-for-teams']) {
    assert.equal(LIBRARY_COURSE_BADGES[slug], CATALOG_COURSE_BADGES[slug], `${slug}: the certificate reads the reviewed standards`)
  }
  const literacy = libraryBadgeStandards(LITERACY)
  assert.deepEqual(literacy.alignment.map((a) => [a.targetFramework, a.targetCode]), [['EU AI Act (Regulation (EU) 2024/1689)', 'Article 4']])
  assert.deepEqual(libraryBadgeStandards('builtin-course-incident-response').alignment.map((a) => a.targetCode), ['RS.MA', 'RS.MI', 'RS.CO', 'RC.RP'])
  assert.deepEqual(libraryBadgeStandards('builtin-course-ransomware-tabletop').alignment.map((a) => a.targetCode), ['ID.IM-02', 'RS.MI', 'RC.RP'])
  // the words: what a course is aligned to, never that it complies, is approved or is certified
  for (const [slug, standards] of Object.entries(LIBRARY_COURSE_BADGES)) {
    for (const a of standards.alignment || []) {
      assert.doesNotMatch(`${a.targetName} ${a.targetDescription}`, /\bcompl(ies|iant) with\b|\bapproved by\b|\bcertified by\b|\baccredited\b/i, `${slug} ${a.targetCode}`)
    }
  }
})

test('3: a new AI literacy at work certificate is aligned to EU AI Act Article 4 (in the record, the credential and /verify)', async () => {
  const { t, id } = await earned({ library: LITERACY })
  const [row] = t.certCollection.docs()
  assert.deepEqual(row.badge.alignment.map((a) => a.targetCode), ['Article 4'])
  const { certificate } = await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })
  assert.deepEqual(certificate.credentialJson.credentialSubject.achievement.alignment.map((a) => a.targetCode), ['Article 4'])
  const page = (await routes(t)('/verify/:id', { id })).body
  assert.match(page, /<dt>Aligned to<\/dt><dd><a href="https:\/\/eur-lex\.europa\.eu\/eli\/reg\/2024\/1689\/oj"[^>]*>EU AI Act \(Regulation \(EU\) 2024\/1689\) Article 4: AI literacy<\/a>/)
  assert.doesNotMatch(page, /complies with/i)
})

// ---- 1. Add to LinkedIn everywhere, every field to copy ------------------------------------------------------------

test('1: the LinkedIn fields come back from the Add to profile address, with the hint to pick Slatebox from the list', () => {
  const view = { badge: { name: 'AI literacy at work' }, issuer: 'Slatebox', issuedAt: '2026-12-03T10:00:00Z', expiresAt: '2027-12-03T10:00:00Z', verifyUrl: 'https://app.slatebox.com/verify/abcdefghijklmnopqrst', certificateId: 'abcdefghijklmnopqrst' }
  const fields = linkedInFields(linkedInAddUrl(view, { organizationId: '10812745' }), { issuer: 'Slatebox' })
  assert.deepEqual(fields.map((f) => [f.label, f.value]), [
    ['Name', 'AI literacy at work'], ['Issuing organization', 'Slatebox'], ['Issue date', 'December 2026'], ['Expiration date', 'December 2027'],
    ['Credential ID', 'abcdefghijklmnopqrst'], ['Credential URL', 'https://app.slatebox.com/verify/abcdefghijklmnopqrst'],
  ])
  assert.equal(fields[1].hint, 'Pick Slatebox from the list so the logo shows.')
  // an author's course names its author, typed in; a badge that never lapses says so
  const own = linkedInFields(linkedInAddUrl({ ...view, issuer: 'Ana Lima', expiresAt: null }), { issuer: 'Ana Lima' })
  assert.deepEqual(own.find((f) => f.key === 'organization'), { key: 'organization', label: 'Issuing organization', value: 'Ana Lima', hint: 'Type the name as it is here.' })
  assert.equal(own.find((f) => f.key === 'expires').value, 'Does not expire')
  assert.deepEqual(linkedInFields('https://evil.example/profile/add?name=x'), [])
})

test('1: Add to LinkedIn on the toast and Claim your badge (the issuing answer), My courses and Badges earned', async () => {
  const { t, id, after } = await earned({ library: LITERACY })
  // the issuing call's credential (the toast; Claim your badge reads the same progress.credential)
  assert.match(after.credential.linkedInUrl, /^https:\/\/www\.linkedin\.com\/profile\/add\?/)
  assert.equal(new URL(after.credential.linkedInUrl).searchParams.get('organizationId'), '10812745')
  assert.equal(after.credential.issuer, 'Slatebox')
  const claim = claimAction({ progress: { complete: true, credential: after.credential } })
  assert.deepEqual([claim.open, claim.linkedInUrl, claim.issuer], [after.credential.verifyUrl, after.credential.linkedInUrl, 'Slatebox'])
  assert.equal(claimAction({ progress: { credential: { verifyUrl: after.credential.verifyUrl, linkedInUrl: 'javascript:alert(1)' } } }).linkedInUrl, undefined)
  // My courses: the certificate with its LinkedIn address, issuer and the holder's choice (off)
  const mine = (await t.run(t.person('hal'), 'learn.certificates', {})).certificates
  const [row] = completedSection([], mine)
  assert.deepEqual([row.certificate.linkedInUrl, row.certificate.issuer, row.certificate.sharing], [mine[0].linkedInUrl, 'Slatebox', { showName: false }])
  // Badges earned: the raw record as the catalog reads it, with Slatebox's LinkedIn page for a library course only
  const [raw] = t.certCollection.docs()
  const entry = badgeEntry(raw, { appOrigin: 'https://app.example', linkedInOrganizationId: '10812745' })
  assert.equal(new URL(entry.linkedInUrl).searchParams.get('organizationId'), '10812745')
  assert.equal(new URL(entry.linkedInUrl).searchParams.get('certId'), id)
  const team = badgeEntry({ ...raw, issuer: 'Team One', issuedBy: { kind: 'team' } }, { appOrigin: 'https://app.example', linkedInOrganizationId: '10812745' })
  assert.deepEqual([new URL(team.linkedInUrl).searchParams.get('organizationId'), new URL(team.linkedInUrl).searchParams.get('organizationName')], [null, 'Team One'])
  // the surfaces draw it (and the panel beside it)
  assert.match(read('imports/ui/components/learn/CertificateToast.jsx'), /<AddToLinkedIn linkedInUrl=\{credential\.linkedInUrl\}/)
  assert.match(read('imports/ui/components/learn/CourseSlatePlayer.jsx'), /<AddToLinkedIn linkedInUrl=\{claimSaid\.linkedInUrl\}/)
  assert.match(read('imports/ui/components/learn/catalog/BadgesEarned.jsx'), /<AddToLinkedIn linkedInUrl=\{badge\.linkedInUrl\}/)
  assert.match(read('imports/ui/components/learn/BadgeShare.jsx'), /<AddToLinkedIn linkedInUrl=\{cert\.linkedInUrl\}/)
  assert.match(read('imports/ui/pages/MyCourses.jsx'), /<BadgeShare cert=\{cert\}/)
  assert.match(read('imports/ui/components/learn/AddToLinkedIn.jsx'), /If LinkedIn didn&apos;t fill these in/)
})

test('1: /verify has Add to LinkedIn and "If LinkedIn didn\'t fill these in" with a copy button per field; none when revoked', async () => {
  const { t, id } = await earned({ library: LITERACY })
  const call = routes(t)
  const page = (await call('/verify/:id', { id })).body
  assert.ok(page.includes('id="linkedin"'))
  assert.ok(page.includes('<summary>If LinkedIn didn\'t fill these in</summary>'))
  for (const label of ['Name', 'Issuing organization', 'Issue date', 'Credential ID', 'Credential URL']) assert.ok(page.includes(`aria-label="Copy ${label}"`), label)
  assert.ok(page.includes('Pick Slatebox from the list so the logo shows.'))
  assert.ok(page.includes(`data-copy="https://app.example/verify/${id}"`))
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
  const gone = (await call('/verify/:id', { id })).body
  assert.ok(!gone.includes('linkedin-fields') && !gone.includes('Copy Markdown') && !gone.includes('suggested-post'))
})

// ---- 2. the share-to-feed card -----------------------------------------------------------------------------------

test('2: /verify/<id>/share.png is the page\'s og:image (1200 by 627, a large card) and names nobody by default', async () => {
  const { t, id } = await earned({ library: LITERACY })
  const drawn = []
  const call = routes(t, { drawn })
  const page = (await call('/verify/:id', { id })).body
  const verifyUrl = `https://app.example/verify/${id}`
  for (const meta of [
    `<meta property="og:image" content="${verifyUrl}/share.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="627">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${verifyUrl}/share.png">`,
  ]) assert.ok(page.includes(meta), meta)
  assert.deepEqual(SHARE_CARD_SIZE, { width: 1200, height: 627 })
  // Share on LinkedIn (share-offsite) and the suggested post
  assert.ok(page.includes(`id="share-linkedin" href="${linkedInShareUrl(verifyUrl).replace(/&/g, '&amp;')}"`))
  assert.ok(page.includes('>Share on LinkedIn<'))
  assert.ok(page.includes('>Copy a suggested post</button>'))
  const png = await call('/verify/:id/share.png', { id })
  assert.deepEqual([png.statusCode, png.kind], [200, 'image/png'])
  assert.match(png.headers.ETag, /^"sc-/)
  assert.equal((await call('/verify/:id/share.png', { id }, { 'if-none-match': png.headers.ETag })).statusCode, 304)
  const svg = drawn[0]
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="627" viewBox="0 0 1200 627">/)
  assert.ok(!svg.includes('Hal'), 'no name unless the holder turned it on')
  for (const words of ['CERTIFICATE OF COMPLETION', 'AI 2010-2026', 'issued by Slatebox', 'Verified · Open Badges 3.0 · app.example']) assert.ok(svg.includes(words), words)
  assert.ok(svg.includes('preserveAspectRatio="xMidYMid slice"'), 'the course cover\'s scene')
  assert.equal((await call('/verify/:id/share.png', { id: 'certnope0000000000000' })).statusCode, 404)
})

test('2: only the holder turns their name on (learn.setCertificateSharing); the card and README badge then show it', async () => {
  const { t, id } = await earned({ library: LITERACY })
  const drawn = []
  const call = routes(t, { drawn })
  await assert.rejects(t.run(t.person('ana'), 'learn.setCertificateSharing', { certificateId: id, showName: true }), { status: 403 })
  await assert.rejects(t.run(t.guest('gina'), 'learn.setCertificateSharing', { certificateId: id, showName: true }), (e) => [401, 403].includes(e.status))
  await assert.rejects(t.run(t.person('hal'), 'learn.setCertificateSharing', { certificateId: 'certnope0000000000000', showName: true }), { status: 404 })
  assert.equal(t.certCollection.docs()[0].share, undefined, 'off unless the holder turns it on')
  const out = await t.run(t.person('hal'), 'learn.setCertificateSharing', { certificateId: id, showName: true })
  assert.deepEqual([out.certificateId, out.sharing], [id, { showName: true }])
  assert.deepEqual((await t.run(t.person('hal'), 'learn.getCertificate', { certificateId: id })).certificate.sharing, { showName: true })
  assert.equal((await t.run(t.person('ana'), 'learn.getCertificate', { certificateId: id })).certificate.sharing, undefined, 'only to the holder')
  await call('/verify/:id/share.png', { id })
  assert.ok(drawn.at(-1).includes('Earned by Hal'), 'the name on the card')
  assert.ok((await routes(t)('/badges/:id.svg', { id })).body.includes('<title>Hal: Slatebox · '), 'and in the README badge\'s tooltip')
  // the record's hash is untouched (the choice is outside it)
  const [row] = t.certCollection.docs()
  const { recordHash } = await import('../web/app/server/attestations/core.mjs')
  assert.equal(recordHash(row), row.entryHash)
  // turned off again: the card names nobody
  await t.run(t.person('hal'), 'learn.setCertificateSharing', { certificateId: id, showName: false })
  await call('/verify/:id/share.png', { id })
  assert.ok(!drawn.at(-1).includes('Hal'))
})

test('2: the card\'s words, the suggested post (factual, aligned to, no hype) and an author badge never leads with Slatebox', () => {
  const record = { course: { title: 'AI literacy at work' }, badge: { name: 'AI literacy at work', color: '#2d6cdf', alignment: [{ targetFramework: 'EU AI Act (Regulation (EU) 2024/1689)', targetCode: 'Article 4' }] }, issuer: 'Slatebox', issuedBy: { name: 'Slatebox', library: true }, issuedAt: '2026-12-03T10:00:00Z', verifyUrl: 'https://app.slatebox.com/verify/abcdefghijklmnopqrst' }
  assert.equal(cardFooter(record), 'issued by Slatebox')
  assert.equal(verifiedAtHost('https://selfhost.example.org/verify/x'), 'selfhost.example.org')
  // the course's own cover: its palette and scene (the catalog card's), the certificate's medal in the badge's color with the course's emblem, the day written out
  const cover = { palette: { bg: '#1d0e2c', bg2: '#3a1650', ink: '#fbf3ea', accent: '#ff9f6b', accent2: '#c9a8ff', muted: '#d6c3e0' }, scene: 'science-lab' }
  const svg = shareCardSvg({ ...record, credential: { id: 'vc1' } }, { name: 'Hal Smith', cover })
  for (const words of ['Earned by Hal Smith', '>Slatebox<', 'CERTIFICATE OF COMPLETION', 'Dec 3, 2026', 'Verified · Open Badges 3.0 · slatebox.com', '#1d0e2c', '#2d6cdf', EMBLEMS.columns.lines]) assert.ok(svg.includes(words), words)
  // a record with no signed credential never says Open Badges
  assert.ok(shareCardSvg(record).includes('Verified · slatebox.com') && !shareCardSvg(record).includes('Open Badges'))
  const author = shareCardSvg({ ...record, issuer: 'Ana Lima', issuedBy: { name: 'Ana Lima', library: false } })
  assert.ok(author.includes('Issued by Ana Lima') && !author.includes('>Slatebox<'))
  const post = suggestedPost(record)
  assert.match(post, /^I finished "AI literacy at work" and earned its badge, issued by Slatebox\./)
  assert.match(post, /aligned to EU AI Act \(Regulation \(EU\) 2024\/1689\) Article 4\./)
  assert.match(post, /https:\/\/app\.slatebox\.com\/verify\/abcdefghijklmnopqrst$/)
  assert.doesNotMatch(post, /complies|certified by|approved|accredited|thrilled|excited|proud|!|\bAI-powered\b/i)
})

// ---- 8. the live README badge -------------------------------------------------------------------------------------

test('8: /badges/<id>.svg says verified, expired or revoked, short cache, no name unless opted in; Copy Markdown on /verify', async () => {
  const { t, id } = await earned({ library: LITERACY })
  const call = routes(t)
  const live = await call('/badges/:id.svg', { id })
  assert.deepEqual([live.statusCode, live.kind], [200, 'image/svg+xml'])
  assert.equal(live.headers['Cache-Control'], 'public, max-age=300, s-maxage=300')
  assert.match(live.headers['Content-Security-Policy'], /sandbox/)
  assert.ok(live.body.includes('>Slatebox · AI 2010-2026<') && live.body.includes('>verified<'))
  assert.ok(!live.body.includes('Hal'), 'no name')
  assert.equal((await call('/badges/:id.svg', { id: 'certnope0000000000000' })).statusCode, 404)
  // the states, drawn
  assert.ok(liveBadgeSvg({ course: { title: 'X' }, expired: true }).includes('>expired<'))
  assert.ok(liveBadgeSvg({ course: { title: 'X' }, revoked: true, expired: true }).includes('>revoked<'))
  assert.ok(liveBadgeSvg({ course: { title: 'X' } }, { name: 'Hal' }).includes('<title>Hal: '))
  assert.ok(!liveBadgeSvg({ course: { title: '<script>' } }).includes('<script>'))
  // rate-limited per address
  const budget = createBudget()
  let limited = 0
  for (let i = 0; i < 260; i++) if (!budget('9.9.9.9', 1, 240)) limited++
  assert.equal(limited, 20)
  // Copy Markdown: the live badge, linking to /verify
  const verifyUrl = `https://app.example/verify/${id}`
  assert.equal(readmeBadgeUrl(verifyUrl), `https://app.example/badges/${id}.svg`)
  assert.equal(readmeMarkdown({ course: { title: 'AI 2010-2026' }, verifyUrl }), `[![Slatebox: AI 2010-2026, verified](https://app.example/badges/${id}.svg)](${verifyUrl})`)
  const page = (await call('/verify/:id', { id })).body
  assert.ok(page.includes('id="copy-markdown"') && page.includes(`data-copy="[![Slatebox: AI 2010-2026, verified](https://app.example/badges/${id}.svg)](${verifyUrl})"`))
})

test('8: the live README badge says revoked once the issuer revokes it', async () => {
  const { t, id } = await earned()
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
  const live = await routes(t)('/badges/:id.svg', { id })
  assert.ok(live.body.includes('>revoked<'))
})

test('without a signing key the share card and the README badge say what the page says: a record, nothing verified', () => {
  const record = (more) => ({ certificateId: 'cert1', learner: { name: 'Ana' }, course: { projectId: 'p', title: 'Data safety', version: 1 }, badge: { name: 'Data safety', color: '#2b6cb0' }, issuer: 'School', issuedBy: { name: 'School' }, issuedAt: '2026-12-27T10:00:00Z', verifyUrl: 'https://app.example/verify/cert1', ...more })
  const plain = record({ kind: 'completion-record' })
  const card = shareCardSvg(plain, { faces: {} }), badge = liveBadgeSvg(plain)
  assert.ok(card.includes('RECORD OF COMPLETION') && card.includes('Not a verifiable badge · app.example'), card.slice(-1500))
  for (const svg of [card, badge]) assert.doesNotMatch(svg, /[Vv]erified|CERTIFICATE/)
  assert.ok(badge.includes('>completed<'), badge)
  // and with one, as before
  const signed = record({ kind: 'certificate', credential: { json: 'x' }, credentialCheck: { ok: true } })
  assert.ok(shareCardSvg(signed, { faces: {} }).includes('Verified · Open Badges 3.0 · app.example'))
  assert.ok(liveBadgeSvg(signed).includes('>verified<'))
})
