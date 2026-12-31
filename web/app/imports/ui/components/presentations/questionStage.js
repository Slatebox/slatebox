import { askedBoards, withQuestions } from '../../../api/common/learn/asked-boards.mjs'
import { boardsStyle, drawnStyles } from '../../../api/common/workshop-look.mjs'
import { browserPause } from '../../../api/client/boot-slices.mjs'
import { loadSlateInSlices } from '../../../api/client/slate-load-slices.mjs'
import { KIT_KINDS, drawBoard, loadBoardKit } from '../workshop/boardRender'
import { boardsOf } from './workshopScenes.mjs'
import { stageCopy } from './stageCopy.mjs'

/**
 * A slate that holds a quiz, drawn out of sight as it is presented: its notes as they are now, and one board for each
 * question where the quiz stands (asked-boards.mjs). The slate on the canvas is left as it is. A plan or a budget beside the
 * quiz is drawn by its own kit, where it stands (its `origin`, presentedBoards). → { slate (an engine canvas), close() }, or null for a slate without a quiz.
 */
export default async function questionStage(live, workshop) {
  const boards = boardsOf(workshop)
  if (!boards.some(({ id, workshop: board }) => askedBoards(board, id).length)) return null
  // a quiz made in the studio look is asked in it: what draws the look comes with the rulebook
  const dressed = boards.find(({ workshop: board }) => board.look)
  if (dressed) await loadBoardKit(dressed.workshop)
  const json = JSON.parse(stageCopy(live) || 'null'), engine = live.v2 || live
  if (!json?.nodes) return null
  const kits = boards.filter(({ workshop: board, origin }) => KIT_KINDS.includes(board.kind) && origin)
  // (as each board is drawn on the canvas now)
  const found = boardsStyle(engine.freeNodes?.() ?? [], live), style = (board) => drawnStyles.get(engine)?.get(board.id ?? 'main') ?? found(board)
  // (a further board's notes are named in its scope, b2:…, the first one's are not)
  const ofBoard = (id) => /^(b\d+):/.exec(id)?.[1] ?? 'main', byKit = new Set(kits.map(({ id }) => id))
  const drawnByKit = new Set(engine.nodes.allNodes.filter((node) => engine.isDerivedNode?.(node) && byKit.has(ofBoard(node.options.id))).map((node) => node.options.id))
  const nodes = withQuestions(json.nodes.filter((node) => !drawnByKit.has(node.options?.id)), boards, { style })
  if (!nodes) return null
  const [{ Slate }] = await Promise.all([import('slateboxjs'), import('../../../api/client/stickyShape')])
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  Object.assign(host.style, { position: 'fixed', left: '-20000px', top: '0', width: '1600px', height: '900px', visibility: 'hidden', pointerEvents: 'none' })
  document.body.append(host)
  const slate = new Slate(host, {
    name: json.options?.name || 'Presentation', enabled: false, showMultiSelect: false, showUndoRedo: false, showbirdsEye: false, showZoom: false,
    viewPort: { showCoordinates: false, allowDrag: false, showGrid: false }, events: { isReadOnly: () => true },
  })
  const close = () => { try { slate.destroy?.() } catch { /* gone */ } host.remove() }
  try {
    slate.announce = () => {}
    await loadSlateInSlices(slate, { ...json, nodes }, { pause: browserPause(window), now: () => performance.now(), fit: false })
    for (const { id, workshop: board, origin } of kits) await (await drawBoard(slate, board, { origin, style: style({ id, origin }), ...(id !== 'main' && { scope: id }) })).whenDrawn?.()
    return { slate, close }
  } catch (error) {
    close()
    throw error
  }
}
