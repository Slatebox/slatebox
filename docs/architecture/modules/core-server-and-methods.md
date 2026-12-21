<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Core server and methods modules

# Core server and methods: modules

Meteor server boot routines, core business logic methods, and primary server actions.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_2tthyuyv5v5w("SEO and crawling<br>Crawling, redirects, and search indexing")
    ga_3zxk6vts7r4q["Shape library service<br>Shape search and Noun Project integration"]
    ga_65yqnd6r36cv["Server boot routines<br>Boot routines, auth, billing, and routes"]
    ga_djsavcbrnuw3["+38 more folders"]
    ga_ejcrmyjhmb4x["Dynamic import handling<br>Dynamic package loading and request limits"]
    ga_ftfk23lupnrw("First load shells<br>Initial shell and after-paint loading")
    ga_hd7f5svoyckn["Growth tracking<br>Growth funnels, signups, and adoption…"]
    ga_mukiwp2qtj4t["Shared code<br>Shared helpers and common server utilities"]
    ga_ohcxs42cvpdi("Database indexes<br>Database index definitions and setup")
    ga_rtczbdlyzdxx["Repository mapping<br>GitHub repository maps and page analysis"]
    ga_yciwpmsgod5l[/"Core business methods<br>Core business logic and method handlers"/]
    ga_yzzmkkfehe3i["Server actions<br>Primary actions, exports, and request…"]
  end
  ga_65yqnd6r36cv -->|"uses"| ga_ftfk23lupnrw
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"uses"| ga_mukiwp2qtj4t
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"calls / reads and writes"| ga_yciwpmsgod5l

  ga_2tthyuyv5v5w ~~~ ga_3zxk6vts7r4q
  ga_ejcrmyjhmb4x ~~~ ga_hd7f5svoyckn
  ga_ohcxs42cvpdi ~~~ ga_rtczbdlyzdxx
```

As of Slatebox/slatebox @ 4b8df87.

Core server and methods: Meteor server boot routines, core business logic methods, and primary server actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

38 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
