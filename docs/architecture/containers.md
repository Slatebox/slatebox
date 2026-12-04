<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox](README.md)

# Slatebox: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/04a0a3993e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["Admins"]
  ga_bloi6wd4ll5s["Users"]
  ga_fq5strccolt5["Outside agents"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_fqdnwzaceawh["Outside agent server<br>[slatebox-mcp]"]
    ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components ›"]
    ga_m7oufy5n25kc["Command-line tools<br>[create-slatebox, slatebox]<br>7 components ›"]
  end
  ga_mylzce5ilnka["Slatebox Service<br>[slatebox]"]
  ga_t5qgodsapgam["Outside services<br>5 on System context ›"]
  ga_vajt3fksazws["Web Service<br>[slatebox]"]
  ga_wzafgueqy2b7[/"Smaller Code Parts<br>[slatebox-mcp]<br>7 components ›"/]
  subgraph ga_yz3ig45h6su7["Slatebox"]
    ga_2bvxn4gkzayh["Live collaboration service"]
    ga_3xpww4fulkp3["Keycloak SSO<br>[Keycloak]"]
    ga_7raef7lcg7iv["App server<br>[Meteor on Node]<br>10 components ›"]
    ga_grdjte5oa7ao["Request router<br>[caddy]"]
    ga_jhxn5tqfruyx["MongoDB<br>[mongo]<br>Collections ›"]
    ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>9 components ›"]
    ga_zpvpufbcnhai["Database startup job<br>[mongo]"]
  end
  sb-stage-1-highlight[" "]
  sb-stage-12-tape[" "]
  sb-stage-13-bubble["Command-line tools"]
  subgraph sb-stage-14-headline["Icons from Noun Project (public domain): Cloud…"]
    sb-stage-19-tape[" "]
  end
  sb-stage-15-brace[" "]
  subgraph sb-stage-16-polaroid[" "]
    sb-stage-17-image[" "]
    sb-stage-18-label["Request router"]
  end
  sb-stage-2-kicker["8 ideas · 38 notes"]
  subgraph sb-stage-20-polaroid[" "]
    sb-stage-21-image[" "]
    sb-stage-22-label[" "]
  end
  sb-stage-23-tape[" "]
  sb-stage-24-cta["Open the slate  →"]
  sb-stage-25-kicker["THE WHOLE PAGE"]
  sb-stage-26-caption["Sketching this slate: 8 bubbles."]
  sb-stage-27-kicker["P. 1 —"]
  sb-stage-28-kicker["P. 2 —"]
  sb-stage-29-kicker["P. 3 — ADMINS"]
  sb-stage-3-title["Containers — Slatebox"]
  sb-stage-30-caption["Circle this: Admins."]
  sb-stage-31-kicker["P. 4 — ICONS FROM NOUN PROJECT"]
  sb-stage-32-caption["Jotted down: Icons from Noun Project (public."]
  sb-stage-33-kicker["P. 5 —"]
  sb-stage-34-kicker["P. 6 — REQUEST ROUTER"]
  sb-stage-35-caption["Jotted down: Request router."]
  sb-stage-36-kicker["YOUR TURN"]
  sb-stage-37-caption["Every doodle here is a note you can move."]
  sb-stage-4-brace[" "]
  subgraph sb-stage-5-polaroid[" "]
    sb-stage-6-image[" "]
    sb-stage-7-label[" "]
  end
  sb-stage-8-tape[" "]
  subgraph sb-stage-9-polaroid[" "]
    sb-stage-10-image[" "]
    sb-stage-11-label["Outside agents"]
  end
  ga_2bvxn4gkzayh -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_m7oufy5n25kc
  ga_7raef7lcg7iv -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_7raef7lcg7iv -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_7raef7lcg7iv -->|"uses 5 outside services"| ga_t5qgodsapgam
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_grdjte5oa7ao
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_wzafgueqy2b7
  ga_grdjte5oa7ao -->|"routes pages and methods [HTTPS]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"syncs work items [HTTPS]"| ga_t5qgodsapgam
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_zpvpufbcnhai -->|"sets up"| ga_jhxn5tqfruyx

  ga_mylzce5ilnka ~~~ ga_vajt3fksazws ~~~ sb-stage-1-highlight ~~~ sb-stage-12-tape
  sb-stage-13-bubble ~~~ sb-stage-15-brace ~~~ sb-stage-2-kicker ~~~ sb-stage-23-tape
  sb-stage-24-cta ~~~ sb-stage-25-kicker ~~~ sb-stage-26-caption ~~~ sb-stage-27-kicker
  sb-stage-28-kicker ~~~ sb-stage-29-kicker ~~~ sb-stage-3-title ~~~ sb-stage-30-caption
  sb-stage-31-kicker ~~~ sb-stage-32-caption ~~~ sb-stage-33-kicker ~~~ sb-stage-34-kicker
  sb-stage-35-caption ~~~ sb-stage-36-kicker ~~~ sb-stage-37-caption ~~~ sb-stage-4-brace
```

## Parts

- **Request Router** (caddy): It takes requests in and routes them.
- **Request Router** (caddy): It takes requests in and routes them.
- **Browser Application** (Meteor client): It is what people use in the browser.
- **Application Server** (Meteor on Node): It serves the app, its methods and its API.
- **Live Collaboration Service**: It handles real-time sync between people and agents.
- **Slatebox Service** (slatebox): It is the Slatebox service.
- **Web Service** (slatebox): It is the web service.
- **Main Database** (mongo): It keeps the data.
- **Database Setup Job** (mongo): It runs once at start-up and then exits.
- **Company Sign In** (Keycloak): It provides company sign-in and is off until enabled.
- **Command Line Tools** (create-slatebox, slatebox): They are tools people install and run from the command line.
- **Smaller Code Parts** (slatebox-mcp): These are smaller parts of the code shown together.

## Drill into

- [Browser Application](components/browser-application.md): It is what people use in the browser.
- [Application Server](components/application-server.md): It serves the app, its methods and its API.
- [Command Line Tools](components/command-line-tools.md): They are tools people install and run from the command line.
- [Smaller Code Parts](components/smaller-code-parts.md): These are smaller parts of the code shown together.
