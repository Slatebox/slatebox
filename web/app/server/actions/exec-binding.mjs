// Which registry actions become methods of the generated `slatebox` client that exec scripts
// call. An action is a client method if, and only if:
//   1. it has an HTTP mount (a token can call it), and
//   2. its principals include agent, and
//   3. its id is not in NEVER_BOUND.
//
// NEVER_BOUND, and why:
//   apiTokens.*        Tokens are credentials. A script must never mint, list or revoke them,
//                      so token management is unreachable from every script on every surface.
//   exec.run, exec.get A script does not start or read other scripts (no recursion).
//   teamMove.*         Moving a whole team onto this server is the person's own step, run from
//                      `npx slatebox migrate` / `slatebox import` or the API: it needs the archive's
//                      bytes uploaded, which no script can send, so a script gets nothing from it.
//   audit.*            The activity log is the team admin's record of what everyone did, read on
//                      the team page or pulled by a SIEM with an audit:read token. An agent at work
//                      has no use for it, and a script must not carry the whole team's activity
//                      into a model's context.
//   recipes.team.set, recipes.admin.*
//                      A team's and the server's recipes switches: a team admin's or an
//                      administrator's decision in the app, over everyone's recipes, never a script's
//                      or an agent's. (A person's own recipes are their agent's too, outside Slatebox
//                      included, since 2026-11-30: recipes.grant, recipes.revoke and recipes.decideWrite
//                      are bound, behind recipes:grant, and the team's and server's switches still win.)
//   recipes.clouds.*   A cloud's read-only key for Living architecture: infrastructure (Hetzner), pasted
//                      once by the person in the app: a credential, like apiTokens, so never a script's.
//   slates.addPhoto    A photo from the phone app, up to 8 MB: more than a script and its input
//                      (128 KiB) or an MCP call (128 KiB) can carry, so it is the app's and the
//                      API's door only. A script or a model adds a picture it has as a URL instead.
//   presentations.createForSlate
//                      The route POST /slates/{shareId}/presentation, kept for the Zapier and Make apps that
//                      call it: presentations.create with a shareId does the same, so a script, the client
//                      and MCP have one method and one tool (create_presentation), not two.
//
// For later packages that add actions: a bound write must declare idempotency 'optional' or
// 'required' (exec derives a key per call so a confirmed or retried script never saves twice),
// and an action's error `details` must carry ids and codes, never human text. Text a person
// wrote goes under a labelled field (details.content, with who wrote it); anything else is a
// channel for injected instructions into the agent reading the error.

export const NEVER_BOUND = Object.freeze([/^apiTokens\./, /^exec\.(run|get)$/, /^teamMove\./, /^slates\.addPhoto$/, /^presentations\.createForSlate$/, /^audit\./, /^recipes\.(team\.set|admin\.|clouds\.)/])

export const isNeverBound = (id) => NEVER_BOUND.some((rule) => rule.test(id))

export function boundActions(registry) {
  return registry
    .list()
    .filter((action) => action.mounts.http && action.principals.includes('agent') && !isNeverBound(action.id))
}

// The contract every bound action must meet. A failure names the action and stops the
// generator (and so the build), instead of shipping a client method that misbehaves.
export function checkBinding(registry, resolve) {
  for (const action of boundActions(registry)) {
    if (action.kind === 'write' && !['optional', 'required'].includes(action.idempotency))
      throw new Error(
        `Action ${action.id}: a write bound into the exec client must declare idempotency 'optional' or 'required'`
      )
    const output = resolve(action.output)
    const objectShape = (schema) => {
      const s = resolve(schema)
      return s?.type === 'object' && s.properties && typeof s.properties === 'object'
    }
    const ok = objectShape(output) || (Array.isArray(output?.oneOf) && output.oneOf.every(objectShape))
    if (!ok)
      throw new Error(
        `Action ${action.id}: a bound action's output must be an object schema with properties, or a oneOf of them`
      )
  }
  return boundActions(registry)
}
