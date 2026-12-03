<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Core Server and Methods modules

# Core Server and Methods: modules

Runs the main Meteor server with core methods, actions and shared server utilities for boards, projects and everyday app features.

[Open the live slate](https://app.slatebox.com/canvas/222a4f04b3): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core Server and Methods"]
    ga_3yhfxbalt6gw["Board Component Library<br>Component drafts board edits counters"]
    ga_3zxk6vts7r4q["Shapes<br>Shape search library generation service"]
    ga_65yqnd6r36cv["Main Server Features<br>Tokens billing uploads webhooks health"]
    ga_ask36gfqnjf3["Feedback<br>User feedback intake screenshots relay"]
    ga_djsavcbrnuw3["+28 more folders"]
    ga_hbjomjwo7mpv[/"Projects<br>Project access organization placement logic"/]
    ga_johgkfms55ny["Interview Talk Tiles<br>Interviews talks tiles startup content"]
    ga_mukiwp2qtj4t["Shared code<br>Accounts signing CDN export utilities"]
    ga_n52f2xmds7j4["Admin<br>Admin dashboards usage unlinked…"]
    ga_vrk3lsoyo4xn["Rooms<br>Live rooms questions voting feed"]
    ga_yciwpmsgod5l[/"Core App Methods<br>Business canvas emails billing methods"/]
    ga_yzzmkkfehe3i["External API Actions<br>Account agent AI API actions"]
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

  ga_3yhfxbalt6gw ~~~ ga_3zxk6vts7r4q
  ga_ask36gfqnjf3 ~~~ ga_johgkfms55ny
```
