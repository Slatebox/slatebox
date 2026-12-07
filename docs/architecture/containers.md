<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox platform](README.md)

# Slatebox platform: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/204abf792b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System administrators"]
  ga_bloi6wd4ll5s["Web users"]
  ga_fq5strccolt5["External agents"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_fqdnwzaceawh[/"Agent connection server<br>[slatebox-mcp]"/]
    ga_kl7cqwgxwwzy["Workflow connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
    ga_m7oufy5n25kc["Terminal tools<br>[create-slatebox, slatebox]<br>5 components"]
  end
  ga_t5qgodsapgam["Outside services<br>5 on System context"]
  subgraph ga_yz3ig45h6su7["Slatebox platform"]
    ga_2bvxn4gkzayh["Real time sync manager"]
    ga_3xpww4fulkp3["Company sign in service<br>[Keycloak]"]
    ga_7raef7lcg7iv["Application server<br>[Meteor on Node]<br>11 components"]
    ga_grdjte5oa7ao["Request router<br>[caddy]"]
    ga_jhxn5tqfruyx["Database store<br>[mongo]<br>Collections"]
    ga_rhv4wnbz5f5f["User interface<br>[Meteor client]<br>9 components"]
    ga_zpvpufbcnhai("Database setup tool<br>[mongo]")
  end
  ga_2bvxn4gkzayh -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_m7oufy5n25kc
  ga_7raef7lcg7iv -->|"routes requests to"| ga_2bvxn4gkzayh
  ga_7raef7lcg7iv -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_7raef7lcg7iv -->|"uses 5 outside services"| ga_t5qgodsapgam
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_grdjte5oa7ao
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_fqdnwzaceawh
  ga_fqdnwzaceawh -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"reads code [HTTPS]"| ga_t5qgodsapgam
  ga_zpvpufbcnhai -->|"sets up [MongoDB]"| ga_jhxn5tqfruyx
```

As of Slatebox/slatebox @ df0c936.

Outside services: Productivity software, Artificial intelligence models, Video calling systems, Cloud infrastructure providers, Other third party services (each drawn on System context).

Not drawn: tooling, tests and build files; services seen only once; more links between these parts.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, group by Icons8, padlock by HideMaru, website by Selot Lo.

Caddy, MongoDB icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Request router** (caddy): Receives all incoming traffic and routes it to the proper locations.
- **User interface** (Meteor client): The application that people interact with inside their web browser.
- **Application server** (Meteor on Node): Serves the main application, handles its backend methods, and provides its API.
- **Real time sync manager**: Maintains real-time synchronization between active users and external agents.
- **Database store** (mongo): Acts as the database that stores and persists the system data.
- **Database setup tool** (mongo): Configures the database upon startup and then exits.
- **Company sign in service** (Keycloak): Provides optional single sign-on capabilities for companies, remaining disabled unless activated.
- **Workflow connectors** (n8n-nodes-slatebox, zapier-slatebox): Provides integration points for linking the system to external automation platforms.
- **Terminal tools** (create-slatebox, slatebox): Utilities that users can install and execute directly from their command line.
- **Agent connection server** (slatebox-mcp): Enables external agents to interact with the system using Model Context Protocol tools.

## Drill into

- [User interface](components/user-interface.md): The application that people interact with inside their web browser.
- [Application server](components/application-server.md): Serves the main application, handles its backend methods, and provides its API.
- [Workflow connectors](components/workflow-connectors.md): Provides integration points for linking the system to external automation platforms.
- [Terminal tools](components/terminal-tools.md): Utilities that users can install and execute directly from their command line.
