// For same-letters-each-time.test.mjs: names as every maker that keeps a font sets them. argv: names (JSON) → for each, what each maker gave, one line of JSON.
import { certificatePdf, certificateSvg, badgeSvg } from '../web/app/server/learn/certificate-render.mjs'
import { attestationPdf } from '../web/app/server/attestations/render.mjs'
import { shareCardSvg } from '../web/app/server/learn/badge-images.mjs'
import { courseOgSvg, loadFaces } from '../web/app/server/learn/course-og.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { recordPdf, trainingRecord } from '../enterprise/server/learn/evidence.mjs'
import { drawnWords } from './certificate-pdf-read.mjs'
import { createHash } from 'node:crypto'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const at = '2026-12-27T10:00:00.000Z', verifyUrl = 'https://app.example/verify/x', faces = loadFaces()
const seal = (text) => createHash('sha256').update(text).digest('hex')
const out = []
for (const name of JSON.parse(process.argv[2])) {
  const course = { projectId: 'p', title: name, version: 1 }, badge = { name, color: '#2b6cb0' }, issuer = { issuer: name, issuedBy: { name, library: false } }
  const view = { kind: 'certificate', certificateId: '7K', learner: { name }, course, badge, score: null, checks: [], ...issuer, issuedAt: at, verifyUrl }
  const training = trainingRecord({ team: { id: 't', name }, drive: { _id: 'p', course }, period: { from: '2026-01-01', to: '2026-12-31' }, rows: [], members: [{ userId: 'u', name }], signedBy: { userId: 'u', name }, madeBy: { kind: 'person' }, at: Date.parse(at) })
  const slate = await slatePicture({ options: { name }, nodes: ['Roboto', 'Lora', 'Caveat'].map((fontFamily, i) => ({ options: { id: `n${i}`, xPos: i * 300, yPos: 0, width: 280, height: 120, fontSize: 22, fontFamily, text: name }, relationships: { associations: [] } })) })
  const drawing = await slateSvg(slate, {})
  out.push({
    certificate: await drawnWords(await certificatePdf(view, { picture: async () => ({ png, wide: 9, tall: 9 }) })),
    'sign-off paper': await drawnWords(await attestationPdf({ name, reviewer: { name }, reviewedAt: at, note: name, revision: 1, seq: 1, contentHash: 'f'.repeat(64), verifyUrl }, { png, width: 1, height: 1 })),
    'training report': await drawnWords(await recordPdf(training, 'a'.repeat(64))),
    'certificate\'s picture': seal(certificateSvg(view)), badge: seal(badgeSvg({ name, title: name, issuer: name })), 'link\'s picture': seal(shareCardSvg(view, { name, faces })),
    'course\'s picture': seal(courseOgSvg({ title: name, topicTitle: name, author: name }, { faces })), slate: seal(drawing.svg ?? drawing),
  })
}
console.log(`\n${JSON.stringify(out)}`)
process.exit(0)
