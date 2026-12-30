# Slatebox platform architecture

The central system built and managed by the Slatebox software.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of aac3fe0. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Web users**: People who interact with the system using their web browser.
- **External agents**: Software tools and agents that interact with the system through MCP or its API.
- **System administrators**: People responsible for installing and running the system.

What it relies on outside itself:

- **Productivity software**: Connects with external work systems like Google Workspace, Slack, Linear, and Microsoft 365.
- **Artificial intelligence models**: Provides integrations with external model providers such as Anthropic, OpenAI, Cohere, Google Gemini, and Meta.
- **Video calling systems**: Integrates with video conferencing services such as Daily.co and Zoom.
- **Cloud infrastructure providers**: Utilizes hosted cloud platforms including AWS, Cloudflare, and Microsoft Azure.
- **Other third party services**: Integrates with extra third-party systems including Stripe, n8n, Zapier, GitHub, and PostHog.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Request router | Receives all incoming traffic and routes it to the proper locations. | caddy |
| [User interface](https://app.slatebox.com/canvas/8fb5c81406?ref=github-arch&utm_campaign=slatebox.slatebox) | The application that people interact with inside their web browser. | Meteor client |
| [Application server](https://app.slatebox.com/canvas/99be7c66e1?ref=github-arch&utm_campaign=slatebox.slatebox) | Serves the main application, handles its backend methods, and provides its API. | Meteor on Node |
| Real time sync manager | Maintains real-time synchronization between active users and external agents. |   |
| Database store | Acts as the database that stores and persists the system data. | mongo |
| Database setup tool | Configures the database upon startup and then exits. | mongo |
| Company sign in service | Provides optional single sign-on capabilities for companies, remaining disabled unless activated. | Keycloak |
| [Workflow connectors](https://app.slatebox.com/canvas/7a633ea682?ref=github-arch&utm_campaign=slatebox.slatebox) | Provides integration points for linking the system to external automation platforms. | n8n-nodes-slatebox, zapier-slatebox |
| [Terminal tools](https://app.slatebox.com/canvas/11580cb428?ref=github-arch&utm_campaign=slatebox.slatebox) | Utilities that users can install and execute directly from their command line. | create-slatebox, slatebox |
| Agent connection server | Enables external agents to interact with the system using Model Context Protocol tools. | slatebox-mcp |

### User interface

The application that people interact with inside their web browser. 9 components.

- **Shared client API**: Manages core application routing, state stores, fundamental client APIs, and main layouts. Folders: `web/app/client`, `web/app/imports/api/client`, `web/app/imports/api/common/photos` and `web/app/imports/api/common/shared-links` and 2 more.
- **Profiles and authentication**: Handles user profiles, sign-in providers, passkeys, SSO integration, and core security policies. Folders: `web/app/imports/ui/classes`, `web/app/imports/ui/components/personal`, `web/app/imports/ui/components/profile` and `web/app/imports/ui/passkeys` and 2 more.
- **Core canvas components**: Powers the interactive whiteboard canvas, diagramming tools, node interactions, and presenter voice controls. Folders: `web/app/imports/ui/components/cards`, `web/app/imports/ui/components/clipboard`, `web/app/imports/ui/components/design` and `web/app/imports/ui/components/ideas` and 18 more.
- **Enterprise and integrations**: Coordinates multi-user collaboration huddles, shared places, team branding, and enterprise-grade cloud environments. Folders: `enterprise/client/live`, `enterprise/client/places`, `web/app/imports/ui/components/brand` and `web/app/imports/ui/components/huddle` and 2 more.
- **Billing and team management**: Maintains payment checkouts, pricing tiers, organization invitations, and team-specific configuration panels. Folders: `web/app/imports/ui/components/billing` and `web/app/imports/ui/components/teams`.
- **Recipes and installs**: Orchestrates workflow automation recipes, agent content creators, and recipe installation wizards. Folders: `enterprise/client/recipes`, `web/app/imports/ui/components/ai` and `web/app/imports/ui/components/recipes`.
- **Learning and courses**: Supports classroom activities, course curation, lesson plan builders, and academic integrations. Folders: `web/app/imports/ui/classroom`, `web/app/imports/ui/components/education`, `web/app/imports/ui/components/learn` and `web/app/imports/ui/lti`.
- **Administration and audit**: Provides management consoles for system updates, agent usage monitoring, audit logging, and developer tools. Folders: `web/app/imports/ui/components/audit`, `web/app/imports/ui/components/feedback` and `web/app/imports/ui/pages/admin`.
- **Library and presentation media**: Manages templates, media packages, slide decks, infographics, and content imports or exports. Folders: `web/app/imports/ui/components/chat-cards`, `web/app/imports/ui/components/library`, `web/app/imports/ui/components/presentations/sound` and `web/app/imports/ui/components/presentations/timed` and 2 more.

### Application server

Serves the main application, handles its backend methods, and provides its API. 11 components.

- **Enterprise integrations**: Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations. Folders: `enterprise/infra-agent`, `enterprise/live`, `enterprise/server/agent-policy` and `enterprise/server/canva` and 15 more.
- **Recipes and automation**: Workflows and webhooks to synchronize external platforms like GitHub and Slack directly with workspaces. Folders: `enterprise/recipes` and `enterprise/server/recipes`.
- **Agents and usage**: Orchestrates model providers, prompt bindings, custom agents, and assistant-driven board automation. Folders: `web/app/server/agent-reach`, `web/app/server/agents`, `web/app/server/ai-control/prompts` and `web/app/server/methods/ai`.
- **Learning and classrooms**: LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges. Folders: `web/app/imports/api/common/learn/library-courses`, `web/app/server/attestations`, `web/app/server/classroom` and `web/app/server/learn` and 1 more.
- **Infographics and diagrams**: Imports and compiles visual assets from sources like Mermaid, Excalidraw, and PowerPoint. Folders: `web/app/imports/api/common/infographics/kit`, `web/app/imports/api/common/mermaid`, `web/app/server/actions/infographics` and `web/app/server/diagram-import` and 1 more.
- **Shared core API**: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/draw-link` and `web/app/imports/api/common/library-decks` and 8 more.
- **Core server and methods**: Meteor server boot routines, core business logic methods, and primary server actions. Folders: `web/app/api`, `web/app/packages`, `web/app/server/account-data` and `web/app/server/account-review` and 61 more.
- **Authentication and identity**: Manages user credential verification, single sign-on federation, SCIM provisioning, and secure route gateways. Folders: `web/app/server/credentials`, `web/app/server/link-protection`, `web/app/server/lti` and `web/app/server/oauth` and 3 more.
- **Collaboration and projects**: Manages user projects, collaborative rooms, voice communication relays, and workspace export packages. Folders: `web/app/server/library`, `web/app/server/profile`, `web/app/server/projects` and `web/app/server/rooms` and 2 more.
- **Operations and metrics**: Handles telemetry dashboards, user action auditing, runtime usage limits, local installation updates, and database migrations. Folders: `web/app/server/audit`, `web/app/server/installs`, `web/app/server/instance` and `web/app/server/metering` and 3 more.
- **Developer tools**: Manages runtime execution, developer APIs, Model Context Protocol configurations, and secure cloud pairings. Folders: `web/app/server/cloud-connect`, `web/app/server/exec` and `web/app/server/mcp`.

### Workflow connectors

Provides integration points for linking the system to external automation platforms. 5 components.

- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Zapier library code**: Code in integrations/zapier/lib. Folders: `integrations/zapier/lib`.
- **Slatebox and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Searches**: Code in integrations/zapier/searches. Folders: `integrations/zapier/searches`.

### Terminal tools

Utilities that users can install and execute directly from their command line. 5 components.

- **Main slatebox CLI**: Core command-line utilities, setup wizards, agent settings adapters, and binary entrypoints for initializing and managing projects. Folders: `packages/create-slatebox`, `packages/slatebox/bin` and `packages/slatebox/src/ai`.
- **Updater**: Manages system updates, release feeds, commands, and host platform deployment script policies. Folders: `packages/slatebox/src/updater`.
- **Deployment targets**: Defines various deployment and orchestration targets such as Kubernetes, Docker, and Cloudflare. Folders: `packages/slatebox/src/targets`.
- **Deployment rendering**: Coordinates the rendering, composition, and Helm generation of templates and container settings. Folders: `packages/slatebox/src/render`.
- **Terminal interface**: Handles interactive UI elements, terminal commands, rich prompts, and QR code displays. Folders: `packages/slatebox/src/ui`.

## How the parts talk

- Application server → Real time sync manager: routes requests to (HTTPS)
- Application server → Database store: reads and writes (MongoDB)
- Workflow connectors → Application server: calls the API (HTTPS)
- User interface → Application server: calls methods and subscribes (DDP)
- Real time sync manager → Database store: reads and writes (MongoDB)
- Database setup tool → Database store: sets up (MongoDB)
- Agent connection server → Application server: calls the API (HTTPS)
- Agent connection server → Application server: uses (import)
- Request router → Application server: routes requests to (HTTPS)
- System administrators → Terminal tools: installs and upgrades (shell)
- External agents → Agent connection server: calls tools (MCP)
- Web users → Request router: works in the browser (HTTPS)

Main links between components:

- Administration and audit → Core canvas components
- Administration and audit → Shared client API
- Administration and audit → Shared core API
- Agents and usage → Authentication and identity
- Agents and usage → Core server and methods
- Agents and usage → Developer tools
- Agents and usage → Infographics and diagrams
- Agents and usage → Learning and classrooms
- Agents and usage → Operations and metrics
- Agents and usage → Shared client API
- Agents and usage → Shared core API
- Authentication and identity → Collaboration and projects

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
