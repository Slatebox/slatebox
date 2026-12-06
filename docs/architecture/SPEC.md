# Slatebox system architecture

The complete Slatebox product as a whole.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of 6bc8c65. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Browser users**: People who use it in the browser.
- **Outside programs**: Outside programs and tools that use it from elsewhere.
- **System operators**: People who install and run it.

What it relies on outside itself:

- **Work tools**: Provides Google Workspace, Slack, Linear and Microsoft 365.
- **AI services**: Provides models from Anthropic, OpenAI, Cohere, Google Gemini and Meta.
- **Video calls**: Provides Daily and Zoom for video calls.
- **Cloud services**: Provides AWS, Cloudflare and Microsoft Azure.
- **Other services**: Provides Stripe, n8n, Zapier, GitHub and PostHog.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Request router | Takes requests in and routes them to the right place. | caddy |
| [Browser app](https://app.slatebox.com/canvas/8fb5c81406?ref=github-arch&utm_campaign=slatebox.slatebox) | The part people use in their browser. | Meteor client |
| [Main app service](https://app.slatebox.com/canvas/99be7c66e1?ref=github-arch&utm_campaign=slatebox.slatebox) | Runs the main app and offers it to others. | Meteor on Node |
| Live sharing service | Keeps people and outside programs live and up to date together. |   |
| Slatebox service | Runs the Slatebox service. | slatebox |
| Web service | Runs the web service. | slatebox |
| Main data store | Keeps all of the data. | mongo |
| One-time data setup | Runs once when the system starts and then stops. | mongo |
| Company sign-in | Allows company sign-in when it is turned on. | Keycloak |
| [Terminal tools](https://app.slatebox.com/canvas/11580cb428?ref=github-arch&utm_campaign=slatebox.slatebox) | Tools people install and run on their own computers. | create-slatebox, slatebox |
| [Smaller extra parts](https://app.slatebox.com/canvas/f7b9375a11?ref=github-arch&utm_campaign=slatebox.slatebox) | Smaller extra parts grouped together. | slatebox-mcp |

### Browser app

The part people use in their browser. 10 components.

- **Shared client API**: Provides the browser entry point, routing, reusable layout and shared client and domain code used across the app. Folders: `web/app/client`, `web/app/imports/api/client`, `web/app/imports/ui/common` and `web/app/imports/ui/delight` and 1 more.
- **Canvas and boards**: Contains the main board and slate components for editing, styling, nodes, workshops, projects and drawing tools. Folders: `web/app/imports/ui/components/brand`, `web/app/imports/ui/components/ideas`, `web/app/imports/ui/components/ink` and `web/app/imports/ui/components/node` and 6 more.
- **Learning and courses**: Handles courses, checks, classroom posting and education entitlements for learners and teachers. Folders: `web/app/imports/ui/classes`, `web/app/imports/ui/classroom`, `web/app/imports/ui/components/learn` and `web/app/imports/ui/lti`.
- **Accounts Teams and Billing**: Manages sign-in, profiles, teams, security, plans, credits and paying for subscriptions. Folders: `web/app/imports/ui/components/billing`, `web/app/imports/ui/components/phones`, `web/app/imports/ui/components/profile` and `web/app/imports/ui/components/teams` and 3 more.
- **Chat and collaboration**: Supports AI conversation, chat cards and intents, and starting talks or interviews. Folders: `web/app/imports/api/common/chat-intents`, `web/app/imports/ui/components/ai`, `web/app/imports/ui/components/chat-cards` and `web/app/imports/ui/components/start`.
- **Library and Media**: Lets people browse, publish, review and export library boards, infographics, voice and walkthroughs. Folders: `web/app/imports/ui/components/library`, `web/app/imports/ui/components/personal`, `web/app/imports/ui/components/walkthroughs` and `web/app/imports/ui/voice`.
- **Presentations and Live Rooms**: Runs presentations, live listening, huddles, presence and room sessions for people presenting together. Folders: `enterprise/client/live`, `web/app/imports/ui/components/huddle`, `web/app/imports/ui/components/presence` and `web/app/imports/ui/components/rooms`.
- **Pages and Administration**: Holds top-level pages plus admin, audit, feedback and AI controls for running the service. Folders: `web/app/imports/ui/components/audit`, `web/app/imports/ui/components/feedback` and `web/app/imports/ui/pages`.
- **Enterprise and Integrations**: Provides enterprise client features, integrations, compliance tools, saved places and self-hosting moves. Folders: `enterprise/client/places` and `web/app/imports/ui/components/selfhost`.
- **Recipes and installs**: Lets people discover, install and configure recipes that automate and extend their slates. Folders: `enterprise/client/recipes` and `web/app/imports/ui/components/recipes`.

### Main app service

Runs the main app and offers it to others. 10 components.

- **Core server and methods**: Runs the main Meteor server, shared code, business actions and client methods for projects, profiles, mobile, updates and installs. Folders: `web/app/api`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/library-infographics` and `web/app/imports/api/common/microsoft-import` and 43 more.
- **AI agents and usage**: Controls AI agents, prompts, model bindings, agent reach, execution limits and MCP tools for agent services. Folders: `web/app/server/agent-reach`, `web/app/server/agents`, `web/app/server/ai-control/prompts` and `web/app/server/exec` and 2 more.
- **Learning and classrooms**: Provides courses and classroom services, course library content, certificates, attestations and verifiable credentials. Folders: `web/app/imports/api/common/learn/library-courses`, `web/app/server/attestations`, `web/app/server/classroom` and `web/app/server/credentials` and 1 more.
- **Visual boards and diagrams**: Builds diagrams, architecture views, infographics, Mermaid exports, presentations and library decks and slates. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/infographics/kit`, `web/app/imports/api/common/library-decks` and `web/app/imports/api/common/library-slates` and 5 more.
- **Live rooms and voice**: Handles real-time rooms, live enterprise sessions including Zoom and speech-to-text, and voice relay. Folders: `enterprise/live`, `enterprise/server/live`, `web/app/imports/api/common/rooms` and `web/app/server/rooms` and 1 more.
- **Accounts and access**: Manages sign-in and access through SSO, OAuth, social and LTI login, rosters, SCIM provisioning, team addresses and cloud pairing. Folders: `enterprise/team-addresses`, `web/app/server/cloud-connect`, `web/app/server/link-protection` and `web/app/server/lti` and 5 more.
- **Enterprise Integrations**: Provides the enterprise server platform with shared enterprise code, Connect Hub and Slack integration. Folders: `enterprise/server/agent-policy`, `enterprise/server/canva`, `enterprise/server/connect-hub` and `enterprise/server/connect` and 8 more.
- **Recipes and Automation**: Automates recipes that pull GitHub, Slack, cloud, sheet and architecture data into boards and other outputs. Folders: `enterprise/infra-agent`, `enterprise/recipes` and `enterprise/server/recipes`.
- **Metering Audit and Export**: Meters usage and allowances, records audit trails and compliance evidence, and exports and imports teams. Folders: `enterprise/server/evidence/connectors`, `web/app/server/audit`, `web/app/server/metering` and `web/app/server/team-export`.
- **Platform Operations and Hosting**: Runs platform operations including instance details, migrations, self-host setup, Kubernetes and cloud providers. Folders: `enterprise/server/infra/kubernetes`, `enterprise/server/infra/providers`, `web/app/server/instance` and `web/app/server/migrations` and 1 more.

### Terminal tools

Tools people install and run on their own computers. 7 components.

- **Main slatebox CLI**: Core Slatebox command-line interface for setup, cloud operations, and interactive answers. Folders: `packages/slatebox/bin`.
- **Updater**: Manages Slatebox updates through feeds, policies, locks, and host scripts. Folders: `packages/slatebox/src/updater`.
- **Deployment targets**: Exports and addresses deployment targets including Docker, Kubernetes, Cloudflare, and hosts. Folders: `packages/slatebox/src/targets`.
- **Deployment rendering**: Generates deployment files such as Compose, Helm, and Kubernetes manifests from settings. Folders: `packages/slatebox/src/render`.
- **Terminal interface**: Terminal user interface for prompts, key input, display modes, and QR codes. Folders: `packages/slatebox/src/ui`.
- **AI settings adapter**: Provides an adapter for configuring AI-related Slatebox settings. Folders: `packages/slatebox/src/ai`.
- **Project scaffolding**: Entry point for the create-slatebox scaffolding tool that starts a new project. Folders: `packages/create-slatebox`.

### Smaller extra parts

Smaller extra parts grouped together. 10 components.

- **Slatebox MCP server**: Provides the Slatebox MCP server, CLI, commands, course and app tools, and its API client. Folders: `packages/slatebox-mcp/src/client`.
- **Local script execution**: Runs local scripts and returns their execution results for MCP tools. Folders: `packages/slatebox-mcp/src/exec`.
- **Zapier creates**: Defines Zapier actions to create slates, board cards, comments, notes, presentations, and agent tasks. Folders: `integrations/zapier/creates`.
- **Zapier triggers**: Defines Zapier triggers for new slates, board cards and comments, and finished agent or recipe runs. Folders: `integrations/zapier/triggers`.
- **Zapier searches**: Defines Zapier searches to find a Slatebox slate or project. Folders: `integrations/zapier/searches`.
- **Zapier shared library**: Provides Zapier authentication, app registration, API access, signing, fields, and sample shaping shared by the integration. Folders: `integrations/zapier/lib`.
- **n8n workflow nodes**: Provides the n8n action and trigger nodes for Slatebox and its API credentials. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Enterprise integrations**: Provides the enterprise integrations page and its overview data for listing Slatebox integrations. Folders: `w/enterprise`.
- **Social sign-in**: Provides the social sign-in API handler and the social sign-in UI component. Folders: `w/web/app/imports/api` and `w/web/app/imports/ui/social`.
- **Web app interface**: Provides Slatebox web routes, the schools page, and slate sharing components. Folders: `w/web/app/imports/ui/components` and `w/web/app/imports/ui/pages`.

## How the parts talk

- Main app service → Live sharing service: routes requests to (HTTPS)
- Main app service → Main data store: reads and writes (MongoDB)
- Browser app → Main app service: calls methods and subscribes (DDP)
- Live sharing service → Main data store: reads and writes (MongoDB)
- One-time data setup → Main data store: sets up (MongoDB)
- Smaller extra parts → Main app service: calls the API (HTTPS)
- Request router → Main app service: routes requests to (HTTPS)
- System operators → Terminal tools: installs and upgrades (shell)
- Outside programs → Smaller extra parts: calls tools (MCP)
- Browser users → Request router: works in the browser (HTTPS)

Main links between components:

- AI agents and usage → Core server and methods
- AI agents and usage → Metering Audit and Export
- AI agents and usage → Shared client API
- Accounts Teams and Billing → Canvas and boards
- Accounts Teams and Billing → Core server and methods
- Accounts Teams and Billing → Learning and courses
- Accounts Teams and Billing → Shared client API
- Accounts and access → AI agents and usage
- Accounts and access → Core server and methods
- Accounts and access → Metering Audit and Export
- Accounts and access → Shared client API
- Canvas and boards → Accounts Teams and Billing

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
