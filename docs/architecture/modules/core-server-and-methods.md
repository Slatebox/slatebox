<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2tthyuyv5v5w("SEO<br>Search optimization, redirects, and crawling")
    ga_3zxk6vts7r4q["Shape library services<br>Manages shapes, icons, and generations"]
    ga_65yqnd6r36cv["Core server logic<br>Server routes, billing, and admin logic"]
    ga_djsavcbrnuw3["+34 more folders"]
    ga_hd7f5svoyckn["Growth analytics<br>Tracks adoption, funnels, and signups"]
    ga_johgkfms55ny["Startup routines<br>Boot routines for interviews and tiles"]
    ga_mukiwp2qtj4t["Shared code<br>Shared utilities and signing helpers"]
    ga_ohcxs42cvpdi("Database indexes<br>Ensures database indexes and publications")
    ga_pqy6vqx2q5ps("Self-host setup<br>Guards self-hosting installation and state")
    ga_xezkghfutgyk["Team memberships<br>Manages team memberships and creation"]
    ga_yciwpmsgod5l[/"Core business methods<br>Main business logic methods and integrations"/]
    ga_yzzmkkfehe3i["Server actions<br>Primary server actions and API routes"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"reads and writes"| ga_hd7f5svoyckn
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l -->|"reads and writes"| ga_xezkghfutgyk
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_2tthyuyv5v5w ~~~ ga_3zxk6vts7r4q
  ga_johgkfms55ny ~~~ ga_ohcxs42cvpdi
```

As of Slatebox/slatebox @ 76940f9.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

34 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
