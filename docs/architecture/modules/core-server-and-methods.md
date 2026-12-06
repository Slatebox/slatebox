<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Core server and methods modules

# Core server and methods: modules

Contains the core Meteor server, its methods and actions, shared common code, migrations, mobile and update services, and instance information.

[Open the live slate](https://app.slatebox.com/canvas/b6a3b44c5c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wbw7k6mtdy5v["Core server and methods"]
    ga_3tqulkn7xqmy("Database Migrations<br>Schema and index migration scripts")
    ga_3zxk6vts7r4q["Shape Library Service<br>Shape search, library, and generation…"]
    ga_4yi4chmbtoug["Shared Common Code<br>Shared collections plus external…"]
    ga_65yqnd6r36cv["Core Server Logic<br>Core features and health routes"]
    ga_7rdaqtbxmlvz("Mobile App Services<br>App links, discovery, and phone handling")
    ga_a63tf6nuh52m["Update Service<br>Update feed, store, policy, and verification"]
    ga_djsavcbrnuw3["+46 more folders"]
    ga_johgkfms55ny["Server Startup Logic<br>Interview, talk, tiles, and read counts"]
    ga_mukiwp2qtj4t["Shared Server Utilities<br>Accounts, signing, documents, and AWS…"]
    ga_tuxgsiq6763n["Server Instance Information<br>Instance identity, summary, and package…"]
    ga_yciwpmsgod5l[/"Meteor Method Handlers<br>Business, canvas, and organization methods"/]
    ga_yzzmkkfehe3i["Server Actions and APIs<br>Action endpoints, exports, and idempotency…"]
  end
  ga_65yqnd6r36cv -->|"reads and writes"| ga_4yi4chmbtoug
  ga_65yqnd6r36cv <-->|"uses / reads and writes"| ga_djsavcbrnuw3
  ga_65yqnd6r36cv -->|"uses"| ga_mukiwp2qtj4t
  ga_65yqnd6r36cv <-->|"calls / reads and writes"| ga_yciwpmsgod5l
  ga_djsavcbrnuw3 -->|"reads and writes"| ga_4yi4chmbtoug
  ga_johgkfms55ny -->|"reads and writes"| ga_4yi4chmbtoug
  ga_yciwpmsgod5l -->|"reads and writes"| ga_4yi4chmbtoug
  ga_yciwpmsgod5l <-->|"uses / calls"| ga_djsavcbrnuw3
  ga_yciwpmsgod5l -->|"uses"| ga_mukiwp2qtj4t
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_4yi4chmbtoug
  ga_yzzmkkfehe3i -->|"reads and writes"| ga_65yqnd6r36cv
  ga_yzzmkkfehe3i -->|"uses"| ga_djsavcbrnuw3
  ga_yzzmkkfehe3i -->|"calls"| ga_yciwpmsgod5l

  ga_3tqulkn7xqmy ~~~ ga_3zxk6vts7r4q
  ga_7rdaqtbxmlvz ~~~ ga_a63tf6nuh52m
```

As of Slatebox/slatebox @ 655f45b.

Core server and methods: Contains the core Meteor server, its methods and actions, shared common code, migrations, mobile and update services, and instance information. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

46 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
