// What a person who may not open a slate is told (agent-slates-opened 2026-12-13). An agent's slate is private, and the
// natural move is to paste its /canvas link to a teammate, who was sent away with only "This slate is not accessible."
// It says why and the one way in that exists: an invite link from the person who shared it (Share on the slate, then
// Copy link). The server answers a private slate and a missing one alike (no one learns which slates exist), so the
// words cover both. There is no request-access control (greenfield rules): this names the way that works.
export const NO_ACCESS_TITLE = 'This slate is private'
export const NO_ACCESS_MESSAGE = 'It is shared only with some people, or it no longer exists. If someone sent you this link, ask them for an invite link: they press Share on the slate and copy the link.'
