// Finished designs of our own the idea step may be shown, so it knows how good is good. Not filled in yet: this answers none.
//
// What goes behind it:
//   examplesFor(request) → Promise<[{ recipe, picture }]>, at most two
//     request  { kind, label, page: { width, height, ... }, words, userId, trial, route }
//                words: the person's request. trial: true for a staff trial in the lab (lab.js)
//                route: the connection the request goes out on, as resolveRequestConnection answers it
//     recipe   under 900 characters of plain text: what makes it work, with no words from it that could be copied
//     picture  { mediaType: 'image/png' | 'image/webp' | 'image/jpeg', base64 }, at most 800 px on its long side
//   It never throws (none is a good answer), never waits more than about a second, and never answers a person's own design.
//
// With the library of feat/design-examples-1221 (server/design/examples/meteor.js), all of it is:
//   const set = await library.examplesFor({ page, kind, words, userId, trial }); return set.given(route)
//
// Who may see them: only a model this server itself is the customer of. steps.mjs asks for examples only when the call
// is not going to a person's own model or address (route.own is false), because whoever answers that address could keep
// them. They are never in the repository, at a public address, in an answer, or in a stored test of a prompt.
export async function examplesFor(_request) {
  return []
}
