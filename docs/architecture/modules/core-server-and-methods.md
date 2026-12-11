<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_3zxk6vts7r4q["Shapes<br>Shape search generations and icon library"]
    ga_65yqnd6r36cv["Core server routes<br>Boot routes auth billing and uploads"]
    ga_djsavcbrnuw3["+32 more folders"]
    ga_hd7f5svoyckn["Growth<br>Growth events signups people and together"]
    ga_johgkfms55ny["Interview and talk startup<br>Startup for interviews talks and tiles"]
    ga_la6mwzx64jqz["Walkthroughs<br>Slate walkthrough audio processing and…"]
    ga_mukiwp2qtj4t["Shared code<br>Common accounts prompts signatures and…"]
    ga_n52f2xmds7j4["Admin<br>Admin dashboard usage and subscriptions"]
    ga_pqy6vqx2q5ps("Self-host setup<br>Self-hosting setup guards and state")
    ga_xezkghfutgyk["Teams<br>Team memberships live slates and cards"]
    ga_yciwpmsgod5l[/"Core business methods<br>Business canvas email and integrations…"/]
    ga_yzzmkkfehe3i["Primary server actions<br>Account, agent, agents, export server…"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_n52f2xmds7j4 -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"reads and writes"| ga_hd7f5svoyckn
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l -->|"reads and writes"| ga_xezkghfutgyk
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l
```

As of Slatebox/slatebox @ 76940f9.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

32 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
