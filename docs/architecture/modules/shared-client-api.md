<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Shared client API modules

# Shared client API: modules

Manages core application routing, state stores, fundamental client APIs, and main layouts.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["Interface<br>App routes, layouts, and subscriptions"]
    ga_a3tlx2nhljuk["Draw page<br>Drawing canvas page tools"]
    ga_lsrrbxg7equa["Shared code<br>Agent, account, and common helpers"]
    ga_lzdnfkpridmz("Design art<br>Briefs and design flags")
    ga_mg72cft5n2kr["App client<br>App boot and entry point"]
    ga_tam6svpexuc5["Client<br>Client state stores and boot"]
    ga_x65tspiyyxm3("Design helpers<br>Board, place, and cutout helpers")
    ga_xcb24hfm7tcc("Solid helpers<br>Files, pages, and suggestions")
    ga_y7hekhht5bmv("Make helpers<br>Lists, panes, messages, starters")
    ga_znvkkdhj5u5n("Photos<br>Photos, notes, and flags")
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
```

As of Slatebox/slatebox @ b0f30ef.

Shared client API: Manages core application routing, state stores, fundamental client APIs, and main layouts. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
