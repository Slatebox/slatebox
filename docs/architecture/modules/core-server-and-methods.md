<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_3zxk6vts7r4q["Shapes<br>Shape library, search, and generations"]
    ga_65yqnd6r36cv["Core server services<br>API tokens, billing, admin, and webhooks"]
    ga_djsavcbrnuw3["+32 more folders"]
    ga_hd7f5svoyckn["Growth<br>Funnel, signup, and together tracking"]
    ga_johgkfms55ny["Starter talk builders<br>Interview, talk, and tile builders"]
    ga_kr3h3fjijlqt["Education<br>Education domains, verification, and reviews"]
    ga_la6mwzx64jqz["Walkthroughs<br>Walkthrough audio processing and…"]
    ga_mukiwp2qtj4t["Shared server code<br>Accounts, signatures, prompts, and AWS…"]
    ga_n52f2xmds7j4["Admin<br>Admin dashboard and usage tracking"]
    ga_pqy6vqx2q5ps("Self-host setup<br>Self-hosting guards and state checks")
    ga_yciwpmsgod5l[/"Core business methods<br>Business, canvas, email, and organization…"/]
    ga_yzzmkkfehe3i["Primary server actions<br>Account, agent, agents, and API actions"]
  end
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_n52f2xmds7j4 -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"reads and writes"| ga_hd7f5svoyckn
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_3zxk6vts7r4q ~~~ ga_johgkfms55ny
  ga_kr3h3fjijlqt ~~~ ga_la6mwzx64jqz
```

As of Slatebox/slatebox @ 76940f9.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

32 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
