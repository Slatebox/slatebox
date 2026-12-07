<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Main application server

# Main application server: components

Serves the app, its methods and its API.

[Open the live slate](https://app.slatebox.com/canvas/99be7c66e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Real time sync"]
  subgraph ga_543y6tekcjko["Main application server [Meteor on Node]"]
    ga_aujwf6dlrunv("Learn and credentials<br>5 modules")
    ga_axhgoj6huus5["Metering and voice"]
    ga_bsoth53qyfxn["Actions and diagram import<br>12 modules"]
    ga_bxd6tevxehem["Shared code and rooms<br>12 modules"]
    ga_cvi63zsijqgn["Agent control and migrations"]
    ga_luw5kyv7llyp("Shared code and ideas")
    ga_oiaur47kcidf[/"Methods and projects<br>12 modules"/]
    ga_oqp5c77knq3y["Recipes<br>12 modules"]
    ga_u5ejyxmza5ra["Web server and OAuth<br>12 modules"]
    ga_umcbmvksjz54("Library and team export")
    ga_wb4l6nzih4vk["Roster and lti<br>6 modules"]
    ga_xgpkgvbqudpu("Enterprise server and live<br>12 modules")
  end
  ga_b7zmjkul2w3n["Cloud services"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["Model providers"]
  ga_grdjte5oa7ao["Request router<br>[caddy]"]
  ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
  ga_qkdv433onqxk["Video calls"]
  ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>12 components"]
  ga_sdgyot4mqbhf["Other services"]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_aujwf6dlrunv -->|"uses"| ga_bxd6tevxehem
  ga_bsoth53qyfxn -->|"uses"| ga_bxd6tevxehem
  ga_bsoth53qyfxn -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_bsoth53qyfxn -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_cvi63zsijqgn -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_oiaur47kcidf -->|"uses"| ga_bxd6tevxehem
  ga_oiaur47kcidf -->|"uses"| ga_u5ejyxmza5ra
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_bxd6tevxehem
  ga_u5ejyxmza5ra -->|"uses"| ga_bxd6tevxehem
  ga_xgpkgvbqudpu -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_xgpkgvbqudpu -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk

  ga_axhgoj6huus5 ~~~ ga_luw5kyv7llyp ~~~ ga_oqp5c77knq3y ~~~ ga_umcbmvksjz54
```

As of Slatebox/slatebox @ 9a65bfb.

Main application server: Serves the app, its methods and its API. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links; also used: Main database.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Gear by Max Hancock, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, Speedometer by Rizalwale, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

Caddy icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Shared code and rooms** (Meteor on Node): Methods for cloudConnect, rooms and selfhost.
- **Enterprise server and live** (Meteor on Node): Code in enterprise/common and enterprise/infra-agent/kubernetes and more.
- **Actions and diagram import** (Meteor on Node): Methods for admin and chatActions.
- **Methods and projects** (Meteor on Node): Methods for admin, architecturePublic, business and canvasConversation and more.
- **Web server and OAuth** (Meteor on Node): Methods for admin, connection, education and emails and more.
- **Recipes** (Meteor on Node): Code in enterprise/recipes.
- **Learn and credentials** (Meteor on Node): Code in web/app/server/attestations and web/app/server/credentials and more.
- **Roster and lti** (Meteor on Node): Methods for classes.
- **Agent control and migrations** (Meteor on Node): Code in web/app/server/ai-control and web/app/server/migrations.
- **Shared code and ideas** (Meteor on Node): Code in web/app/server/common and web/app/server/ideas and more.
- **Metering and voice** (Meteor on Node): Methods for keys, meter, shapes and voice.
- **Library and team export** (Meteor on Node): Code in web/app/server/library and web/app/server/team-export.

## Drill into

- [Shared code and rooms modules](../modules/shared-code-and-rooms.md): Methods for cloudConnect, rooms and selfhost.
- [Enterprise server and live modules](../modules/enterprise-server-and-live.md): Code in enterprise/common and enterprise/infra-agent/kubernetes and more.
- [Actions and diagram import modules](../modules/actions-and-diagram-import.md): Methods for admin and chatActions.
- [Methods and projects modules](../modules/methods-and-projects.md): Methods for admin, architecturePublic, business and canvasConversation and more.
- [Web server and OAuth modules](../modules/web-server-and-oauth.md): Methods for admin, connection, education and emails and more.
- [Recipes modules](../modules/recipes.md): Code in enterprise/recipes.
- [Learn and credentials modules](../modules/learn-and-credentials.md): Code in web/app/server/attestations and web/app/server/credentials and more.
- [Roster and lti modules](../modules/roster-and-lti.md): Methods for classes.
