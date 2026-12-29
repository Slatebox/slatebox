<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["Main layouts and routing<br>App shell, routes, layouts"]
    ga_a3tlx2nhljuk["Draw page<br>Drawing page client logic"]
    ga_lsrrbxg7equa["Shared code<br>Shared utilities and domain definitions"]
    ga_lzdnfkpridmz("Design art<br>Design briefs and flags")
    ga_mg72cft5n2kr["App client<br>Client entry and boot"]
    ga_tam6svpexuc5["Client API stores<br>Client-side stores and subscriptions"]
    ga_u3bjnb6kj7xo("Shared links<br>Link views and flags")
    ga_x65tspiyyxm3("Design and placement rules<br>Placement and design rules")
    ga_xcb24hfm7tcc("Solid items<br>Files, pages, suggestions definitions")
    ga_y7hekhht5bmv("Content creation helpers<br>Builders for boards and messages")
    ga_znvkkdhj5u5n("Photos<br>Photo notes and flags")
  end
  ga_7gpetgeczeqp -->|"uses"| ga_lsrrbxg7equa
  ga_7gpetgeczeqp <-->|"reads and writes / uses"| ga_tam6svpexuc5
  ga_7gpetgeczeqp -->|"uses"| ga_x65tspiyyxm3
  ga_a3tlx2nhljuk -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"uses"| ga_7gpetgeczeqp
  ga_mg72cft5n2kr -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"reads and writes"| ga_tam6svpexuc5
  ga_tam6svpexuc5 -->|"uses"| ga_lsrrbxg7equa
  ga_tam6svpexuc5 -->|"uses"| ga_u3bjnb6kj7xo
  ga_tam6svpexuc5 -->|"uses"| ga_x65tspiyyxm3
  ga_tam6svpexuc5 -->|"uses"| ga_znvkkdhj5u5n
  ga_x65tspiyyxm3 <-->|"uses"| ga_lsrrbxg7equa
  ga_x65tspiyyxm3 -->|"uses"| ga_lzdnfkpridmz
```

As of Slatebox/slatebox @ aac3fe0.

Shared client API: Manages core application routing, state stores, fundamental client APIs, and main layouts. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
