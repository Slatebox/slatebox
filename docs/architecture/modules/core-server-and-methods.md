<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Core Server and Methods modules

# Core Server and Methods: modules

Runs the main Meteor server with core methods, actions and shared server utilities for boards, projects and everyday app features.

[Open the live slate](https://app.slatebox.com/canvas/222a4f04b3): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core Server and Methods"]
    ga_3tqulkn7xqmy("Migrations<br>Scheduled data migrations and index changes")
    ga_3yhfxbalt6gw["Library Components<br>Component drafts, counters and board edits"]
    ga_3zxk6vts7r4q["Shapes<br>Shape search, library and generation"]
    ga_65yqnd6r36cv["Core Server<br>Core server features, billing and routes"]
    ga_djsavcbrnuw3["+29 more folders"]
    ga_hbjomjwo7mpv[/"Projects<br>Project access, hosting and organization"/]
    ga_johgkfms55ny["Server Startup<br>Interviews, talks, tiles and site counts"]
    ga_mukiwp2qtj4t["Shared code<br>Shared utilities, accounts and AWS helpers"]
    ga_n52f2xmds7j4["Admin<br>Admin dashboards, usage and subscriptions"]
    ga_vrk3lsoyo4xn["Rooms<br>Room joining, questions and live feeds"]
    ga_yciwpmsgod5l[/"Server Methods<br>Core methods for business and collaboration"/]
    ga_yzzmkkfehe3i["Server Actions<br>API actions, exports and client endpoints"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_n52f2xmds7j4 -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"calls"| ga_hbjomjwo7mpv
  ga_yciwpmsgod5l <-->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"calls"| ga_hbjomjwo7mpv
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i <-->|"calls"| ga_yciwpmsgod5l

  ga_3tqulkn7xqmy ~~~ ga_3yhfxbalt6gw
  ga_3zxk6vts7r4q ~~~ ga_johgkfms55ny
```
