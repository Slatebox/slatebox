<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Core Server and Methods modules

# Core Server and Methods: modules

Runs the main Meteor server, its actions, methods, and core app services.

[Open the live slate](https://app.slatebox.com/canvas/222a4f04b3): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core Server and Methods"]
    ga_3tqulkn7xqmy("Migrations<br>AI control and slate migrations")
    ga_65yqnd6r36cv["Server Core<br>Core server files, auth, routes"]
    ga_7rdaqtbxmlvz("Mobile Support<br>Phone discovery, methods and links")
    ga_a63tf6nuh52m["Update Service<br>GitHub update feed, policy, verification"]
    ga_btcvnaaxkgfu["Install Registrations<br>Installation registration and statistics"]
    ga_djsavcbrnuw3["+22 more folders"]
    ga_m3wr2lzttbwx["Slate Ideas<br>Slate ideas core and feed"]
    ga_mukiwp2qtj4t["Shared Code<br>Shared utilities across server code"]
    ga_t54u63vyhif7("Personal<br>Personal core and slate opening")
    ga_tuxgsiq6763n["Instance Identity<br>Identity, description, version and summary"]
    ga_yciwpmsgod5l[/"Meteor Methods<br>Methods for business, canvases, emails"/]
    ga_yzzmkkfehe3i["API Actions<br>API routes, exports, rate limiting"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_btcvnaaxkgfu -->|"reads and writes"| ga_65yqnd6r36cv
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i <-->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_3tqulkn7xqmy ~~~ ga_7rdaqtbxmlvz
  ga_a63tf6nuh52m ~~~ ga_m3wr2lzttbwx
  ga_t54u63vyhif7 ~~~ ga_tuxgsiq6763n
```
