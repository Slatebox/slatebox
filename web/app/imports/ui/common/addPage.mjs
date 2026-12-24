// Add > Page: an empty page on the slate, selected, with its bar's sizes open so its own size is the next press. Beside the last
// page and as large as it, or, on a slate without one, a post-sized page where there is room. Fetched when it is pressed.
import { notePos } from 'slateboxjs/operations'
import executeSlateOperations from '../../api/client/executeSlateOperations'
import { act } from '../../api/common/design/act.mjs'
import { readPages } from '../../api/common/design/pages.mjs'
import { newPageOps } from '../../api/common/design/new-page.mjs'
import { boxOf, sizeOf } from '../../api/common/design/sizes.mjs'
import { visibleCenter } from '../components/node/addNote'
import { freeSpot, noteBoxes } from '../components/node/freeSpot.mjs'
import { askForSizes } from '../components/design/pageSizes.mjs'
import { showPage } from './showPage.mjs'

export async function selectPage(slate, id, { show = true } = {}) {
  const v2 = slate?.v2, node = v2?.getNode?.(id)
  if (!node) return null
  await node.ready
  const o = node.options
  if (show) showPage(v2, { ...notePos(o), width: o.width, height: o.height })
  v2.selectNodes([node])
  return node
}

export default async function addPage(slate) {
  const nodes = (slate?.v2?.getAllNodes?.() ?? []).map(({ options }) => ({ options }))
  const pages = readPages(nodes), last = pages.at(-1)
  let id, operations
  if (last) {
    const out = act('addPage', {}, { slate: { nodes }, target: { page: last.id, ids: [last.id] }, pages })
    id = out.pages[0]
    operations = out.ops
  } else {
    const size = sizeOf('post'), box = boxOf(size)
    const at = nodes.length ? freeSpot({ center: visibleCenter(slate), ...box, notes: noteBoxes(slate), gap: 48 }) : { x: 10000, y: 10000 }
    ;({ id, operations } = newPageOps(size, at))
  }
  askForSizes(id)
  await executeSlateOperations({ slate, plan: { message: 'Added a page', operations }, userMessage: 'Add a page' })
  return selectPage(slate, id)
}
