# Slatebox architecture

What Slatebox/slatebox builds.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of 9a65bfb. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Users**: People who use it in the browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **Administrators**: People who install and run it.

What it relies on outside itself:

- **Work tools**: Google Workspace, Slack, Linear and Microsoft 365.
- **Model providers**: Anthropic, OpenAI, Cohere, Google Gemini and Meta models.
- **Video calls**: Daily.co and Zoom.
- **Cloud services**: AWS, Cloudflare and Microsoft Azure.
- **Other services**: Stripe, n8n, Zapier, GitHub and PostHog.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Request router | Takes requests in and routes them. | caddy |
| [Browser app](https://app.slatebox.com/canvas/8fb5c81406?ref=github-arch&utm_campaign=slatebox.slatebox) | What people use in the browser. | Meteor client |
| [Main application server](https://app.slatebox.com/canvas/99be7c66e1?ref=github-arch&utm_campaign=slatebox.slatebox) | Serves the app, its methods and its API. | Meteor on Node |
| Real time sync | Real-time sync between people and agents. |   |
| Main database | Keeps the data. | mongo |
| Database setup | Runs once at start-up and exits. | mongo |
| Company sign in | Company sign-in, off until enabled. | Keycloak |
| [Automation connectors](https://app.slatebox.com/canvas/7a633ea682?ref=github-arch&utm_campaign=slatebox.slatebox) | Connectors for automation tools. | n8n-nodes-slatebox, zapier-slatebox |
| [Command line tools](https://app.slatebox.com/canvas/11580cb428?ref=github-arch&utm_campaign=slatebox.slatebox) | Command-line tools people install and run. | create-slatebox, slatebox |
| MCP server | Lets outside agents use it through MCP tools. | slatebox-mcp |

### Browser app

What people use in the browser. 12 components.

- **Shared code and slate**: Code in web/app/imports/api/billing and web/app/imports/api/common and more. Folders: `web/app/imports/ui/classroom`, `web/app/imports/ui/components/node`, `web/app/imports/ui/components/slate` and `web/app/imports/ui/components/stylebar` and 3 more.
- **Interface parts and presentations**: Code in web/app/imports/api/common/infographics and web/app/imports/ui/components and more. Folders: `web/app/imports/ui/components/ai`, `web/app/imports/ui/components/huddle`, `web/app/imports/ui/components/presence` and `web/app/imports/ui/components/rooms` and 3 more.
- **Interface and pages**: Code in web/app/client and web/app/imports/api/education and more. Folders: `web/app/client`, `web/app/imports/ui/classes`, `web/app/imports/ui/components/brand` and `web/app/imports/ui/components/education` and 11 more.
- **Billing and teams**: Code in web/app/imports/api/business and web/app/imports/api/pro and more. Folders: `web/app/imports/ui/components/audit`, `web/app/imports/ui/components/billing` and `web/app/imports/ui/components/teams`.
- **Client and projects**: Code in web/app/imports/api/client and web/app/imports/ui/components/projects. Folders: `web/app/imports/api/client` and `web/app/imports/ui/components/projects`.
- **Shared code and profile**: Code in web/app/imports/ui/common and web/app/imports/ui/components/phones and more. Folders: `web/app/imports/ui/common`, `web/app/imports/ui/components/phones`, `web/app/imports/ui/components/profile` and `web/app/imports/ui/passkeys`.
- **Learn**: Code in web/app/imports/api/common/learn and web/app/imports/ui/components/learn and more. Folders: `web/app/imports/ui/components/learn` and `web/app/imports/ui/delight`.
- **Admin**: Code in web/app/imports/ui/pages/admin. Folders: `web/app/imports/ui/pages/admin`.
- **Enterprise client and places**: Code in enterprise/client and enterprise/client/places. Folders: `enterprise/client/places`.
- **Chat cards**: Code in web/app/imports/api/common/chat-intents and web/app/imports/ui/components/chat-cards. Folders: `web/app/imports/api/common/chat-intents` and `web/app/imports/ui/components/chat-cards`.
- **Recipes**: Code in enterprise/client/recipes. Folders: `enterprise/client/recipes`.
- **Live**: Code in enterprise/client/live and enterprise/common. Folders: `enterprise/client/live`.

### Main application server

Serves the app, its methods and its API. 12 components.

- **Shared code and rooms**: Methods for cloudConnect, rooms and selfhost. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/infographics/kit` and `web/app/imports/api/common/learn/library-courses` and 15 more.
- **Enterprise server and live**: Code in enterprise/common and enterprise/infra-agent/kubernetes and more. Folders: `enterprise/infra-agent`, `enterprise/live`, `enterprise/server` and `enterprise/team-addresses`.
- **Actions and diagram import**: Methods for admin and chatActions. Folders: `web/app/server/actions`, `web/app/server/agent-reach`, `web/app/server/agents` and `web/app/server/audit` and 11 more.
- **Methods and projects**: Methods for admin, architecturePublic, business and canvasConversation and more. Folders: `web/app/server/agent-policy`, `web/app/server/growth`, `web/app/server/integrations` and `web/app/server/join-requests` and 8 more.
- **Web server and OAuth**: Methods for admin, connection, education and emails and more. Folders: `web/app/server/admin`, `web/app/server/bootstrap`, `web/app/server/education` and `web/app/server/email` and 13 more.
- **Recipes**: Code in enterprise/recipes. Folders: `enterprise/recipes`.
- **Learn and credentials**: Code in web/app/server/attestations and web/app/server/credentials and more. Folders: `web/app/server/attestations`, `web/app/server/credentials`, `web/app/server/evidence` and `web/app/server/learn` and 1 more.
- **Roster and lti**: Methods for classes. Folders: `web/app/server/lti`, `web/app/server/roster`, `web/app/server/scim` and `web/app/server/self-host-setup` and 2 more.
- **Agent control and migrations**: Code in web/app/server/ai-control and web/app/server/migrations. Folders: `web/app/server/ai-control/prompts` and `web/app/server/migrations`.
- **Shared code and ideas**: Code in web/app/server/common and web/app/server/ideas and more. Folders: `web/app/server/common`, `web/app/server/ideas` and `web/app/server/media`.
- **Metering and voice**: Methods for keys, meter, shapes and voice. Folders: `web/app/api`, `web/app/server/metering`, `web/app/server/shapes` and `web/app/server/voice`.
- **Library and team export**: Code in web/app/server/library and web/app/server/team-export. Folders: `web/app/server/library` and `web/app/server/team-export`.

### Automation connectors

Connectors for automation tools. 5 components.

- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Zapier library code**: Code in integrations/zapier/lib. Folders: `integrations/zapier/lib`.
- **Slatebox and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Searches**: Code in integrations/zapier/searches. Folders: `integrations/zapier/searches`.

### Command line tools

Command-line tools people install and run. 5 components.

- **Slatebox**: Code in packages/create-slatebox/bin and packages/slatebox/bin and more. Folders: `packages/create-slatebox`, `packages/slatebox/bin` and `packages/slatebox/src/ai`.
- **Updater**: Code in packages/slatebox/src/updater. Folders: `packages/slatebox/src/updater`.
- **Targets**: Code in packages/slatebox/src/targets. Folders: `packages/slatebox/src/targets`.
- **Render**: Code in packages/slatebox/src/render. Folders: `packages/slatebox/src/render`.
- **Slatebox interface**: Code in packages/slatebox/src/ui. Folders: `packages/slatebox/src/ui`.

## How the parts talk

- Main application server → Real time sync: routes requests to (HTTPS)
- Main application server → Main database: reads and writes (MongoDB)
- Automation connectors → Main application server: calls the API (HTTPS)
- Browser app → Main application server: calls methods and subscribes (DDP)
- Real time sync → Main database: reads and writes (MongoDB)
- Database setup → Main database: sets up (MongoDB)
- Request router → Main application server: routes requests to (HTTPS)
- Administrators → Command line tools: installs and upgrades (shell)
- Outside agents → MCP server: calls tools (MCP)
- Users → Request router: works in the browser (HTTPS)

Main links between components:

- Actions and diagram import → Agent control and migrations
- Actions and diagram import → Learn and credentials
- Actions and diagram import → Library and team export
- Actions and diagram import → Metering and voice
- Actions and diagram import → Methods and projects
- Actions and diagram import → Roster and lti
- Actions and diagram import → Shared code and ideas
- Actions and diagram import → Shared code and rooms
- Actions and diagram import → Shared code and slate
- Actions and diagram import → Web server and OAuth
- Admin → Interface and pages
- Admin → Interface parts and presentations

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
- Drawn from the code's structure alone: the agent could not answer this time.
