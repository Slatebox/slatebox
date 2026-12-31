// The foot of a certificate: a line to sign on and a line for the date. The line for a signature is a line and nothing else, whoever
// signs: their name stands under it in plain type, and no hand is ever drawn on it. A date they gave stands on its line; without one
// the line waits for a pen.
import { Row, Stack, after, at } from '../lib/flow.mjs'
import { w } from '../lib/theme.mjs'

/** Room for a pen over a line; kid stands on its foot. high: a measure. */
const Room = (high, kid = null) => ({ h: (W, c) => Math.max(at(high, c.g) * c.u, kid ? kid.h(W, c) + 10 * c.u : 0), put(x, y, W, h, c, out) { if (kid) { const own = kid.h(W, c); kid.put(x, y + h - own - 9 * c.u, W, own, c, out) } } })
/** (2 is the thinnest a note can be: half a millimeter on paper) */
const PenLine = (id, color, thick, part) => ({ h: (W, c) => Math.max(2, thick * c.u), put: (x, y, W, h, c, out) => out.push({ id, part, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: Math.round(W * 10) / 10, h: Math.max(2, Math.round(thick * c.u * 10) / 10), style: { backgroundColor: c.color[color] } }) })

/** d: a certificate's content. → the row of its lines: who signs, a second one, the date. */
export function Signing(d, { color = 'ink', quiet = 'quiet', line = 'soft', align = 'left', gap = 34, high = [34, 44, 58], thick = 1.4 } = {}) {
  const words = (id, text, role, part, more = {}) => w(id, text, role, { align, color, quiet, part, ...more })
  const signs = (d.signs?.length ? d.signs : [{}]).slice(0, 2)
  const cols = signs.map((one, i) => {
    const n = i ? '2' : '', name = words(`signer${n}`, one.name, 'small', 'Who signs'), role = words(`signer-role${n}`, one.role ?? (one.name ? null : d.labels.signature), 'label', 'What they are', { color: quiet })
    return Stack([after(Room(high), 0), after(PenLine(`sign-line${n}`, line, thick, 'Line to sign on'), [8, 10, 13]), name && after(name, [6, 7, 9]), role])
  })
  const date = Stack([after(Room(high, words('day', d.day, 'small', 'Date')), 0), after(PenLine('date-line', line, thick, 'Line for the date'), [8, 10, 13]), words('date-label', d.labels.date, 'label', 'Date label', { color: quiet })])
  return Row([...cols, date], { gap, cols: [...cols.map(() => 1.25), 1] })
}
/** The name, or the line it is written on by hand when they asked for that. */
export const Named = (d, role, o = {}) => (d.blank ? Stack([after(Room(o.high ?? [54, 74, 100]), 0), PenLine('name-line', o.line ?? 'soft', 1.6, 'Line for the name')]) : w('who', d.who, role, { part: 'Name', ...o }))
