<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Shared client API modules

# Shared client API: modules

Provides the browser entry point, routing, reusable layout and shared client and domain code used across the app.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_7gpetgeczeqp["App interface layout<br>Routing layout and reusable components"]
    ga_lpn3vkx2yr4w("Security<br>Panel access security helpers")
    ga_lsrrbxg7equa["Shared code<br>Shared domain helpers and constants"]
    ga_mg72cft5n2kr("Browser entry point<br>App startup and prefetch entry")
    ga_tam6svpexuc5["Client API actions<br>Client calls and status collections"]
    ga_txvp3oftzjfz["Vendor icons<br>Icons for external vendors"]
  end
  ga_7gpetgeczeqp -->|"uses"| ga_lsrrbxg7equa
  ga_7gpetgeczeqp <-->|"reads and writes / uses"| ga_tam6svpexuc5
  ga_mg72cft5n2kr -->|"uses"| ga_7gpetgeczeqp
  ga_mg72cft5n2kr -->|"uses"| ga_lsrrbxg7equa
  ga_mg72cft5n2kr -->|"reads and writes"| ga_tam6svpexuc5
  ga_tam6svpexuc5 -->|"uses"| ga_lsrrbxg7equa
```
