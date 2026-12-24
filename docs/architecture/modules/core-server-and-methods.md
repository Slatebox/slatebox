<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2fj2smmqri6b["Tips<br>Personalized tips and campaigns"]
    ga_65yqnd6r36cv["Root server routines<br>Top-level server code and routes"]
    ga_djsavcbrnuw3["+44 more folders"]
    ga_ejcrmyjhmb4x["Dynamic import<br>On-demand code loading support"]
    ga_ftfk23lupnrw("Initial load shells<br>First paint page shells")
    ga_hd7f5svoyckn["Growth<br>Growth funnels and signup tracking"]
    ga_mukiwp2qtj4t["Shared code<br>Shared server utilities and helpers"]
    ga_ohcxs42cvpdi("Database indexes<br>Index definitions for collections")
    ga_q5tfpeqxnqsr["Email<br>Outbound email via Mailgun"]
    ga_rtczbdlyzdxx["Repo map<br>Git repository structure mapping"]
    ga_yciwpmsgod5l[/"Core business methods<br>Core business logic methods"/]
    ga_yzzmkkfehe3i["Primary server actions<br>Account, agent, and agent actions"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_ftfk23lupnrw
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_djsavcbrnuw3 -->|"reads and writes"| ga_q5tfpeqxnqsr
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls"| ga_yciwpmsgod5l

  ga_2fj2smmqri6b ~~~ ga_ejcrmyjhmb4x
  ga_hd7f5svoyckn ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 0a7f0e8.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

44 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
