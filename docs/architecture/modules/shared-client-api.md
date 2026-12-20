<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["Main layouts and routing<br>App shell layouts routes and subscriptions"]
    ga_a3tlx2nhljuk["Draw page<br>Drawing canvas layout paint and camera"]
    ga_lsrrbxg7equa["Common shared utilities<br>Shared utilities and external service…"]
    ga_mg72cft5n2kr("Application bootstrap<br>App startup and initialization entry point")
    ga_obmpx2635lvo("Library infographics<br>Related library infographics logic")
    ga_pfksoyy5thtm("Library decks<br>Library decks listing logic")
    ga_tam6svpexuc5["Client state stores<br>Defines client side state collections"]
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
