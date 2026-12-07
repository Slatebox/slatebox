<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox system](README.md)

# Slatebox system: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/204abf792b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_bloi6wd4ll5s["Users"]
  ga_fq5strccolt5["External agents"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_fqdnwzaceawh[/"Integration server<br>[slatebox-mcp]"/]
    ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
    ga_m7oufy5n25kc["Command-Line tools<br>[create-slatebox, slatebox]<br>5 components"]
  end
  ga_t5qgodsapgam["Outside services<br>5 on System context"]
  subgraph ga_yz3ig45h6su7["Slatebox system"]
    ga_2bvxn4gkzayh["Collaboration sync"]
    ga_3xpww4fulkp3["Single Sign-On service<br>[Keycloak]"]
    ga_7raef7lcg7iv["Application server<br>[Meteor on Node]<br>10 components"]
    ga_grdjte5oa7ao["Network proxy<br>[caddy]"]
    ga_jhxn5tqfruyx["Database<br>[mongo]<br>Collections"]
    ga_rhv4wnbz5f5f["Web application<br>[Meteor client]<br>12 components"]
    ga_zpvpufbcnhai("Database initializer<br>[mongo]")
  end
  ga_2bvxn4gkzayh -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_m7oufy5n25kc
  ga_7raef7lcg7iv -->|"routes requests to"| ga_2bvxn4gkzayh
  ga_7raef7lcg7iv -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_7raef7lcg7iv -->|"uses 5 outside services"| ga_t5qgodsapgam
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_grdjte5oa7ao
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_fqdnwzaceawh
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_7raef7lcg7iv
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"reads code [HTTPS]"| ga_t5qgodsapgam
  ga_zpvpufbcnhai -->|"sets up [MongoDB]"| ga_jhxn5tqfruyx
```

As of Slatebox/slatebox @ 6f5105c.

Outside services: Workplace tools, Agent model providers, Video call services, Cloud infrastructure services, External services (each drawn on System context).

Not drawn: tooling, tests and build files; services seen only once; more links between these parts.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, group by Icons8, padlock by HideMaru, website by Selot Lo.

Caddy, MongoDB icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Network proxy** (caddy): This component receives incoming network requests and routes them to the correct services.
- **Web application** (Meteor client): This is the user interface that runs inside the customer's web browser.
- **Application server** (Meteor on Node): This component runs the core application logic and serves its actions and API.
- **Collaboration sync**: This relay coordinates real-time synchronization between active users and connected agents.
- **Database** (mongo): This data store houses and preserves the system's databases.
- **Database initializer** (mongo): This task runs once when starting up to prepare the database before shutting down.
- **Single Sign-On service** (Keycloak): This service handles secure corporate logins and remains inactive until manually configured.
- **Automation connectors** (n8n-nodes-slatebox, zapier-slatebox): These are integration modules built for connecting with third-party automation software.
- **Command-Line tools** (create-slatebox, slatebox): These are terminal-based applications that users can install and execute.
- **Integration server** (slatebox-mcp): This server enables outside agents to interface with the system through Model Context Protocol tools.

## Drill into

- [Web application](components/web-application.md): This is the user interface that runs inside the customer's web browser.
- [Application server](components/application-server.md): This component runs the core application logic and serves its actions and API.
- [Automation connectors](components/automation-connectors.md): These are integration modules built for connecting with third-party automation software.
- [Command-Line tools](components/command-line-tools.md): These are terminal-based applications that users can install and execute.
