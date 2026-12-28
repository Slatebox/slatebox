// The hard test slate for files people keep editing (Export: Editable notes, For design tools): one slate with
// everything a file format loses first. scripts/editable-pptx.test.mjs reads its files back, and
// scripts/editable-files/make-files.mjs writes them for a hand test in the real tools (docs/export.md).
import { deflateSync } from 'node:zlib'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (bytes) => (bytes.reduce((c, b) => crcTable[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc(body), body.length + 4)
  return out
}

/** A small landscape "photo" (sky, sun, hill) as PNG bytes: wide, with a round sun, so a stretched one shows. */
export function photoPng(width = 240, height = 120) {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sun = Math.hypot(x - width * 0.72, y - height * 0.35) < height * 0.2
      const hill = y > height * (0.68 + 0.12 * Math.sin((x / width) * Math.PI * 2))
      const t = y / height
      const rgb = hill ? [46, 125, 96] : sun ? [255, 183, 77] : [Math.round(120 + 100 * t), Math.round(180 + 50 * t), 245]
      rgb.forEach((v, i) => { raw[y * (width * 3 + 1) + 1 + x * 3 + i] = v })
    }
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
export const PHOTO = `data:image/png;base64,${photoPng().toString('base64')}`

const note = (id, text, x, y, width, height, more = {}) => ({
  options: {
    id, text, xPos: x, yPos: y, width, height, vectorPath: 'roundedrectangle', backgroundColor: '#ffffff', borderColor: '#334155', borderWidth: 1,
    fontFamily: 'Inter', fontSize: 16, fontColor: '#0f172a', textXAlign: 'center', textYAlign: 'middle', opacity: 1, ...more,
  },
  relationships: { associations: [] },
})
const line = (from, to, more = {}) => ({ id: `${from}->${to}`, parentId: from, childId: to, showChildArrow: true, lineColor: '#475569', lineWidth: 3, ...more })

const LONG = 'A long note that has to wrap: every word of this sentence should still be here, in this order, and still be text you can type into after the file is opened somewhere else.'

/** The words on each note and line, as a file must hold them. */
export const HARD_WORDS = Object.freeze([
  'Launch week', LONG, 'Bold and italic', 'A gradient', 'A shadow', 'Turned 12 degrees', 'Photo with words', 'خطة الإطلاق للأسبوع القادم', '来週の公開計画を確認する', 'A font nobody has', 'Two\nlines',
])
export const HARD_LABELS = Object.freeze(['curved', 'elbow', 'straight & "quoted"'])

/** The slate as it is saved: { shareId, options, nodes }. */
export function hardSlate() {
  const nodes = [
    note('frame', 'Launch week', 0, 0, 1240, 860, { vectorPath: 'rectangle', backgroundColor: '#f1f5f9', borderColor: '#94a3b8', textYAlign: 'top', textXAlign: 'left', fontSize: 24, fontWeight: 700 }),
    note('long', LONG, 40, 80, 300, 190, { textXAlign: 'left', backgroundColor: '#fef9c3' }),
    note('bold', 'Bold and italic', 460, 80, 260, 100, { fontWeight: 700, fontStyle: 'italic', fontSize: 24, backgroundColor: '#dbeafe' }),
    note('gradient', 'A gradient', 860, 80, 300, 120, { fontColor: '#ffffff', fontSize: 22, fillGradient: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#7c3aed' }, { offset: 1, color: '#ec4899' }] } }),
    note('shadow', 'A shadow', 460, 270, 260, 110, { elevation: 'e3', vectorPath: 'rectangle' }),
    note('turned', 'Turned 12 degrees', 860, 290, 260, 90, { rotate: { rotationAngle: 12 }, backgroundColor: '#fee2e2' }),
    note('photo', '', 40, 330, 300, 220, { image: PHOTO, imageOrigWidth: 240, imageOrigHeight: 120, vectorPath: 'rectangle', imageFit: 'cover', borderWidth: 2 }),
    note('round', 'Photo with words', 460, 450, 180, 180, { image: PHOTO, imageOrigWidth: 240, imageOrigHeight: 120, vectorPath: 'ellipse', imageFit: 'cover', fontWeight: 700, fontColor: '#ffffff', fontSize: 18 }),
    note('arabic', 'خطة الإطلاق للأسبوع القادم', 40, 620, 300, 90, { fontSize: 22, textXAlign: 'right', fontFamily: 'Noto Sans Arabic', backgroundColor: '#dcfce7' }),
    note('japanese', '来週の公開計画を確認する', 460, 700, 300, 90, { fontSize: 20, fontFamily: 'Noto Sans JP', vectorPath: 'hexagon', backgroundColor: '#ffedd5' }),
    note('missing', 'A font nobody has', 860, 470, 280, 100, { fontFamily: 'Zebra Grotesk Nine', fontSize: 22, vectorPath: 'ellipse' }),
    note('small', 'Two\nlines', 900, 680, 180, 100, { vectorPath: 'diamond', backgroundColor: '#e0e7ff' }),
  ]
  const from = (id) => nodes.find((n) => n.options.id === id).relationships.associations
  from('long').push(line('long', 'bold', { label: HARD_LABELS[0], lineType: 'bezier' }))
  from('bold').push(line('bold', 'gradient', { lineType: 'straight', label: HARD_LABELS[2], lineColor: '#dc2626' }))
  from('photo').push(line('photo', 'shadow', { lineType: 'orthogonal', label: HARD_LABELS[1], showParentArrow: true, lineDash: 'dashed' }))
  from('shadow').push(line('shadow', 'missing', { lineType: 'orthogonal' }))
  from('turned').push(line('turned', 'missing', { lineType: 'bezier', lineColor: '#7c3aed' }))
  from('japanese').push(line('japanese', 'small', { lineType: 'straight', lineWidth: 6 }))
  return { _id: 'hard-slate', shareId: 'HardSlate', userId: 'owner', revision: 1, options: { name: 'Hard test slate', isPrivate: true, containerStyle: { backgroundColor: '#ffffff' } }, nodes }
}
