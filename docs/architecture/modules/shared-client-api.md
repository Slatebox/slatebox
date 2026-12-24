<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["User interface layouts<br>Main layouts, routes, and UI components"]
    ga_a3tlx2nhljuk["Draw page<br>Client logic for draw page"]
    ga_lsrrbxg7equa["Common API definitions<br>Shared types and definitions for APIs"]
    ga_mg72cft5n2kr["Client entry point<br>App bootstrapping and main entry"]
    ga_tam6svpexuc5["Client data subscriptions<br>Client subscriptions and state collections"]
    ga_xcb24hfm7tcc("Common solids definitions<br>Files, page, and suggested definitions")
  end
  ga_7gpetgeczeqp -->|"uses"| ga_lsrrbxg7equa
  ga_7gpetgeczeqp <-->|"reads and writes / uses"| ga_tam6svpexuc5
  ga_a3tlx2nhljuk -->|"uses"| ga_7gpetgeczeqp
  ga_a3tlx2nhljuk -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"uses"| ga_7gpetgeczeqp
  ga_mg72cft5n2kr -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"reads and writes"| ga_tam6svpexuc5
  ga_tam6svpexuc5 -->|"uses"| ga_lsrrbxg7equa
  ga_tam6svpexuc5 -->|"uses"| ga_xcb24hfm7tcc
```

As of Slatebox/slatebox @ b28a19e.

Shared client API: Manages core application routing, state stores, fundamental client APIs, and main layouts. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
