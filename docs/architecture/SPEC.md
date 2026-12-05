# Slatebox architecture

This is the Slatebox system itself.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of ebae3e1. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Everyday Users**: They use Slatebox in their browser.
- **Outside agents**: Agents and tools that use it through MCP or its API.
- **System Administrators**: They install and run Slatebox.

What it relies on outside itself:

- **Work Tools**: It includes Google Workspace, Slack and Linear.
- **Model Providers**: It includes Anthropic, OpenAI, Cohere and Google Gemini.
- **Video Call Services**: It includes Daily and Zoom for video calls.
- **Cloud services**: AWS, Cloudflare and Microsoft Azure.
- **Other Outside Services**: It includes AWS, Cloudflare, n8n, Zapier, PostHog and GitHub.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Request Router | It takes requests in and routes them. | caddy |
| Request Router | It takes requests in and routes them. | caddy |
| [Browser Application](https://app.slatebox.com/canvas/c4a1159282?ref=github-arch&utm_campaign=slatebox.slatebox) | It is what people use in the browser. | Meteor client |
| [Application Server](https://app.slatebox.com/canvas/376a4b7f2e?ref=github-arch&utm_campaign=slatebox.slatebox) | It serves the app, its methods and its API. | Meteor on Node |
| Live Collaboration Service | It handles real-time sync between people and agents. |   |
| Slatebox Service | It is the Slatebox service. | slatebox |
| Web Service | It is the web service. | slatebox |
| Main Database | It keeps the data. | mongo |
| Database Setup Job | It runs once at start-up and then exits. | mongo |
| Company Sign In | It provides company sign-in and is off until enabled. | Keycloak |
| [Command Line Tools](https://app.slatebox.com/canvas/b6a1db0d4f?ref=github-arch&utm_campaign=slatebox.slatebox) | They are tools people install and run from the command line. | create-slatebox, slatebox |
| [Smaller Code Parts](https://app.slatebox.com/canvas/0be112d473?ref=github-arch&utm_campaign=slatebox.slatebox) | These are smaller parts of the code shown together. | slatebox-mcp |

### Browser Application

It is what people use in the browser. 10 components.

- **App Shell and Pages**: Browser entry points, routing, shared layout and the main page screens users move between. Folders: `web/app/client`, `web/app/imports/ui/classes`, `web/app/imports/ui/classroom` and `web/app/imports/ui/common` and 3 more.
- **Shared API and Client**: Common data models and client-side API helpers shared by accounts, boards, billing and integrations. Folders: `web/app/imports/api/client` and `web/app/imports/api/common/chat-intents`.
- **Accounts and Teams**: Profile settings, organizations and teams, and sign-in through passkeys, SSO, social accounts and phone pairing. Folders: `web/app/imports/ui/components/phones`, `web/app/imports/ui/components/profile`, `web/app/imports/ui/components/teams` and `web/app/imports/ui/passkeys` and 2 more.
- **Billing and Plans**: Credits and balances, checkout and payment panes, and pro and business pricing and plan catalogues. Folders: `web/app/imports/ui/components/billing`.
- **Admin and Control**: Site administration, activity audit, AI controls and agent allowances, and product update notices. Folders: `web/app/imports/ui/components/audit` and `web/app/imports/ui/pages/admin`.
- **Canvas and Boards**: Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards. Folders: `web/app/imports/ui/components/chat-cards`, `web/app/imports/ui/components/ideas`, `web/app/imports/ui/components/ink` and `web/app/imports/ui/components/learn` and 9 more.
- **Collaboration and Live**: Presentations, live listening and voice sessions, real-time presence and huddles, walkthroughs, starting live talks and feedback. Folders: `enterprise/client/live`, `web/app/imports/ui/components/feedback`, `web/app/imports/ui/components/huddle` and `web/app/imports/ui/components/presence` and 3 more.
- **AI Agents and Integrations**: AI panels, enterprise agent policies, third-party integrations, imported places and self-hosted move-to-cloud tools. Folders: `enterprise/client/places`, `web/app/imports/ui/components/ai` and `web/app/imports/ui/components/selfhost`.
- **Recipes and Library**: Recipe catalog and install wizards plus the library of boards and templates to browse, publish and add to a slate. Folders: `enterprise/client/recipes`, `web/app/imports/ui/components/library` and `web/app/imports/ui/components/recipes`.
- **Brand and Infographics**: Workspace brand kits and generated infographics with selectable looks, variants and export cards. Folders: `web/app/imports/ui/components/brand`.

### Application Server

It serves the app, its methods and its API. 11 components.

- **Core Server and Methods**: Runs the main Meteor server with core methods, actions and shared server utilities for boards, projects and everyday app features. Folders: `web/app/api`, `web/app/server/admin`, `web/app/server/agent-policy` and `web/app/server/bootstrap` and 43 more.
- **Accounts and Identity**: Handles user accounts, sign-in, single sign-on, OAuth, social login, profiles and team address provisioning. Folders: `enterprise/team-addresses`, `web/app/server/installs`, `web/app/server/oauth` and `web/app/server/profile` and 3 more.
- **AI Agents and Control**: Provides AI agents, prompts, execution controls, MCP tool access and enterprise agent policies. Folders: `enterprise/server/agent-policy`, `web/app/server/agent-reach`, `web/app/server/agents` and `web/app/server/ai-control/prompts` and 3 more.
- **Usage and Voice**: Tracks usage and allowances and supports voice metering, relay and walkthrough transcription. Folders: `web/app/server/metering`, `web/app/server/voice` and `web/app/server/walkthroughs`.
- **Diagrams and Architecture**: Imports diagrams and creates, renders and exports infographics, Mermaid diagrams and presentation visuals. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/infographics/kit`, `web/app/imports/api/common/mermaid` and `web/app/server/actions/infographics` and 2 more.
- **Shared API Code**: Provides shared common code and library slate definitions used across the app. Folders: `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/learn/library-courses`, `web/app/imports/api/common/library-slates` and `web/app/imports/api/common/microsoft-import` and 1 more.
- **Live Voice and Metering**: Supports enterprise live collaboration sessions, Zoom integration, speech transcription and synced cards. Folders: `enterprise/live`, `enterprise/server/live` and `enterprise/server/synced-cards`.
- **Enterprise Integrations**: Connects enterprise servers to external clouds, hubs, evidence providers and Slack. Folders: `enterprise/infra-agent`, `enterprise/server/canva`, `enterprise/server/connect-hub` and `enterprise/server/connect` and 10 more.
- **Recipes Engine**: Runs the server-side recipe engine, vendor connections and webhook handling that generate boards from external sources. Folders: `enterprise/recipes/_shared`, `enterprise/recipes/custom`, `enterprise/recipes/webhook-render` and `enterprise/server/recipes`.
- **Recipes and Templates**: Contains individual integration recipes that sync and render boards from GitHub, Slack, Google, Linear and architecture sources. Folders: `enterprise/recipes/_github-code`, `enterprise/recipes/_linear`, `enterprise/recipes/_slack-ledger` and `enterprise/recipes/github-architecture` and 14 more.
- **Platform Security and Admin**: Covers platform administration, auditing, attestations, link protection, self-hosting, mobile links, updates and team export. Folders: `web/app/server/attestations`, `web/app/server/audit`, `web/app/server/instance` and `web/app/server/link-protection` and 4 more.

### Command Line Tools

They are tools people install and run from the command line. 7 components.

- **Core CLI Logic**: Handles the main command-line logic for parsing arguments, cloud and browser operations, and interactive setup prompts. Folders: `packages/slatebox/bin`.
- **Project Scaffolding**: Provides the create-slatebox command that generates a new Slatebox project. Folders: `packages/create-slatebox`.
- **AI Settings Adapter**: Contains the adapter that translates AI settings for the command-line tools. Folders: `packages/slatebox/src/ai`.
- **Updater**: Checks for updates and applies them using feeds, locking, and host-specific update scripts. Folders: `packages/slatebox/src/updater`.
- **Deployment Targets**: Defines deployment targets such as Docker, Kubernetes, Cloudflare, and host addresses. Folders: `packages/slatebox/src/targets`.
- **Config Rendering**: Renders configuration outputs such as Docker Compose, containers, Helm, and Kubernetes manifests. Folders: `packages/slatebox/src/render`.
- **Terminal Interface**: Provides the interactive terminal experience including prompts, key handling, QR codes, and display modes. Folders: `packages/slatebox/src/ui`.

### Smaller Code Parts

These are smaller parts of the code shown together. 7 components.

- **Slatebox MCP**: Code in packages/slatebox-mcp/src and packages/slatebox-mcp/src/client. Folders: `packages/slatebox-mcp/src/client`.
- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Zapier library code**: Code in integrations/zapier/lib and integrations/zapier/searches. Folders: `integrations/zapier/lib` and `integrations/zapier/searches`.
- **Interface and enterprise**: Code in w/enterprise and w/web/app/imports/api/common and more. Folders: `w`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Nodes and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Exec**: Code in packages/slatebox-mcp/src/exec. Folders: `packages/slatebox-mcp/src/exec`.

## How the parts talk

- Application Server → Live Collaboration Service: routes requests to (HTTPS)
- Application Server → Main Database: reads and writes (MongoDB)
- Browser Application → Application Server: calls methods and subscribes (DDP)
- Live Collaboration Service → Main Database: reads and writes (MongoDB)
- Database Setup Job → Main Database: sets up (MongoDB)
- Smaller Code Parts → Application Server: calls the API (HTTPS)
- Request Router → Application Server: routes pages and methods (HTTPS)
- Request Router → Application Server: routes requests to (HTTPS)
- System Administrators → Command Line Tools: installs and upgrades (shell)
- Outside agents → Smaller Code Parts: calls tools (MCP)
- Everyday Users → Request Router: works in the browser (HTTPS)

Main links between components:

- AI Agents and Control → Core Server and Methods
- AI Agents and Control → Shared API Code
- AI Agents and Control → Shared API and Client
- AI Agents and Control → Usage and Voice
- AI Agents and Integrations → App Shell and Pages
- AI Agents and Integrations → Canvas and Boards
- AI Agents and Integrations → Recipes and Library
- AI Agents and Integrations → Shared API Code
- AI Agents and Integrations → Shared API and Client
- Accounts and Identity → AI Agents and Control
- Accounts and Identity → Core Server and Methods
- Accounts and Identity → Platform Security and Admin

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
