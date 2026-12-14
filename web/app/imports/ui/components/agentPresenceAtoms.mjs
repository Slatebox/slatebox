// The agent roster's shared state and colours, with no canvas code (public routes, 2026-12-11): enterprise/ fills
// slots on pages that never load the engine (the Integrations page, the agents' chips), and reads these. One copy of
// each atom: AgentPresenceListener.jsx re-exports them, so every importer shares the same state.
import { atom } from 'jotai'
import { AGENT_PALETTE } from 'slateboxjs/presence'

// Whether this person may edit the slate (Canvas sets it): Keep, Discard, Undo and Pause show only then.
export const agentControlsAtom = atom(false)
// Agents that stay on the roster while they are on the slate, working or not: invited agents
// (enterprise/ fills it; empty where enterprise code is locked). Each is one chip, like every agent.
export const rosterExtrasAtom = atom([])
// The agents on the corner's roster ({ agentId, label, invited }), as CornerPresence shows them: Ask Slatebox reads it
// when a message is sent, so "X isn't on this slate" lists a visiting MCP agent too (chat-intents agentsOnSlateForReply).
export const rosterOnSlateAtom = atom([])
// Open one agent's details (its agentId), e.g. right after it was invited: from its row in the corner's
// agents menu when that is open, else from the agent trigger on the corner's pill (CornerPresence).
export const openAgentAtom = atom(null)
// The agents this page removed from the slate (their agentIds): their chip and pointer go at once, even while a join
// greeting's ended pointer would still linger (agent-roster.mjs withoutRemoved).
export const removedAgentsAtom = atom([])
// The integrations (integrationIds) of agents this page removed from the slate: Ask Slatebox's "Show <agent> in your
// menus?" card for them goes too (enterprise/common/custom-places.mjs placeCardsShown); invited again, it comes back.
export const removedIntegrationsAtom = atom([])
// "+ Invite agent" in the corner's agents menu: the element to open the invite panel at, or null. The
// menu sets it; enterprise/ (AgentsOnSlate) opens its quick panel or walkthrough there.
export const inviteRequestAtom = atom(null)
// Whether this page can invite agents (enterprise/ sets it while AgentsOnSlate offers invites); the
// menu shows + Invite agent only then, so it is never an item that does nothing.
export const inviteAvailableAtom = atom(false)
// An agent's colour, from its colorIndex, as its chip, pointer and ghosts draw it.
export const agentColor = (colorIndex) => AGENT_PALETTE[(Number(colorIndex) || 0) % AGENT_PALETTE.length]
