<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Canvas and Editing modules

# Canvas and Editing: modules

Supplies the slate canvas and its editing tools, including nodes, shapes, style controls, projects and workshop features.

[Open the live slate](https://app.slatebox.com/canvas/c0405b5d4f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_u665d4x3sznt["Canvas and Editing"]
    ga_2veu2jb5mc2p["Ink<br>Ink tools and choices"]
    ga_4tocmaazewcc["Voting<br>Vote views and voting bar"]
    ga_52h5e6a3mumj["Projects<br>Project folders, sharing, and organisation"]
    ga_6rths6vlaptb["Slate<br>Export, import, and review dialogs"]
    ga_b3icakoa66bx["Node<br>Node shapes and quick actions"]
    ga_cslbp2adxtdp["Shapes<br>Shape creation tool"]
    ga_gcanysa3hkmw["Ideas<br>Idea views and ideas bar"]
    ga_jauns5vaqyjz["Style bar<br>Style controls for boards, cards, lines"]
    ga_tckvagjaraae["Workshop<br>Workshop board rules and preview"]
  end
  ga_b3icakoa66bx -->|"shows"| ga_cslbp2adxtdp
  ga_jauns5vaqyjz -->|"shows"| ga_b3icakoa66bx
  ga_jauns5vaqyjz -->|"shows"| ga_cslbp2adxtdp

  ga_2veu2jb5mc2p ~~~ ga_4tocmaazewcc
  ga_52h5e6a3mumj ~~~ ga_6rths6vlaptb
  ga_gcanysa3hkmw ~~~ ga_tckvagjaraae
```
