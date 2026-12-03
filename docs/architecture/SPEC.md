# Slatebox architecture

This project builds the Slatebox system.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of f362231. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Users**: People who use it in the browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **Admins**: People who install and run it.

What it relies on outside itself:

- **Work tools**: These are Google Workspace, Slack and Linear.
- **Model providers**: These are Anthropic, OpenAI, Cohere and Google Gemini.
- **Video calls**: These are Daily and Zoom for video calls.
- **Stripe**: It handles charges and metering.
- **Other outside services**: These are AWS, Cloudflare, n8n, Zapier and GitHub.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Request router | It takes requests in and routes them. | caddy |
| [Browser app](https://app.slatebox.com/canvas/c4a1159282?ref=github-arch&utm_campaign=slatebox.slatebox) | It is what people use in the browser. | Meteor client |
| [App server](https://app.slatebox.com/canvas/376a4b7f2e?ref=github-arch&utm_campaign=slatebox.slatebox) | It serves the app, its methods and its API. | Meteor on Node |
| Live collaboration service | It provides real-time sync between people and agents. |   |
| MongoDB | It keeps the data. | mongo |
| Database startup job | It runs once at start-up and then exits. | mongo |
| Keycloak SSO | It provides company sign-in and is off until enabled. | Keycloak |
| [Automation connectors](https://app.slatebox.com/canvas/eb6e22081c?ref=github-arch&utm_campaign=slatebox.slatebox) | It provides connectors for automation tools. | n8n-nodes-slatebox, zapier-slatebox |
| [Command-line tools](https://app.slatebox.com/canvas/b6a1db0d4f?ref=github-arch&utm_campaign=slatebox.slatebox) | People install and run these command-line tools. | create-slatebox, slatebox |
| Outside agent server | It lets outside agents use it through MCP tools. | slatebox-mcp |

### Browser app

It is what people use in the browser. 9 components.

- **App Shell and Pages**: Provides the browser app entry points, routing, shared layout and the main pages a user opens. Folders: `web/app/client`, `web/app/imports/ui/common`, `web/app/imports/ui/components/personal` and `web/app/imports/ui/components/start` and 1 more.
- **Accounts and Teams**: Handles sign-in, profiles, phones and passkeys, plus creating and securing teams and organizations. Folders: `web/app/imports/ui/components/phones`, `web/app/imports/ui/components/profile`, `web/app/imports/ui/components/teams` and `web/app/imports/ui/passkeys` and 2 more.
- **Billing and Plans**: Shows balances, credits and charges and guides users through paying, managing plans and business billing. Folders: `web/app/imports/ui/components/billing`.
- **Components and AI Agents**: Contains the general UI component library plus AI assistants, agent presence and tasks, and voice interaction. Folders: `web/app/imports/ui/components/ai`, `web/app/imports/ui/components/presence` and `web/app/imports/ui/voice`.
- **Canvas and Editing**: Supplies the slate canvas and its editing tools, including nodes, shapes, style controls, projects and workshop features. Folders: `web/app/imports/ui/components/ideas`, `web/app/imports/ui/components/ink`, `web/app/imports/ui/components/node` and `web/app/imports/ui/components/projects` and 5 more.
- **Collaboration and Live**: Supports live collaboration through presentations, huddles, walkthroughs, feedback and enterprise live sessions. Folders: `enterprise/client/live`, `web/app/imports/ui/components/feedback`, `web/app/imports/ui/components/huddle` and `web/app/imports/ui/components/walkthroughs`.
- **Recipes and Library**: Lets users browse, install and review recipes and library templates and add them to their slates. Folders: `enterprise/client/recipes`, `web/app/imports/ui/components/library` and `web/app/imports/ui/components/recipes`.
- **Enterprise and Admin**: Covers enterprise integrations, branding and self-hosting, plus admin controls, AI administration, updates and audit tools. Folders: `enterprise/client/places`, `web/app/imports/ui/components/audit`, `web/app/imports/ui/components/brand` and `web/app/imports/ui/components/selfhost` and 1 more.
- **Shared API and Client**: Contains shared client-side API helpers, common data definitions and security and vendor-icon utilities used across the app. Folders: `web/app/imports/api/client`.

### App server

It serves the app, its methods and its API. 10 components.

- **Core Server and Methods**: Runs the main Meteor server, its actions, methods, and core app services. Folders: `web/app/api`, `web/app/server/actions`, `web/app/server/admin` and `web/app/server/agent-policy` and 30 more.
- **Shared API Code**: Provides shared API models, security views, and vendor icons used across the app. Folders: `web/app/imports/api/common/infographics/kit` and `web/app/imports/api/common/library-slates`.
- **AI Agents and Control**: Controls AI providers, agents, prompts, execution, and agent access to boards. Folders: `enterprise/server/agent-policy`, `web/app/server/agent-reach`, `web/app/server/agents` and `web/app/server/ai-control/prompts` and 3 more.
- **Diagrams and Architecture**: Imports, exports, and analyses diagrams and architecture for boards and presentations. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/mermaid` and `web/app/server/diagram-import`.
- **Accounts and Identity**: Handles sign-in, SSO, OAuth, provisioning, profiles, and team identity. Folders: `enterprise/team-addresses`, `web/app/server/cloud-connect`, `web/app/server/oauth` and `web/app/server/profile` and 4 more.
- **Boards Library and Content**: Manages projects, board libraries, shapes, onboarding, voting, feedback, and walkthroughs. Folders: `web/app/server/feedback`, `web/app/server/library`, `web/app/server/projects` and `web/app/server/shapes` and 3 more.
- **Live Voice and Metering**: Supports live collaboration, voice, transcription, and usage metering. Folders: `enterprise/live`, `enterprise/server/live`, `web/app/server/metering` and `web/app/server/voice`.
- **Recipes and Templates**: Defines reusable board recipes that render content from external tools and data. Folders: `enterprise/recipes`.
- **Enterprise Platform and Integrations**: Provides enterprise server features and connects external tools like Slack, GitHub, Google, and Linear. Folders: `enterprise/server/connect-hub`, `enterprise/server/connect`, `enterprise/server/evidence` and `enterprise/server/google` and 6 more.
- **Audit Security and Licensing**: Records audit trails, attestations, exports, link protection, and software licensing. Folders: `web/app/server/attestations`, `web/app/server/audit`, `web/app/server/licenses` and `web/app/server/link-protection` and 1 more.

### Automation connectors

It provides connectors for automation tools. 5 components.

- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Zapier library code**: Code in integrations/zapier/lib. Folders: `integrations/zapier/lib`.
- **Slatebox and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Searches**: Code in integrations/zapier/searches. Folders: `integrations/zapier/searches`.

### Command-line tools

People install and run these command-line tools. 7 components.

- **Core CLI Logic**: Handles the main slatebox command flow including setup, prompts, browser and cloud operations.
- **Updater**: Checks for updates and applies them using feeds, locks, policy and host scripts. Folders: `packages/slatebox/src/updater`.
- **Deployment Targets**: Defines where slatebox can deploy, including Docker, Kubernetes, Cloudflare and host targets. Folders: `packages/slatebox/src/targets`.
- **Config Rendering**: Generates deployment configuration such as Compose, Helm and Kubernetes manifests. Folders: `packages/slatebox/src/render`.
- **Terminal Interface**: Provides the interactive terminal experience including prompts, key handling and QR display. Folders: `packages/slatebox/src/ui`.
- **AI Settings Adapter**: Adapts AI settings for use by slatebox. Folders: `packages/slatebox/src/ai`.
- **Command Entry Points**: Provides the executable entry points for the slatebox and create-slatebox commands. Folders: `packages/create-slatebox` and `packages/slatebox/bin`.

## How the parts talk

- App server → Live collaboration service: routes requests to (HTTPS)
- App server → MongoDB: reads and writes (MongoDB)
- Automation connectors → App server: calls the API (HTTPS)
- Browser app → App server: calls methods and subscribes (DDP)
- Live collaboration service → MongoDB: reads and writes (MongoDB)
- Database startup job → MongoDB: sets up (MongoDB)
- Request router → App server: routes requests to (HTTPS)
- Admins → Command-line tools: installs and upgrades (shell)
- Outside agents → Outside agent server: calls tools (MCP)
- Users → Request router: works in the browser (HTTPS)

Main links between components:

- AI Agents and Control → Core Server and Methods
- AI Agents and Control → Live Voice and Metering
- AI Agents and Control → Shared API Code
- AI Agents and Control → Shared API and Client
- Accounts and Identity → AI Agents and Control
- Accounts and Identity → Audit Security and Licensing
- Accounts and Identity → Core Server and Methods
- Accounts and Identity → Live Voice and Metering
- Accounts and Identity → Shared API Code
- Accounts and Identity → Shared API and Client
- Accounts and Teams → App Shell and Pages
- Accounts and Teams → Billing and Plans

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Microsoft Azure, Datadog, GitLab, Groq, Hugging Face, Microsoft 365, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
