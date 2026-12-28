/**
 * Whether a caller may use the person's rights in the team orgId, for what reads the person's rights in a team that a
 * document or the input names: a token does only in the team it was made in, whichever others its person is an admin of.
 * The page, and what Slatebox runs itself for the person (its ids have a kind: 'session:…', 'chat:…'), do.
 */
export const actsForTeam = (principal, orgId) => !principal?.tokenId || String(principal.tokenId).includes(':') || Boolean(orgId && principal.teamId === orgId)
