# Slatebox system architecture

This is the overall software system compiled from the Slatebox codebase.

This file is kept by the Living architecture recipe from Slatebox/slatebox as of fa5ca14. Edits people make on the architecture slates are kept on the next update.

## System context

Who uses it:

- **Users**: These are the people who interact with the system through their web browser.
- **External agents**: These are outside systems and tools that interact with Slatebox via an API or Model Context Protocol.
- **Administrators**: These are the individuals who install, configure, and maintain the system.

What it relies on outside itself:

- **Workplace tools**: These are business application integrations, such as Google Workspace, Slack, Linear, and Microsoft 365.
- **Agent model providers**: These are external intelligence services including Anthropic, OpenAI, Cohere, Google Gemini, and Meta.
- **Video call services**: These are external communication tools, such as Zoom and Daily.co.
- **Cloud infrastructure services**: These are external platforms that provide cloud hosting and security, including AWS, Cloudflare, and Microsoft Azure.
- **External services**: These are third-party services including payment processing, code hosting, and analytics from Stripe, n8n, Zapier, GitHub, and PostHog.

## Containers

The parts that run or ship, each on its own.

| Part | What it does | Technology |
| --- | --- | --- |
| Network proxy | This component receives incoming network requests and routes them to the correct services. | caddy |
| [Web application](https://app.slatebox.com/canvas/8fb5c81406?ref=github-arch&utm_campaign=slatebox.slatebox) | This is the user interface that runs inside the customer's web browser. | Meteor client |
| [Application server](https://app.slatebox.com/canvas/99be7c66e1?ref=github-arch&utm_campaign=slatebox.slatebox) | This component runs the core application logic and serves its actions and API. | Meteor on Node |
| Collaboration sync | This relay coordinates real-time synchronization between active users and connected agents. |   |
| Database | This data store houses and preserves the system's databases. | mongo |
| Database initializer | This task runs once when starting up to prepare the database before shutting down. | mongo |
| Single Sign-On service | This service handles secure corporate logins and remains inactive until manually configured. | Keycloak |
| [Automation connectors](https://app.slatebox.com/canvas/7a633ea682?ref=github-arch&utm_campaign=slatebox.slatebox) | These are integration modules built for connecting with third-party automation software. | n8n-nodes-slatebox, zapier-slatebox |
| [Command-Line tools](https://app.slatebox.com/canvas/11580cb428?ref=github-arch&utm_campaign=slatebox.slatebox) | These are terminal-based applications that users can install and execute. | create-slatebox, slatebox |
| Integration server | This server enables outside agents to interface with the system through Model Context Protocol tools. | slatebox-mcp |

### Web application

This is the user interface that runs inside the customer's web browser. 12 components.

- **App shell and pages**: Manages core page routing, common page layouts, user onboarding steps, and visual delight features. Folders: `web/app/client`, `web/app/imports/ui/common`, `web/app/imports/ui/components/personal` and `web/app/imports/ui/components/start` and 1 more.
- **Shared client API**: Provides generic shared APIs, client-side actions, and global state management atoms. Folders: `web/app/imports/api/client` and `web/app/imports/ui/jotai`.
- **Core canvas components**: Powers the interactive canvas elements, presentations, styling bars, board workshops, and drawing shapes. Folders: `web/app/imports/ui/components/ideas`, `web/app/imports/ui/components/ink`, `web/app/imports/ui/components/node` and `web/app/imports/ui/components/shapes` and 4 more.
- **Learning and courses**: Coordinates classroom integrations, courses catalog, lessons builder, and educational tools. Folders: `web/app/imports/ui/classes`, `web/app/imports/ui/classroom`, `web/app/imports/ui/components/education` and `web/app/imports/ui/components/learn`.
- **Billing and accounts**: Manages billing balances, pricing structures, payment flows, and user profiles. Folders: `web/app/imports/ui/components/billing` and `web/app/imports/ui/components/profile`.
- **Teams and security**: Handles organizational management, secure domains, single sign-on access, and enterprise server connections. Folders: `web/app/imports/ui/components/audit` and `web/app/imports/ui/components/teams`.
- **Enterprise and integrations**: Links standard and third-party integrations, compliance tools, vendor logos, and external authentication methods. Folders: `enterprise/client/places`, `web/app/imports/ui/lti` and `web/app/imports/ui/sso`.
- **Live huddle and voice**: Enables multi-user voice communication, active call rooms, presence status, and real-time collaboration prompts. Folders: `enterprise/client/live`, `web/app/imports/ui/components/huddle`, `web/app/imports/ui/components/phones` and `web/app/imports/ui/components/presence` and 2 more.
- **Recipes and installs**: Depatches connection plan recipes, installation wizards, and client workflow automation. Folders: `enterprise/client/recipes` and `web/app/imports/ui/components/recipes`.
- **Chat and collaboration**: Processes chat intents, interaction cards, and smart assistant configurations. Folders: `web/app/imports/api/common/chat-intents`, `web/app/imports/ui/components/ai` and `web/app/imports/ui/components/chat-cards`.
- **Library and templates**: Maintains shared assets, projects libraries, infographic exports, brand configurations, and walkthrough guides. Folders: `web/app/imports/ui/components/brand`, `web/app/imports/ui/components/feedback`, `web/app/imports/ui/components/library` and `web/app/imports/ui/components/projects` and 4 more.
- **Administration and audit**: Controls administrative consoles, agent limits, course building limits, and platform patches. Folders: `web/app/imports/ui/pages/admin`.

### Application server

This component runs the core application logic and serves its actions and API. 10 components.

- **Shared core API**: Provides key shared API structures, including document architectures, diagram specifications, and shared room utilities. Folders: `web/app/imports/api/common/architecture`, `web/app/imports/api/common/diagram-export`, `web/app/imports/api/common/library-decks` and `web/app/imports/api/common/library-infographics` and 6 more.
- **Core server and methods**: Powers the primary server execution model, backend migrations, registration actions, and project lifecycles. Folders: `web/app/api`, `web/app/server/actions`, `web/app/server/admin` and `web/app/server/agent-policy` and 43 more.
- **Agents and usage**: Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls. Folders: `web/app/server/agent-reach`, `web/app/server/agents`, `web/app/server/ai-control/prompts` and `web/app/server/mcp` and 1 more.
- **Infographics and visuals**: Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls. Folders: `web/app/imports/api/common/infographics/kit`, `web/app/server/diagram-import`, `web/app/server/infographics` and `web/app/server/library` and 1 more.
- **Enterprise integrations**: Implements secure high-availability integrations, custom connection hubs, provider connectors, and Kubernetes services. Folders: `enterprise/infra-agent`, `enterprise/server/agent-policy`, `enterprise/server/canva` and `enterprise/server/connect-hub` and 11 more.
- **Live rooms and voice**: Coordinates active workspace synchronization, meeting routes, live video tools, and speech-to-text transfers. Folders: `enterprise/live` and `enterprise/server/live`.
- **Recipes and automation**: Automates cloud resource synchronization, GitHub connections, custom triggers, and ledger actions. Folders: `enterprise/recipes` and `enterprise/server/recipes`.
- **Authentication and identity**: Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles. Folders: `web/app/server/attestations`, `web/app/server/cloud-connect`, `web/app/server/credentials` and `web/app/server/link-protection` and 6 more.
- **Learning and classrooms**: Supervises course journey builders, classroom student rosters, assignment scoring, and education portals. Folders: `enterprise/server/learn`, `web/app/imports/api/common/learn/library-courses`, `web/app/server/classroom` and `web/app/server/learn` and 2 more.
- **Metering and audit**: Audits key system event chains, keeps records of user activities, meters resource limits, and runs exports. Folders: `web/app/server/audit`, `web/app/server/metering` and `web/app/server/team-export`.

### Automation connectors

These are integration modules built for connecting with third-party automation software. 5 components.

- **Zapier and creates**: Code in integrations/zapier and integrations/zapier/creates. Folders: `integrations/zapier/creates`.
- **Triggers**: Code in integrations/zapier/triggers. Folders: `integrations/zapier/triggers`.
- **Zapier library code**: Code in integrations/zapier/lib. Folders: `integrations/zapier/lib`.
- **Slatebox and credentials**: Code in packages/n8n-nodes-slatebox/credentials and packages/n8n-nodes-slatebox/nodes/Slatebox and more. Folders: `packages/n8n-nodes-slatebox/credentials` and `packages/n8n-nodes-slatebox/nodes`.
- **Searches**: Code in integrations/zapier/searches. Folders: `integrations/zapier/searches`.

### Command-Line tools

These are terminal-based applications that users can install and execute. 5 components.

- **Main slatebox CLI**: Core command-line utilities, setup wizards, agent settings adapters, and binary entrypoints for initializing and managing projects. Folders: `packages/create-slatebox`, `packages/slatebox/bin` and `packages/slatebox/src/ai`.
- **Updater**: Manages system updates, release feeds, commands, and host platform deployment script policies. Folders: `packages/slatebox/src/updater`.
- **Deployment targets**: Defines various deployment and orchestration targets such as Kubernetes, Docker, and Cloudflare. Folders: `packages/slatebox/src/targets`.
- **Deployment rendering**: Coordinates the rendering, composition, and Helm generation of templates and container settings. Folders: `packages/slatebox/src/render`.
- **Terminal interface**: Handles interactive UI elements, terminal commands, rich prompts, and QR code displays. Folders: `packages/slatebox/src/ui`.

## How the parts talk

- Application server → Collaboration sync: routes requests to (HTTPS)
- Application server → Database: reads and writes (MongoDB)
- Automation connectors → Application server: calls the API (HTTPS)
- Web application → Application server: calls methods and subscribes (DDP)
- Collaboration sync → Database: reads and writes (MongoDB)
- Database initializer → Database: sets up (MongoDB)
- Integration server → Application server: calls the API (HTTPS)
- Network proxy → Application server: routes requests to (HTTPS)
- Administrators → Command-Line tools: installs and upgrades (shell)
- External agents → Integration server: calls tools (MCP)
- Users → Network proxy: works in the browser (HTTPS)

Main links between components:

- Administration and audit → App shell and pages
- Administration and audit → Shared client API
- Administration and audit → Shared core API
- Agents and usage → Core server and methods
- Agents and usage → Infographics and visuals
- Agents and usage → Metering and audit
- Agents and usage → Shared client API
- Agents and usage → Shared core API
- App shell and pages → Administration and audit
- App shell and pages → Billing and accounts
- App shell and pages → Chat and collaboration
- App shell and pages → Core canvas components

## Not drawn

- Not drawn: tooling, test support, build files and assets.
- Seen once and not drawn: Asana, Datadog, Google Cloud, GitLab, Groq, Hugging Face, Miro, Mistral, Neon, Noun Project, OpenRouter, PayPal and Vanta.
