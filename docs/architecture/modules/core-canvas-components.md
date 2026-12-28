<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Core canvas components modules

# Core canvas components: modules

Powers the interactive whiteboard canvas, diagramming tools, node interactions, and presenter voice controls.

[Open the live slate](https://app.slatebox.com/canvas/125d3c0b16): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kr6gqp45zrty["Core canvas components"]
    ga_dz7rgpefcdv2["Delight effects<br>Confetti animations and sound feedback"]
    ga_gaxejd7ornmw["Interface parts<br>Whiteboard components and ad-hoc elements"]
    ga_kd7gynruxfuh["Application pages<br>Main views, classroom, and canvas pages"]
    ga_v745qzqienrc["Voice controls<br>Presenter voice sessions and audio controls"]
  end
  ga_gaxejd7ornmw -->|"shows"| ga_dz7rgpefcdv2
  ga_gaxejd7ornmw <-->|"shows / reads and writes"| ga_v745qzqienrc
  ga_kd7gynruxfuh -->|"shows"| ga_dz7rgpefcdv2
  ga_kd7gynruxfuh -->|"reads and writes / uses"| ga_gaxejd7ornmw
```

As of Slatebox/slatebox @ aac3fe0.

Core canvas components: Powers the interactive whiteboard canvas, diagramming tools, node interactions, and presenter voice controls. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, hierarchy by Stephen Copinger, website by Selot Lo.
