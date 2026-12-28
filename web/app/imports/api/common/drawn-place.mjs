/**
 * Where the agent's note goes, one direction at a time: `from` is the view's left or top, `at` the agent's own number.
 * (No view's corner on a slate that never had one: the place counts from 0, or every note came out as "not a number", at 0.)
 * 0 is a place like any other (a timeline's background starts there); without a number the layout moves the note later.
 */
export const drawnPlace = (from, at) => (isPlace(at) ? (Number.isFinite(from) ? from : 0) + Number(at) : 10000)
export const isPlace = (at) => at != null && at !== '' && Number.isFinite(Number(at))
