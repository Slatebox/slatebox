<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2fj2smmqri6b["Tips<br>Personalized tips and engagement campaigns"]
    ga_65yqnd6r36cv["Core server<br>Boot, tokens, billing, hooks, routes"]
    ga_djsavcbrnuw3["+44 more folders"]
    ga_ejcrmyjhmb4x["Dynamic import<br>Dynamic loading with caching and limits"]
    ga_ftfk23lupnrw("First load<br>Initial shell and bundle loading")
    ga_hd7f5svoyckn["Growth<br>Growth events, signups, adoption tracking"]
    ga_mukiwp2qtj4t["Shared code<br>Shared utilities, calls AWS"]
    ga_ohcxs42cvpdi("Indexes<br>Database indexes and ensure setup")
    ga_rtczbdlyzdxx["Repo map<br>GitHub repository maps generation"]
    ga_xezkghfutgyk["Teams<br>Team memberships and slate collaboration"]
    ga_yciwpmsgod5l[/"Core methods<br>Business, canvas, email method handlers"/]
    ga_yzzmkkfehe3i["Server actions<br>Primary server actions and API routes"]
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

  ga_2fj2smmqri6b ~~~ ga_ejcrmyjhmb4x
  ga_hd7f5svoyckn ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 48be5a8.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

44 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
