# Slatebox architecture

What Slatebox/slatebox builds.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of 655f45b. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Users**: People who use it in the browser.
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
| Slatebox service | The slatebox service. | slatebox |
| Web service | The web service. | slatebox |
| Main database | Keeps the data. | mongo |
| Database setup | Runs once at start-up and exits. | mongo |
| Company sign in | Company sign-in, off until enabled. | Keycloak |
| [Command line tools](https://app.slatebox.com/canvas/11580cb428?ref=github-arch&utm_campaign=slatebox.slatebox) | Command-line tools people install and run. | create-slatebox, slatebox |
| [Extra integrations](https://app.slatebox.com/canvas/f7b9375a11?ref=github-arch&utm_campaign=slatebox.slatebox) | Smaller integration parts, shown together. | n8n-nodes-slatebox, zapier-slatebox |

### Browser app

What people use in the browser. 12 components.

- **Boards and Canvas**: Editing tools and presentation views for drawing, styling and arranging nodes on boards. Folders: `web/app/imports/ui/components/brand`, `web/app/imports/ui/components/ink`, `web/app/imports/ui/components/node` and `web/app/imports/ui/components/shapes` and 3 more.
- **Learning and courses**: Course catalogues, course pages, builders and classroom tools for making and taking courses. Folders: `web/app/imports/ui/classroom`, `web/app/imports/ui/components/education` and `web/app/imports/ui/components/learn`.
- **Chat and collaboration**: Chat cards, presence, rooms, voting and other features for people working together in real time. Folders: `web/app/imports/api/common/chat-intents`, `web/app/imports/ui/components/chat-cards`, `web/app/imports/ui/components/feedback` and `web/app/imports/ui/components/huddle` and 5 more.
- **AI and Agents**: AI settings, agent starters and voice controls for starting and talking with AI agents. Folders: `web/app/imports/ui/components/ai`, `web/app/imports/ui/components/personal`, `web/app/imports/ui/components/start` and `web/app/imports/ui/voice`.
- **Accounts Teams and Billing**: Plans, payments, pricing and team and organisation management for businesses. Folders: `web/app/imports/ui/components/billing`, `web/app/imports/ui/components/selfhost` and `web/app/imports/ui/components/teams/connect`.
- **Accounts and Sign-in**: Profiles, passkeys, social and school sign-in, phones and security settings for accounts. Folders: `web/app/imports/ui/classes`, `web/app/imports/ui/components/phones`, `web/app/imports/ui/components/profile` and `web/app/imports/ui/components/teams/security` and 3 more.
- **Library and Projects**: A browsable library and project tools for saving, reviewing, importing and organising boards. Folders: `web/app/imports/ui/components/library` and `web/app/imports/ui/components/projects`.
- **Enterprise and Integrations**: Enterprise-only client screens, live listening, saved places and third-party integrations. Folders: `enterprise/client/live` and `enterprise/client/places`.
- **Recipes and installs**: Ready-made recipes and the wizard for installing and configuring them on a slate. Folders: `enterprise/client/recipes` and `web/app/imports/ui/components/recipes`.
- **Administration and Audit**: Admin pages for AI control, updates and audit logs to manage the whole service. Folders: `web/app/imports/ui/components/audit` and `web/app/imports/ui/pages/admin`.
- **App Shell and Pages**: Top-level routing, pages, shared layout and app state that hold the browser experience together. Folders: `web/app/client`, `web/app/imports/ui/common`, `web/app/imports/ui/delight` and `web/app/imports/ui/jotai` and 1 more.
- **Shared client API**: Common API definitions, client calls and reusable components shared across the app. Folders: `web/app/imports/api/client`.

### Main application server

Serves the app, its methods and its API. 10 components.

- **Accounts and sign-in**: Handles sign-in, single sign-on, OAuth and social login, LTI and SCIM provisioning, profiles, registration, and self-hosted setup. Folders: `web/app/server/installs`, `web/app/server/lti`, `web/app/server/oauth` and `web/app/server/profile` and 4 more.
- **AI agents and usage**: Controls AI agents, prompts, execution, MCP tools, and agent reach, including the enterprise agent policy and AI method settings. Folders: `web/app/server/agent-reach`, `web/app/server/agents`, `web/app/server/ai-control/prompts` and `web/app/server/exec` and 2 more.
- **Learning and classrooms**: Runs courses and the classroom, tracks roster and class codes, and issues credentials and attestations. Folders: `web/app/imports/api/common/learn/library-courses`, `web/app/server/attestations`, `web/app/server/classroom` and `web/app/server/credentials` and 2 more.
- **Visual boards and diagrams**: Builds library decks, slates and presentations and creates infographics, architecture diagrams, Mermaid charts, and imported diagram files. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/infographics/kit`, `web/app/imports/api/common/library-decks` and `web/app/imports/api/common/library-slates` and 4 more.
- **Rooms and projects**: Provides rooms, projects and team export for organizing collaborative work and its files. Folders: `web/app/imports/api/common/rooms`, `web/app/server/projects`, `web/app/server/rooms` and `web/app/server/team-export`.
- **Recipes and Automation**: Defines enterprise recipes and vendor integrations for GitHub, Slack, clouds, webhooks, and custom automation. Folders: `enterprise/recipes` and `enterprise/server/recipes`.
- **Enterprise Integrations**: Hosts enterprise server actions, Slack and Connect Hub connections, compliance evidence connectors, Kubernetes and cloud providers, team addresses, and cloud pairing. Folders: `enterprise/infra-agent`, `enterprise/server/agent-policy`, `enterprise/server/canva` and `enterprise/server/connect-hub` and 13 more.
- **Live rooms and voice**: Runs live enterprise sessions, Zoom and speech-to-text handling, and voice open, relay, and metering for meetings. Folders: `enterprise/live`, `enterprise/server/live` and `web/app/server/voice`.
- **Metering and audit**: Tracks usage and metering allowances, records the audit chain and events, and guards links against abuse. Folders: `web/app/server/audit`, `web/app/server/link-protection` and `web/app/server/metering`.
- **Core server and methods**: Contains the core Meteor server, its methods and actions, shared common code, migrations, mobile and update services, and instance information. Folders: `web/app/api`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/library-infographics` and `web/app/imports/api/common/markdown` and 44 more.

### Command line tools

Command-line tools people install and run. 7 components.

- **Project scaffolding**: Creates new Slatebox projects from the create-slatebox command. Folders: `packages/create-slatebox`.
- **Main slatebox CLI**: Runs the main slatebox command and handles setup, prompts, browsing and cloud operations. Folders: `packages/slatebox/bin`.
- **AI settings adapter**: Adapts Slatebox settings for use with AI agents. Folders: `packages/slatebox/src/ai`.
- **Updater**: Checks update feeds and installs updates safely under lock and policy controls. Folders: `packages/slatebox/src/updater`.
- **Deployment targets**: Defines how Slatebox deploys to Cloudflare, Docker, hosts and Kubernetes targets. Folders: `packages/slatebox/src/targets`.
- **Deployment rendering**: Renders Compose, container, Helm and Kubernetes configuration from Slatebox settings. Folders: `packages/slatebox/src/render`.
- **Terminal interface**: Provides interactive terminal prompts, key input, mode handling and QR display. Folders: `packages/slatebox/src/ui`.

### Extra integrations

Smaller integration parts, shown together. 6 components.

- **Slatebox MCP**: Code in packages/slatebox-mcp/src and packages/slatebox-mcp/src/client. Folders: `packages/slatebox-mcp/src/client`.
- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Zapier library code**: Code in integrations/zapier/lib and integrations/zapier/searches. Folders: `integrations/zapier/lib` and `integrations/zapier/searches`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Slatebox and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Exec**: Code in packages/slatebox-mcp/src/exec. Folders: `packages/slatebox-mcp/src/exec`.

## How the parts talk

- Main application server → Real time sync: routes requests to (HTTPS)
- Main application server → Main database: reads and writes (MongoDB)
- Browser app → Main application server: calls methods and subscribes (DDP)
- Real time sync → Main database: reads and writes (MongoDB)
- Database setup → Main database: sets up (MongoDB)
- Extra integrations → Main application server: calls the API (HTTPS)
- Request router → Main application server: routes requests to (HTTPS)
- Administrators → Command line tools: installs and upgrades (shell)
- Users → Request router: works in the browser (HTTPS)

Main links between components:

- AI agents and usage → Core server and methods
- AI agents and usage → Metering and audit
- AI agents and usage → Shared client API
- AI and Agents → App Shell and Pages
- AI and Agents → Core server and methods
- AI and Agents → Shared client API
- Accounts Teams and Billing → App Shell and Pages
- Accounts Teams and Billing → Core server and methods
- Accounts Teams and Billing → Learning and courses
- Accounts Teams and Billing → Shared client API
- Accounts and Sign-in → Accounts Teams and Billing
- Accounts and Sign-in → App Shell and Pages

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
