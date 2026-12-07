<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Web application](../components/web-application.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Web application](../components/web-application.md) › Shared client API modules

# Shared client API: modules

Provides generic shared APIs, client-side actions, and global state management atoms.

[Open the live slate](https://app.slatebox.com/canvas/f0471dc9e2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hno4uiz7xrz2["Shared client API"]
    ga_57cuydkzh3vl["Client actions and collections<br>Client-side actions and data collections"]
    ga_wjyeixqnl2iu["Global state atoms<br>Provides global state management atoms"]
    ga_xdtqzpehmt23["Shared code<br>Shared APIs and outside service integrations"]
  end
  ga_57cuydkzh3vl -->|"uses"| ga_xdtqzpehmt23
  ga_wjyeixqnl2iu -->|"uses"| ga_xdtqzpehmt23
```

As of Slatebox/slatebox @ fa5ca14.

Shared client API: Provides generic shared APIs, client-side actions, and global state management atoms. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, hierarchy by Stephen Copinger, website by Selot Lo.
