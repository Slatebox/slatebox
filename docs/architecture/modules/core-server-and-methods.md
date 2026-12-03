<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Core Server and Methods modules

# Core Server and Methods: modules

Runs the main Meteor server, its actions, methods, and core app services.

[Open the live slate](https://app.slatebox.com/canvas/222a4f04b3): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core Server and Methods"]
    ga_65yqnd6r36cv["Core Server<br>Health, images, billing, core services"]
    ga_67pm7ngw4xiy[/"Metrics<br>Connection and method timing metrics"/]
    ga_7rdaqtbxmlvz("Mobile Phones<br>Phone discovery, app links, mobile methods")
    ga_a63tf6nuh52m["Updates<br>Update feed, policy, verification service"]
    ga_btcvnaaxkgfu["Install Registrations<br>Registration tracking, stats…"]
    ga_djsavcbrnuw3["+25 more folders"]
    ga_kesowfaads6x["Infographics<br>Infographic plans, answers, content…"]
    ga_mukiwp2qtj4t["Shared Code<br>Accounts, signing, CDN, prompts…"]
    ga_n52f2xmds7j4["Admin<br>Admin dashboard, usage, unlinked…"]
    ga_tuxgsiq6763n["Instance Identity<br>Instance identity, summary, package version"]
    ga_yciwpmsgod5l[/"Server Methods<br>Business, canvas, email, Daily, Stripe…"/]
    ga_yzzmkkfehe3i["Agent API Actions<br>Agent, AI, export, API actions"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_n52f2xmds7j4 -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i <-->|"reads and writes"| ga_kesowfaads6x
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i <-->|"calls"| ga_yciwpmsgod5l

  ga_67pm7ngw4xiy ~~~ ga_7rdaqtbxmlvz
  ga_a63tf6nuh52m ~~~ ga_btcvnaaxkgfu
```
