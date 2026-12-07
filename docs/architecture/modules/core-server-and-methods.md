<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Powers the primary server execution model, backend migrations, registration actions, and project lifecycles.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_3tqulkn7xqmy("Migrations<br>Runs database and index migrations")
    ga_65yqnd6r36cv["Core server<br>Powers core operations and billing routes"]
    ga_a63tf6nuh52m["Updates<br>Manages system update feeds and policies"]
    ga_btcvnaaxkgfu["Installs<br>Manages system installation and…"]
    ga_djsavcbrnuw3["+38 more folders"]
    ga_hbjomjwo7mpv[/"Projects<br>Manages project lifecycles and access…"/]
    ga_pqy6vqx2q5ps("Self-Host setup<br>Checks and guards self-host setup state")
    ga_s6gjrcp5phzf["Task execution<br>Manages execution runs and system limits"]
    ga_tuxgsiq6763n["Instance identity<br>Provides instance identity and package…"]
    ga_vrk3lsoyo4xn["Rooms<br>Handles room joins, feeds, and questions"]
    ga_yciwpmsgod5l[/"Methods<br>Handles canvas, business, and…"/]
    ga_yzzmkkfehe3i["API actions<br>Handles API endpoints and client actions"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_btcvnaaxkgfu -->|"reads and writes"| ga_65yqnd6r36cv
  ga_djsavcbrnuw3 -->|"reads and writes"| ga_btcvnaaxkgfu
  ga_s6gjrcp5phzf -->|"reads and writes"| ga_yzzmkkfehe3i
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"calls"| ga_hbjomjwo7mpv
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"calls"| ga_hbjomjwo7mpv
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_3tqulkn7xqmy ~~~ ga_a63tf6nuh52m
  ga_pqy6vqx2q5ps ~~~ ga_tuxgsiq6763n
```

As of Slatebox/slatebox @ fa5ca14.

Core server and methods: Powers the primary server execution model, backend migrations, registration actions, and project lifecycles. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

38 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
