<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2fj2smmqri6b["Tips<br>Personalized tips and engagement"]
    ga_5wsmkd5fkuwi["Design<br>Design runs and generation logic"]
    ga_65yqnd6r36cv["Core server<br>Boot routines and primary actions"]
    ga_djsavcbrnuw3["+50 more folders"]
    ga_ftfk23lupnrw("First load<br>Initial page loading shells")
    ga_hd7f5svoyckn["Growth<br>Growth tracking and adoption"]
    ga_mukiwp2qtj4t["Shared utilities<br>Shared helpers and common logic"]
    ga_ohcxs42cvpdi("Indexes<br>Database indexes setup")
    ga_xezkghfutgyk["Teams<br>Teams and collaboration features"]
    ga_xyfvrpjttnm6["Sound<br>Slate sound tracks management"]
    ga_yciwpmsgod5l[/"Business methods<br>Core business logic methods"/]
    ga_yzzmkkfehe3i["Server actions<br>Primary server actions and routes"]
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

As of Slatebox/slatebox @ 858f78e.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

50 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
