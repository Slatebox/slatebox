<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2tthyuyv5v5w("SEO<br>Crawling, redirects, noindex, gallery SEO")
    ga_3zxk6vts7r4q["Shapes<br>Shape search, library, generation service"]
    ga_65yqnd6r36cv["Core server routines<br>API tokens, billing, hooks, routing"]
    ga_djsavcbrnuw3["+35 more folders"]
    ga_e7i5en7penlr["Presence<br>Agent presence, join notices, publication"]
    ga_ftfk23lupnrw("First load<br>Initial bundle, canvas, course shells")
    ga_hd7f5svoyckn["Growth<br>Growth funnels, adoption, signup tracking"]
    ga_mukiwp2qtj4t["Shared code<br>Accounts, signing, CDN, sanitizing helpers"]
    ga_ohcxs42cvpdi("Database indexes<br>Database index definitions and setup")
    ga_xezkghfutgyk["Teams<br>Team memberships, creation, live slates"]
    ga_yciwpmsgod5l[/"Core business methods<br>Business, canvas, auth method…"/]
    ga_yzzmkkfehe3i["Primary server actions<br>Account, agent, agent server actions"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l -->|"reads and writes"| ga_xezkghfutgyk
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_2tthyuyv5v5w ~~~ ga_3zxk6vts7r4q
  ga_e7i5en7penlr ~~~ ga_ftfk23lupnrw
  ga_hd7f5svoyckn ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 408fe48.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

35 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
