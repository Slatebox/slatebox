<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2fj2smmqri6b["Tips<br>Personalized tips and feature catalog"]
    ga_65yqnd6r36cv["Miscellaneous server logic<br>Root server routes, webhooks and utilities"]
    ga_djsavcbrnuw3["+42 more folders"]
    ga_ejcrmyjhmb4x["Dynamic import<br>Dynamic module loading with caching"]
    ga_ftfk23lupnrw("First load<br>Initial shell and after-paint loading")
    ga_hd7f5svoyckn["Growth analytics<br>Signup, funnel and adoption tracking"]
    ga_mukiwp2qtj4t["Shared code<br>Shared server utilities and helpers"]
    ga_ohcxs42cvpdi("Database indexes<br>Database index definitions and setup")
    ga_rtczbdlyzdxx["Repository map<br>GitHub repository mapping and analysis"]
    ga_yciwpmsgod5l[/"Core business methods<br>Core business logic Meteor methods"/]
    ga_yqi4c4ad6gj3["Sharing<br>Slate sharing, access and invites"]
    ga_yzzmkkfehe3i["Primary server actions<br>Primary server actions and API routes"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_ftfk23lupnrw
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l -->|"reads and writes"| ga_yqi4c4ad6gj3
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls"| ga_yciwpmsgod5l

  ga_2fj2smmqri6b ~~~ ga_ejcrmyjhmb4x
  ga_hd7f5svoyckn ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 0a7f0e8.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

42 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
