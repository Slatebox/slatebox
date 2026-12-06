<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Shared client API modules

# Shared client API: modules

Common API definitions, client calls and reusable components shared across the app.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_2jnevecame3k["Vendor icons<br>Vendor icon definitions"]
    ga_57cuydkzh3vl["Client API Calls<br>Client calls and status state collections"]
    ga_wjyeixqnl2iu["Shared UI Components<br>Reusable interface components across the app"]
    ga_xdtqzpehmt23["Common API Definitions<br>Shared definitions for accounts and agents"]
  end
  ga_57cuydkzh3vl -->|"uses"| ga_xdtqzpehmt23
  ga_wjyeixqnl2iu -->|"reads and writes"| ga_57cuydkzh3vl
  ga_wjyeixqnl2iu -->|"uses"| ga_xdtqzpehmt23
```

As of Slatebox/slatebox @ 655f45b.

Shared client API: Common API definitions, client calls and reusable components shared across the app. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, hierarchy by Stephen Copinger.
