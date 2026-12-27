<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["App layout and routing<br>Main layouts, routes, and startup"]
    ga_a3tlx2nhljuk["Draw page<br>Drawing page layout and tools"]
    ga_ayinvusqa2uw("Library designs<br>Reusable library design templates")
    ga_lsrrbxg7equa["Shared code<br>Shared constants and common helpers"]
    ga_lzdnfkpridmz("Design art<br>Briefs and flags for designs")
    ga_mg72cft5n2kr["Client entry point<br>App bootstrap and entry code"]
    ga_tam6svpexuc5["Client APIs<br>Client side API helpers and state"]
    ga_x65tspiyyxm3("Design rules<br>Rules for board and layout designs")
    ga_xcb24hfm7tcc["Files and pages<br>Solid file and page definitions"]
    ga_y7hekhht5bmv("Content making<br>Helpers for creating content panes")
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
  ga_tam6svpexuc5 -->|"uses"| ga_x65tspiyyxm3
  ga_tam6svpexuc5 -->|"uses"| ga_znvkkdhj5u5n
  ga_x65tspiyyxm3 <-->|"uses"| ga_lsrrbxg7equa
  ga_x65tspiyyxm3 -->|"uses"| ga_lzdnfkpridmz
  ga_x65tspiyyxm3 <-->|"uses"| ga_y7hekhht5bmv
  ga_y7hekhht5bmv -->|"uses"| ga_lsrrbxg7equa
```

As of Slatebox/slatebox @ 858f78e.

Shared client API: Manages core application routing, state stores, fundamental client APIs, and main layouts. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, bucket by OCHA Visual, hierarchy by Stephen Copinger, website by Selot Lo.
