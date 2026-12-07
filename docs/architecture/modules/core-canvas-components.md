<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Web application](../components/web-application.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Web application](../components/web-application.md) › Core canvas components modules

# Core canvas components: modules

Powers the interactive canvas elements, presentations, styling bars, board workshops, and drawing shapes.

[Open the live slate](https://app.slatebox.com/canvas/125d3c0b16): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kr6gqp45zrty["Core canvas components"]
    ga_3zplyzduub5i["Agent<br>Tracks automated agents and task panels"]
    ga_4mtcl43julip["Slate<br>Handles Board canvas menus and utilities"]
    ga_b2el4mzuhk2p["Stylebar<br>Provides tools and styling panels"]
    ga_gmum75xxvd7i["Voting<br>Manages canvas voting sessions"]
    ga_hzjczz3aknfh["Workshop<br>Manages board rules and drawing layout"]
    ga_k35tfouhkuwa["Core components<br>Manages main canvas operations and…"]
    ga_kqo6vsyonknp["+9 more folders"]
    ga_ncobxdzhvmt6["Presentations<br>Controls live stages and presenter views"]
    ga_nwgzilpo4uyf["Canvas layout<br>Hosts bottom bars and toolbars"]
    ga_tcjuhvj3a67d["Ideas<br>Handles ideas and view data"]
    ga_w5muhppc24nx["Guest experience<br>Guides guest users with start screens"]
    ga_ze6vxebgln5i["Nodes and shapes<br>Defines drawing shapes and node actions"]
  end
  ga_4mtcl43julip -->|"shows"| ga_ncobxdzhvmt6
  ga_b2el4mzuhk2p -->|"shows"| ga_ze6vxebgln5i
  ga_k35tfouhkuwa -->|"shows"| ga_3zplyzduub5i
  ga_k35tfouhkuwa <-->|"shows / reads and writes"| ga_4mtcl43julip
  ga_k35tfouhkuwa -->|"shows"| ga_hzjczz3aknfh
  ga_k35tfouhkuwa <-->|"shows / reads and writes"| ga_w5muhppc24nx
  ga_kqo6vsyonknp <-->|"reads and writes / uses"| ga_k35tfouhkuwa
  ga_kqo6vsyonknp -->|"shows"| ga_ncobxdzhvmt6
  ga_ncobxdzhvmt6 -->|"reads and writes"| ga_k35tfouhkuwa
  ga_nwgzilpo4uyf <-->|"reads and writes / shows"| ga_k35tfouhkuwa
  ga_nwgzilpo4uyf -->|"uses"| ga_kqo6vsyonknp
  ga_nwgzilpo4uyf -->|"shows"| ga_ncobxdzhvmt6
```

As of Slatebox/slatebox @ 6f5105c.

Core canvas components: Powers the interactive canvas elements, presentations, styling bars, board workshops, and drawing shapes. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

9 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Package by zahrotul fuadah, hierarchy by Stephen Copinger, website by Selot Lo.
