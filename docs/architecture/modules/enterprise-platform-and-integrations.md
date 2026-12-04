<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Enterprise Platform and Integrations modules

# Enterprise Platform and Integrations: modules

Provides enterprise server features and connects external tools like Slack, GitHub, Google, and Linear.

[Open the live slate](https://app.slatebox.com/canvas/eaa86e65f1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_lxqgine7viu7["Enterprise Platform and Integrations"]
    ga_52gmgo3wy44o["Synced cards<br>Syncs cards across boards"]
    ga_56udjhxsb4rr["Google<br>Google Workspace integration and docs"]
    ga_5l4hhv5niycz["+2 more folders"]
    ga_5lxzkhddw7zo["Recipes<br>Installable recipes for connected tools"]
    ga_few7vgoff4ep["Miro<br>Miro integration and actions"]
    ga_g3udpksavtjx["Enterprise Integrations<br>Manages connectors, credentials, and…"]
    ga_msyzgh3t2u5c["Shared code<br>Shared helpers across enterprise features"]
    ga_nng6f6lwnpc4["Linear<br>Linear integration and actions"]
    ga_npoknquhkb2r("Connect hub<br>Brokers connection installs and grants")
    ga_swd4o7l2bbng["Slack<br>Slack integration and message routes"]
    ga_yogoggn7pixt["Connect client<br>Broker client, refresh, and routes"]
    ga_zckshrtp3wjw("Evidence<br>Compliance evidence provider integrations")
  end
  ga_52gmgo3wy44o -->|"uses"| ga_5lxzkhddw7zo
  ga_56udjhxsb4rr <-->|"reads and writes / uses"| ga_g3udpksavtjx
  ga_5l4hhv5niycz <-->|"reads and writes / uses"| ga_g3udpksavtjx
  ga_g3udpksavtjx -->|"reads and writes"| ga_52gmgo3wy44o
  ga_g3udpksavtjx <-->|"uses / reads and writes"| ga_5lxzkhddw7zo
  ga_g3udpksavtjx -->|"uses"| ga_few7vgoff4ep
  ga_g3udpksavtjx -->|"uses"| ga_msyzgh3t2u5c
  ga_g3udpksavtjx -->|"uses"| ga_nng6f6lwnpc4
  ga_g3udpksavtjx <-->|"uses / reads and writes"| ga_swd4o7l2bbng
  ga_g3udpksavtjx -->|"shows"| ga_yogoggn7pixt
  ga_g3udpksavtjx -->|"uses"| ga_zckshrtp3wjw
  ga_npoknquhkb2r -->|"reads and writes"| ga_g3udpksavtjx
```
