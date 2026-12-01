# The team agent policy

A team's owners and admins choose what agents may do for the team's members, in **Team settings › Agents & AI › Agent policy**. On Slatebox Cloud it is part of Slatebox Business; on a self-hosted server every team has it, free. A team whose Business ends keeps its policy enforced (nothing it blocked opens up); changing it waits until Business is back.

## What it covers

| Choice | What it stops |
|---|---|
| The agent in the app | Ask Slatebox, drafts and edits, the interview and For you |
| The agent for presentations | Planning and styling presentations |
| Talking with the agent | Voice in Ask Slatebox and the interview |
| Outside agents | Inviting MCP servers and integrations onto slates and asking them. With **Allow only the outside agents listed here**, only these hosts (`mcp.linear.app`), https addresses or native integrations (`google`, `slack`, `miro`) |
| Access tokens | With **May only read**, members' tokens (the API, the CLI and MCP clients) make no change. A preview still answers. Slatebox's own viewer app and scripts a person runs in the app are the person, not a token |
| Model providers | Requests to a model go only to the providers ticked (none ticked: any). Voice keeps its own providers |
| Blocked words and phrases | A request to a model whose person-typed words carry any of them (whole words, any case) is refused. The refusal never repeats the words |

The same checks cover generated pictures (the agent switch, the provider of the connection chosen for images, and the prompt's words; the built-in image service counts as "any other") and a self-hosted server's own workshop model.

If the policy can't be read (its database doesn't answer), the request is stopped with "Your team's agent policy couldn't be checked, so this agent request was stopped. Try again in a moment." (rule `unreadable`), the server logs it, and the activity log records it. The last policy read still applies while the database is away. Governance never quietly switches off. Someone in no team has no policy and is never stopped this way.

Recipes and Slatebox Live keep their own team switches on the same page.

## What people and agents see

Every refusal says why and who can change it. A token's refused change, and a refused outside agent, is `403` with code `policy_blocked`, the sentence as `message` and the rule in `details.rule` (`outsideClients`, `outsideAgents`, `server`). An agent feature that is off, a provider not allowed or a blocked phrase answers the way a part an administrator turned off does, with the policy's sentence (the model request's own answer carries `code: policy_blocked` and the rule: `agent`, `presentations`, `voice`, `provider`, `phrase`). Any member, and their agent, can read the policy to see why: `GET /api/v1/teams/{orgId}/agent-policy` (`get_team_agent_policy`).

## The activity log

Each change is `team.agentPolicyChanged`; each refusal is `agent.blocked` with its rule and the action or part it stopped, at most once per person, rule and action every ten minutes. A page that only asks whether to offer a part (voice's availability check) is told no but writes no row: nothing was stopped. Every change an agent makes was already recorded with its identity (`agent.write`, with the token's name and the door: API, MCP or a script).

## For agents and scripts

- `GET /api/v1/teams/{orgId}/agent-policy` (`teamAgentPolicy.get`, `get_team_agent_policy`): any member.
- `PUT /api/v1/teams/{orgId}/agent-policy` (`teamAgentPolicy.set`, `set_team_agent_policy`): a team owner or admin, with the `ai:admin` permission. It replaces the policy; fields left out take their defaults. Idempotent, takes an optional `Idempotency-Key`, and a script holds it for the person's agreement. A token cannot loosen a policy that keeps tokens to reading.

## Where it lives

The policy, its actions and its page are enterprise code (`enterprise/server/agent-policy`, `enterprise/common/agent-policy.mjs`, `enterprise/client/AgentPolicy.jsx`). The MIT app asks it through one hook (`web/app/server/agent-policy/hooks.mjs`) in the action registry, before a part of Slatebox starts (`surfaceOffFor`, voice included) and in every request to a model (`req.js`); the connector service asks it for outside agents. A build without enterprise code refuses nothing. Tests: `scripts/agent-policy.test.mjs` (`npm run test:enterprise`).
