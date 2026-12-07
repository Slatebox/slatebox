<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/204abf792b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_bloi6wd4ll5s["Users"]
  ga_fq5strccolt5["Outside agents"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_fqdnwzaceawh[/"MCP server<br>[slatebox-mcp]"/]
    ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
    ga_m7oufy5n25kc["Command line tools<br>[create-slatebox, slatebox]<br>5 components"]
  end
  ga_t5qgodsapgam["Outside services<br>5 on System context"]
  subgraph ga_yz3ig45h6su7["Slatebox"]
    ga_2bvxn4gkzayh["Real time sync"]
    ga_3xpww4fulkp3["Company sign in<br>[Keycloak]"]
    ga_7raef7lcg7iv["Main application server<br>[Meteor on Node]<br>12 components"]
    ga_grdjte5oa7ao["Request router<br>[caddy]"]
    ga_jhxn5tqfruyx["Main database<br>[mongo]<br>Collections"]
    ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>12 components"]
    ga_zpvpufbcnhai("Database setup<br>[mongo]")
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

As of Slatebox/slatebox @ 9a65bfb.

Drawn from the code's structure alone: the agent could not answer this time.

Outside services: Work tools, Model providers, Video calls, Cloud services, Other services (each drawn on System context).

Not drawn: tooling, tests and build files; services seen only once; more links between these parts.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, group by Icons8, padlock by HideMaru, website by Selot Lo.

Caddy, MongoDB icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Request router** (caddy): Takes requests in and routes them.
- **Browser app** (Meteor client): What people use in the browser.
- **Main application server** (Meteor on Node): Serves the app, its methods and its API.
- **Real time sync**: Real-time sync between people and agents.
- **Main database** (mongo): Keeps the data.
- **Database setup** (mongo): Runs once at start-up and exits.
- **Company sign in** (Keycloak): Company sign-in, off until enabled.
- **Automation connectors** (n8n-nodes-slatebox, zapier-slatebox): Connectors for automation tools.
- **Command line tools** (create-slatebox, slatebox): Command-line tools people install and run.
- **MCP server** (slatebox-mcp): Lets outside agents use it through MCP tools.

## Drill into

- [Browser app](components/browser-app.md): What people use in the browser.
- [Main application server](components/main-application-server.md): Serves the app, its methods and its API.
- [Automation connectors](components/automation-connectors.md): Connectors for automation tools.
- [Command line tools](components/command-line-tools.md): Command-line tools people install and run.
