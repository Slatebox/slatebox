// The operation that puts an empty page of one size on a slate.
import { boxOf, pageChange } from './sizes.mjs'

const freshId = () => `page-${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), (n) => n.toString(16).padStart(2, '0')).join('')}`
export function newPageOps(size, { x, y }, { id = freshId(), name = 'Page 1' } = {}) {
  const { bleed, margin, safe, ...rest } = pageChange(size)
  const page = { ...rest, ...(bleed != null && { bleed }), ...(margin != null && { margin }), ...(safe && { safe }), name }
  const box = boxOf(size)
  return { id, operations: [{ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x: Math.round(x), y: Math.round(y), width: box.width, height: box.height, style: { backgroundColor: '#ffffff', borderWidth: 0, role: 'background', page } }] }
}
