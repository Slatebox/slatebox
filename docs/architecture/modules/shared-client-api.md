<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["App layouts and routing<br>Top-level layouts and routes"]
    ga_a3tlx2nhljuk["Draw page<br>Draw page client methods"]
    ga_lsrrbxg7equa["Shared helpers<br>Reusable utilities for application"]
    ga_mg72cft5n2kr["Client bootstrap<br>Application startup and entry"]
    ga_obmpx2635lvo("Library infographics<br>Related infographics shared logic")
    ga_pfksoyy5thtm("Library decks<br>Decks listing shared logic")
    ga_tam6svpexuc5["Client API methods<br>Client collections and method logic"]
  end
  ga_7gpetgeczeqp -->|"uses"| ga_lsrrbxg7equa
  ga_7gpetgeczeqp <-->|"reads and writes / uses"| ga_tam6svpexuc5
  ga_a3tlx2nhljuk -->|"uses"| ga_7gpetgeczeqp
  ga_a3tlx2nhljuk -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"uses"| ga_7gpetgeczeqp
  ga_mg72cft5n2kr -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"reads and writes"| ga_tam6svpexuc5
  ga_tam6svpexuc5 -->|"uses"| ga_lsrrbxg7equa
```

As of Slatebox/slatebox @ 4b8df87.

Shared client API: Manages core application routing, state stores, fundamental client APIs, and main layouts. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
