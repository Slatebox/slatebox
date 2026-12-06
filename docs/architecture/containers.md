<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Slatebox system](README.md)

# Slatebox system: containers

The parts that run or ship, each on its own.

[Open the live slate](https://app.slatebox.com/canvas/204abf792b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_346fqiazr2tn["System operators"]
  ga_bloi6wd4ll5s["Browser users"]
  ga_fq5strccolt5["Outside programs"]
  subgraph ga_htrbpsfwbblc["Shipped to developers"]
    ga_m7oufy5n25kc["Terminal tools<br>[create-slatebox, slatebox]<br>7 components ›"]
    ga_wzafgueqy2b7[/"Smaller extra parts<br>[slatebox-mcp]<br>10 components ›"/]
  end
  ga_t5qgodsapgam["Outside services<br>5 on System context ›"]
  subgraph ga_yz3ig45h6su7["Slatebox system"]
    ga_2bvxn4gkzayh["Live sharing service"]
    ga_3xpww4fulkp3["Company sign-in<br>[Keycloak]"]
    subgraph ga_7raef7lcg7iv["Main app service<br>[Meteor on Node]<br>10 components ›"]
      ga_rqmix2cuznig["ga_rqmix2cuznig"]
    end
    ga_grdjte5oa7ao["Request router<br>[caddy]"]
    ga_jhxn5tqfruyx["Main data store<br>[mongo]<br>Collections ›"]
    ga_mylzce5ilnka["Slatebox service<br>[slatebox]"]
    ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>10 components ›"]
    ga_vajt3fksazws["Web service<br>[slatebox]"]
    ga_zpvpufbcnhai("One-time data setup<br>[mongo]")
  end
  ga_2bvxn4gkzayh -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_346fqiazr2tn -->|"installs and upgrades [shell]"| ga_m7oufy5n25kc
  ga_7raef7lcg7iv -->|"routes requests to"| ga_2bvxn4gkzayh
  ga_7raef7lcg7iv -->|"reads and writes [MongoDB]"| ga_jhxn5tqfruyx
  ga_7raef7lcg7iv -->|"uses 5 outside services"| ga_t5qgodsapgam
  ga_bloi6wd4ll5s -->|"works in the browser [HTTPS]"| ga_grdjte5oa7ao
  ga_fq5strccolt5 -->|"calls tools [MCP]"| ga_wzafgueqy2b7
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_rhv4wnbz5f5f -->|"reads code [HTTPS]"| ga_t5qgodsapgam
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_7raef7lcg7iv
  ga_zpvpufbcnhai -->|"sets up [MongoDB]"| ga_jhxn5tqfruyx
```

## Parts

- **Request router** (caddy): Takes requests in and routes them to the right place.
- **Browser app** (Meteor client): The part people use in their browser.
- **Main app service** (Meteor on Node): Runs the main app and offers it to others.
- **Live sharing service**: Keeps people and outside programs live and up to date together.
- **Slatebox service** (slatebox): Runs the Slatebox service.
- **Web service** (slatebox): Runs the web service.
- **Main data store** (mongo): Keeps all of the data.
- **One-time data setup** (mongo): Runs once when the system starts and then stops.
- **Company sign-in** (Keycloak): Allows company sign-in when it is turned on.
- **Terminal tools** (create-slatebox, slatebox): Tools people install and run on their own computers.
- **Smaller extra parts** (slatebox-mcp): Smaller extra parts grouped together.

## Drill into

- [Browser app](components/browser-app.md): The part people use in their browser.
- [Main app service](components/main-app-service.md): Runs the main app and offers it to others.
- [Terminal tools](components/terminal-tools.md): Tools people install and run on their own computers.
- [Smaller extra parts](components/smaller-extra-parts.md): Smaller extra parts grouped together.
