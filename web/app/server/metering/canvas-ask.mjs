// What one Ask Slatebox drawing request (canvasConversation.preview) is metered at: its estimate and its most.
//
// A drawing ask is up to three model calls: a read-only look at the slate, the draft, and, when the check refuses the
// draft, one repair of it (exec-chat.mjs). The workshop meter key's own estimate (5,000 µ$) and ceiling (the default
// 50,000 µ$) were sized for one board draft, so on a flash model the look and the draft used the request up and the
// repair was refused before it was sent: the HN welcome slate's "Draw the architecture of a URL shortener" failed 4
// of 6 times on TEST (2026-12-07, Gemini 3.5 Flash: look $0.022 + draft $0.04-0.06, measured on aiAudit), and the
// person read "Slatebox couldn't turn that into a change".
//
// On the free agent allowance a request holds its share of the person's day (agent-allowance.mjs holdShare): the
// estimate times HOLD_ESTIMATES, or the day's money spread over the uses left, within this ceiling. 25,000 µ$ is a
// look and a draft on a flash model, so a fresh guest's share (125,000 µ$) holds a look, a draft and a repair; the
// person's day cap (personMicrosPerDay) is untouched and still bounds what a day of asks can cost.
//
// The answer comes whole (words, or a preview to Keep or not) or not at all, so an ask that ends without one costs nothing
// (context.mjs allOrNothing).
export const CANVAS_ASK_METER = Object.freeze({ feature: 'workshop', estimateMicros: 25_000, ceilingMicros: 150_000, allOrNothing: true })
