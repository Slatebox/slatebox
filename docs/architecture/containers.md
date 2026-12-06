<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/204abf792b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Administrators"]
  ga_bloi6wd4ll5s["Users"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_m7oufy5n25kc["Command line tools<br>[create-slatebox, slatebox]<br>7 components"]
    ga_wzafgueqy2b7["Extra integrations<br>[n8n-nodes-slatebox, zapier-slatebox]<br>6 components"]
  end
  ga_t5qgodsapgam["Outside services<br>5 on System context"]
  subgraph ga_yz3ig45h6su7["Slatebox"]
    ga_2bvxn4gkzayh["Real time sync"]
    ga_3xpww4fulkp3["Company sign in<br>[Keycloak]"]
    ga_7raef7lcg7iv["Main application server<br>[Meteor on Node]<br>10 components"]
    ga_grdjte5oa7ao["Request router<br>[caddy]"]
    ga_jhxn5tqfruyx["Main database<br>[mongo]<br>Collections"]
    ga_mylzce5ilnka["Slatebox service<br>[slatebox]"]
    ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>12 components"]
    ga_vajt3fksazws["Web service<br>[slatebox]"]
    ga_zpvpufbcnhai("Database setup<br>[mongo]")
  end
  ga_2bvxn4gkzayh -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_m7oufy5n25kc
  ga_7raef7lcg7iv -->|"routes requests to"| ga_2bvxn4gkzayh
  ga_7raef7lcg7iv -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_7raef7lcg7iv -->|"uses 5 outside services"| ga_t5qgodsapgam
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_grdjte5oa7ao
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"reads code [HTTPS]"| ga_t5qgodsapgam
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_zpvpufbcnhai -->|"sets up [MongoDB]"| ga_jhxn5tqfruyx
```

As of Slatebox/slatebox @ 655f45b.

Outside services: Work tools, Model providers, Video calls, Cloud services, Other services (each drawn on System context).

Not drawn: tooling, tests and build files; services seen only once; more links between these parts.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, broadcast by Consumer Financial Protection Bureau, group by Icons8, padlock by HideMaru, website by Selot Lo.

Caddy, MongoDB icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Request router** (caddy): Takes requests in and routes them.
- **Browser app** (Meteor client): What people use in the browser.
- **Main application server** (Meteor on Node): Serves the app, its methods and its API.
- **Real time sync**: Real-time sync between people and agents.
- **Slatebox service** (slatebox): The slatebox service.
- **Web service** (slatebox): The web service.
- **Main database** (mongo): Keeps the data.
- **Database setup** (mongo): Runs once at start-up and exits.
- **Company sign in** (Keycloak): Company sign-in, off until enabled.
- **Command line tools** (create-slatebox, slatebox): Command-line tools people install and run.
- **Extra integrations** (n8n-nodes-slatebox, zapier-slatebox): Smaller integration parts, shown together.

## Drill into

- [Browser app](components/browser-app.md): What people use in the browser.
- [Main application server](components/main-application-server.md): Serves the app, its methods and its API.
- [Command line tools](components/command-line-tools.md): Command-line tools people install and run.
- [Extra integrations](components/extra-integrations.md): Smaller integration parts, shown together.
