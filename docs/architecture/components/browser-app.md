<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Browser app

# Browser app: components

What people use in the browser.

[Open the live slate](https://app.slatebox.com/canvas/8fb5c81406): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Main application server<br>[Meteor on Node]<br>12 components"]
  ga_dt4nsc42i5oy["Work tools"]
  subgraph ga_nimkdlxuwktn["Browser app [Meteor client]"]
    ga_45446wo7p36p["Shared code and slate<br>5 modules"]
    ga_56p6lovtnima["Interface and pages<br>3 modules"]
    ga_5fs7fv2g47y2["Recipes"]
    ga_cb7mmchcws2j["Client and projects"]
    ga_co2tyizdsqlk["Shared code and profile<br>4 modules"]
    ga_g2fbyw3bk2jg["Chat cards"]
    ga_goj2qf5yjocf["Enterprise client and places"]
    ga_mskrg7rer7t4["Billing and teams<br>3 modules"]
    ga_oyqeed6j4maz["Interface parts and presentations"]
    ga_pm2aeqk72b2q["Learn"]
    ga_vupanntxrqzu["Live"]
    ga_yg62k5hhii2m["Admin"]
  end
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other services"]
  ga_56p6lovtnima -->|"uses"| ga_45446wo7p36p
  ga_56p6lovtnima -->|"uses"| ga_cb7mmchcws2j
  ga_56p6lovtnima -->|"uses"| ga_co2tyizdsqlk
  ga_56p6lovtnima -->|"uses"| ga_oyqeed6j4maz
  ga_7raef7lcg7iv -->|"uses"| ga_45446wo7p36p
  ga_goj2qf5yjocf -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_mskrg7rer7t4 -->|"uses"| ga_45446wo7p36p
  ga_mskrg7rer7t4 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_mskrg7rer7t4 -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_oyqeed6j4maz <-->|"uses"| ga_45446wo7p36p
  ga_oyqeed6j4maz -->|"uses"| ga_7raef7lcg7iv
  ga_oyqeed6j4maz -->|"uses"| ga_cb7mmchcws2j
  ga_oyqeed6j4maz -->|"uses"| ga_co2tyizdsqlk
  ga_oyqeed6j4maz -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk

  ga_5fs7fv2g47y2 ~~~ ga_g2fbyw3bk2jg ~~~ ga_pm2aeqk72b2q ~~~ ga_vupanntxrqzu
```

As of Slatebox/slatebox @ 9a65bfb.

Browser app: What people use in the browser. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Gear by Max Hancock, Lightning Bolt by Robin Locksley, Server by YOSHA, Speedometer by Rizalwale, padlock by HideMaru, website by Selot Lo.

## Parts

- **Shared code and slate** (Meteor client): Code in web/app/imports/api/billing and web/app/imports/api/common and more.
- **Interface parts and presentations** (Meteor client): Code in web/app/imports/api/common/infographics and web/app/imports/ui/components and more.
- **Interface and pages** (Meteor client): Code in web/app/client and web/app/imports/api/education and more.
- **Billing and teams** (Meteor client): Code in web/app/imports/api/business and web/app/imports/api/pro and more.
- **Client and projects** (Meteor client): Code in web/app/imports/api/client and web/app/imports/ui/components/projects.
- **Shared code and profile** (Meteor client): Code in web/app/imports/ui/common and web/app/imports/ui/components/phones and more.
- **Learn** (Meteor client): Code in web/app/imports/api/common/learn and web/app/imports/ui/components/learn and more.
- **Admin** (Meteor client): Code in web/app/imports/ui/pages/admin.
- **Enterprise client and places** (Meteor client): Code in enterprise/client and enterprise/client/places.
- **Chat cards** (Meteor client): Code in web/app/imports/api/common/chat-intents and web/app/imports/ui/components/chat-cards.
- **Recipes** (Meteor client): Code in enterprise/client/recipes.
- **Live** (Meteor client): Code in enterprise/client/live and enterprise/common.

## Drill into

- [Shared code and slate modules](../modules/shared-code-and-slate.md): Code in web/app/imports/api/billing and web/app/imports/api/common and more.
- [Interface and pages modules](../modules/interface-and-pages.md): Code in web/app/client and web/app/imports/api/education and more.
- [Billing and teams modules](../modules/billing-and-teams.md): Code in web/app/imports/api/business and web/app/imports/api/pro and more.
- [Shared code and profile modules](../modules/shared-code-and-profile.md): Code in web/app/imports/ui/common and web/app/imports/ui/components/phones and more.
- [Learn modules](../modules/learn.md): Code in web/app/imports/api/common/learn and web/app/imports/ui/components/learn and more.
