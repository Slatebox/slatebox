// The icon credit legend for an icon picked by hand in the style bar (vendor-icons/legend.mjs): the
// slate's legend note is made the first time a vendor set appears, its words brought up to date for
// a new set, and never made again once a person deleted it. The record that remembers this is the
// server's (iconCredits.get / iconCredits.set); the note is made and changed here, as any edit of
// the person's own, and sent to everyone on the slate.
import { Meteor } from 'meteor/meteor'
import { Slatebox } from 'slateboxjs'
import { CREDIT_NOTE_ID, CREDIT_NOTE_STYLE, creditLegend } from '../../../api/common/vendor-icons/legend.mjs'

export async function noteIconCredit(slate, pack) {
  const shareId = slate?.shareId
  if (!shareId || !pack) return
  const record = await Meteor.callAsync('iconCredits.get', { shareId })
  const nodes = (slate?.nodes?.allNodes ?? []).map((n) => n.options)
  const legend = creditLegend({ nodes, record, add: [pack] })
  if (legend.kind === 'add') {
    const nodeOptions = {
      id: CREDIT_NOTE_ID,
      text: legend.text,
      xPos: legend.box.x,
      yPos: legend.box.y,
      width: legend.box.width,
      height: legend.box.height,
      shape: 'rectangle',
      vectorPath: 'rectangle',
      shapeHint: 'rectangle',
      borderWidth: 1,
      borderOpacity: 1,
      opacity: 1,
      textOpacity: 1,
      fontFamily: 'Manrope',
      allowMenu: true,
      allowDrag: true,
      rotate: { rotationAngle: 0 },
      ...CREDIT_NOTE_STYLE,
      // a small locked credit, as the agent's drawings make it (legend.mjs)
      isLocked: true,
    }
    // eslint-disable-next-line new-cap
    slate.nodes.add(new Slatebox.node(nodeOptions))
    slate.collab?.send({ type: 'onNodeAdded', data: { nodeOptions } })
  } else if (legend.kind === 'update') {
    slate.collab?.exe({ type: 'onNodeTextChanged', data: { id: CREDIT_NOTE_ID, text: legend.text } })
  }
  if (legend.record && JSON.stringify(legend.record) !== JSON.stringify(record)) {
    await Meteor.callAsync('iconCredits.set', { shareId, record: legend.record })
  }
}
