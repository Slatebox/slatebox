<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2fj2smmqri6b["Tips<br>Personalized tips, campaigns, and signup…"]
    ga_5wsmkd5fkuwi["Design<br>Design runs and design configuration logic"]
    ga_65yqnd6r36cv["Core server files<br>Core server setup, tokens, billing, routes"]
    ga_djsavcbrnuw3["+48 more folders"]
    ga_ftfk23lupnrw("First load<br>Initial page shells and load performance")
    ga_hd7f5svoyckn["Growth<br>Growth tracking, funnels, and adoption…"]
    ga_mukiwp2qtj4t["Shared code<br>Shared utilities, signatures, and AWS…"]
    ga_ohcxs42cvpdi("Indexes<br>Database indexes creation and maintenance")
    ga_rtczbdlyzdxx["Repo map<br>Repository maps generated from GitHub"]
    ga_xezkghfutgyk["Teams<br>Team classes, roles, and work handover"]
    ga_yciwpmsgod5l[/"Core methods<br>Core business logic methods and integrations"/]
    ga_yzzmkkfehe3i["Primary actions<br>Primary server actions and API endpoints"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_ftfk23lupnrw
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l -->|"reads and writes"| ga_xezkghfutgyk
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls"| ga_yciwpmsgod5l

  ga_2fj2smmqri6b ~~~ ga_5wsmkd5fkuwi
  ga_hd7f5svoyckn ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 5e23c78.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

48 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
